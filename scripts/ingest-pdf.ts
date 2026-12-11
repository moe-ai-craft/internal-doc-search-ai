// =====================================================================
// scripts/ingest-pdf.ts
// docs/*.pdf を「章 × ページ」のチャンクに分けて、Supabase に保存するスクリプト。
//
// 実行方法:
//   npm run ingest:pdf                … ベクトル化して DB に保存する
//   npm run ingest:pdf -- --dry-run   … DB には書き込まず、チャンクを表示するだけ
//
// 保存するとき、同じ文書の Markdown の行（例: case3-doc1-employment-rules.md）と
// 前回の PDF の行は削除してから入れ直す。何度実行しても重複しない。
// =====================================================================

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { chunkPdf, type PdfChunk } from "@/lib/ingest/pdf-chunks";

const DOCS_DIR = path.join(process.cwd(), "docs");
// 質問のベクトル化（lib/rag/embedding.ts）と同じモデルを使う
const EMBEDDING_MODEL = "text-embedding-3-small";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  // 特定のファイルだけ見たいとき: npm run ingest:pdf -- --dry-run doc5
  const filter = process.argv.slice(2).find((arg) => !arg.startsWith("--"));

  const fileNames = (await readdir(DOCS_DIR))
    .filter((name) => name.toLowerCase().endsWith(".pdf"))
    .filter((name) => !filter || name.includes(filter))
    .sort();

  if (fileNames.length === 0) {
    console.log("対象の PDF がありません");
    return;
  }

  const chunksByFile = new Map<string, PdfChunk[]>();
  for (const fileName of fileNames) {
    const data = new Uint8Array(await readFile(path.join(DOCS_DIR, fileName)));
    chunksByFile.set(fileName, await chunkPdf(fileName, data));
  }

  if (!dryRun) {
    await saveToDatabase(fileNames, chunksByFile);
    return;
  }

  // --dry-run：チャンクを全部表示する
  for (const [fileName, chunks] of chunksByFile) {
    console.log(`\n################ ${fileName}（${chunks.length} チャンク）`);
    console.log(`  department: ${chunks[0]?.department ?? "(なし)"}`);
    chunks.forEach((chunk, i) => {
      console.log(`\n----- [${i + 1}] ${chunk.page_number}ページ / ${chunk.metadata.section}`);
      console.log(chunk.content);
    });
  }

  const total = [...chunksByFile.values()].reduce((sum, c) => sum + c.length, 0);
  console.log(`\n合計: ${fileNames.length} ファイル / ${total} チャンク（--dry-run のため DB には書き込んでいません）`);
}

// ---------------------------------------------------------------------
// 環境変数を読み込んで、必要な値がそろっているか確認する
// ---------------------------------------------------------------------
function loadEnv() {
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
// ベクトル化して DB に保存する
// ---------------------------------------------------------------------
async function saveToDatabase(fileNames: string[], chunksByFile: Map<string, PdfChunk[]>) {
  const env = loadEnv();
  const openai = new OpenAI({ apiKey: env.openaiApiKey });
  const supabase = createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false }, // スクリプトなのでログイン状態は保存しない
  });

  const allChunks = [...chunksByFile.values()].flat();

  // 1. 全チャンクをまとめて1回の API 呼び出しでベクトル化する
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
  const rows = allChunks.map((chunk, i) => ({ ...chunk, embedding: embeddings[i] }));

  // 2. 文書ごとに「同じ文書の Markdown の行と PDF の行を削除 → 新しい行を挿入」する
  //    （Markdown から PDF への切り替え。何度実行しても重複しない）
  for (const fileName of fileNames) {
    const mdName = fileName.replace(/\.pdf$/i, ".md");
    const { error: deleteError } = await supabase
      .from("documents")
      .delete()
      .in("source_file", [mdName, fileName]);
    if (deleteError) {
      throw new Error(`${fileName} の古い行の削除に失敗: ${deleteError.message}`);
    }

    const fileRows = rows.filter((r) => r.source_file === fileName);
    const { error: insertError } = await supabase.from("documents").insert(fileRows);
    if (insertError) {
      throw new Error(`${fileName} の保存に失敗: ${insertError.message}`);
    }
  }

  // 3. 結果を表示する
  console.log("\n取り込み完了（同じ文書の Markdown の行は削除しました）:");
  for (const [fileName, chunks] of chunksByFile) {
    const pages = [...new Set(chunks.map((c) => c.page_number))].join(",");
    console.log(`  ${fileName}: ${chunks.length} チャンク（ページ ${pages}）`);
  }
  console.log(`  合計: ${allChunks.length} チャンク`);
}

main().catch((err) => {
  console.error("エラー:", err instanceof Error ? err.message : err);
  process.exit(1);
});
