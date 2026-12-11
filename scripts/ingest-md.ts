// =====================================================================
// scripts/ingest-md.ts
// docs/*.md を読み込み、「## 見出し」ごとにチャンクに分けて
// OpenAI でベクトル化し、Supabase の documents テーブルに保存するスクリプト。
//
// 実行方法: npm run ingest:md -- --force
// ※ 取り込み元は PDF（npm run ingest:pdf）に切り替えたため、--force がないと止まる。
// 何度実行しても、同じファイルの行は入れ替わるだけで重複しない。
// =====================================================================

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

const DOCS_DIR = path.join(process.cwd(), "docs");
const EMBEDDING_MODEL = "text-embedding-3-small";

// 1つのチャンク（documents テーブルの1行分）
type Chunk = {
  content: string;
  source_file: string;
  page_number: null;
  department: string | null;
  metadata: { title: string; section: string };
};

// ---------------------------------------------------------------------
// 環境変数を読み込んで、必要な値がそろっているか確認する
// ---------------------------------------------------------------------
function loadEnv() {
  // Node.js 22 の標準機能で .env.local を読み込む（dotenv は不要）
  process.loadEnvFile(".env.local");

  const names = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "OPENAI_API_KEY",
  ] as const;

  // 値の中身は表示せず、足りない変数の「名前」だけを表示する
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`.env.local に次の値がありません: ${missing.join(", ")}`);
  }

  return {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    supabaseSecretKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
    openaiApiKey: process.env.OPENAI_API_KEY!,
  };
}

// ---------------------------------------------------------------------
// Markdown 1ファイルをチャンクの配列に分解する
// ---------------------------------------------------------------------
function parseMarkdown(fileName: string, text: string): Chunk[] {
  // Windows の改行（\r\n）を \n にそろえてから行に分ける
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  // 1行目の「# 」を文書タイトルにする
  const firstLine = lines[0] ?? "";
  if (!firstLine.startsWith("# ")) {
    throw new Error(`${fileName}: 1行目が「# タイトル」になっていません`);
  }
  const title = firstLine.slice(2).trim();

  // 「管轄: ○○」を department にする（末尾の ** などは含めない）
  const deptMatch = text.match(/管轄:\s*([^*\r\n]+)/);
  const department = deptMatch ? deptMatch[1].trim() : null;

  // 「## 」の行で区切って、見出しごとに1チャンクにする
  const chunks: Chunk[] = [];
  let section: string | null = null; // 今読んでいる見出し（最初の ## より前は null）
  let body: string[] = [];

  // 今まで集めた本文を1チャンクとして確定する
  const flush = () => {
    if (section === null) return; // 最初の ## より前の部分は捨てる
    const content = `【${title} > ${section}】\n${body.join("\n").trim()}`;
    chunks.push({
      content,
      source_file: fileName,
      page_number: null,
      department,
      metadata: { title, section },
    });
  };

  for (const line of lines.slice(1)) {
    if (line.startsWith("## ")) {
      flush();
      section = line.slice(3).trim();
      body = [];
    } else {
      body.push(line);
    }
  }
  flush(); // 最後の見出しの分

  return chunks;
}

// ---------------------------------------------------------------------
// メイン処理
// ---------------------------------------------------------------------
async function main() {
  // 取り込み元は PDF（npm run ingest:pdf）に切り替える予定。
  // うっかり実行して Markdown と PDF が2重に入らないよう、--force がないときは止める。
  if (!process.argv.includes("--force")) {
    console.error(
      [
        "⚠ 注意: 社内文書の取り込み元は PDF（npm run ingest:pdf）です。",
        "  これを実行すると、DB に Markdown のチャンクが入り、PDF と同じ内容が2重になります",
        "  （回答の出典が2重に表示されます）。",
        "  それでも Markdown を取り込む場合（PDF から戻すときなど）は、次のように実行してください:",
        "    npm run ingest:md -- --force",
      ].join("\n"),
    );
    process.exit(1);
  }

  const env = loadEnv();
  const openai = new OpenAI({ apiKey: env.openaiApiKey });
  const supabase = createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false }, // スクリプトなのでログイン状態は保存しない
  });

  // 1. docs/*.md を名前順に読み込んでチャンクに分ける
  const fileNames = (await readdir(DOCS_DIR))
    .filter((name) => name.endsWith(".md"))
    .sort();

  if (fileNames.length === 0) {
    console.log("docs/ に .md ファイルがありません");
    return;
  }

  const chunksByFile = new Map<string, Chunk[]>();
  for (const fileName of fileNames) {
    const text = await readFile(path.join(DOCS_DIR, fileName), "utf-8");
    chunksByFile.set(fileName, parseMarkdown(fileName, text));
  }
  const allChunks = [...chunksByFile.values()].flat();

  // 2. 全チャンクをまとめて1回の API 呼び出しでベクトル化する
  //    （ここで失敗すれば、まだ DB には何もしていないので古いデータは残る）
  console.log(`${allChunks.length} チャンクをベクトル化しています...`);
  const res = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: allChunks.map((c) => c.content),
  });
  // 返ってくる順番は index で決まるので、index で並べ替えてから対応付ける
  const embeddings = [...res.data]
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);

  const rows = allChunks.map((chunk, i) => ({
    ...chunk,
    embedding: embeddings[i],
  }));

  // 3. 文書ごとに「同じ source_file の行を削除 → 新しい行を挿入」する
  for (const fileName of fileNames) {
    const { error: deleteError } = await supabase
      .from("documents")
      .delete()
      .eq("source_file", fileName);
    if (deleteError) {
      throw new Error(`${fileName} の削除に失敗: ${deleteError.message}`);
    }

    const fileRows = rows.filter((r) => r.source_file === fileName);
    const { error: insertError } = await supabase
      .from("documents")
      .insert(fileRows);
    if (insertError) {
      throw new Error(`${fileName} の保存に失敗: ${insertError.message}`);
    }
  }

  // 4. 結果を表示する
  console.log("\n取り込み完了:");
  for (const [fileName, chunks] of chunksByFile) {
    console.log(`  ${fileName}: ${chunks.length} チャンク`);
  }
  console.log(`  合計: ${allChunks.length} チャンク`);
}

main().catch((err) => {
  console.error("エラー:", err instanceof Error ? err.message : err);
  process.exit(1);
});
