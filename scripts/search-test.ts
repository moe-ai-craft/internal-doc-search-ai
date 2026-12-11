// =====================================================================
// scripts/search-test.ts
// 質問文をベクトル化して、Supabase の match_documents で
// 似ているチャンクを上位5件表示する「検索だけ」のお試しスクリプト。
//
// 実行方法: npm run search -- "在宅勤務手当はいくら？"
// =====================================================================

import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

// 取り込み（ingest-md.ts）と同じモデルを使う。違うモデルだとベクトルを比べられない
const EMBEDDING_MODEL = "text-embedding-3-small";
const MATCH_COUNT = 5;
const PREVIEW_LENGTH = 60;

// match_documents が返す1行の形
type Match = {
  id: string;
  content: string;
  source_file: string;
  page_number: number | null;
  metadata: { title?: string; section?: string };
  similarity: number;
};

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
// 本文の先頭を表示用に短くする
// ---------------------------------------------------------------------
function preview(content: string): string {
  // 取り込み時に付けた1行目「【タイトル > 見出し】」は見出し欄と重なるので外す
  const body = content.replace(/^【[^】]*】\n/, "");
  // 改行を空白にして1行で見られるようにする
  const oneLine = body.replace(/\s+/g, " ").trim();
  // 日本語も1文字ずつ数えられるように、配列にしてから切る
  const chars = [...oneLine];
  return chars.length > PREVIEW_LENGTH
    ? chars.slice(0, PREVIEW_LENGTH).join("") + "…"
    : oneLine;
}

// ---------------------------------------------------------------------
// メイン処理
// ---------------------------------------------------------------------
async function main() {
  // 1. コマンドの引数から質問文を受け取る
  const question = process.argv.slice(2).join(" ").trim();
  if (!question) {
    console.log('使い方: npm run search -- "質問文"');
    process.exit(1);
  }

  const env = loadEnv();
  const openai = new OpenAI({ apiKey: env.openaiApiKey });
  const supabase = createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false },
  });

  // 2. 質問文をベクトル化する
  const res = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: question,
  });
  const queryEmbedding = res.data[0].embedding;

  // 3. match_documents を呼んで、近いチャンクを5件もらう
  const { data, error } = await supabase.rpc("match_documents", {
    query_embedding: queryEmbedding,
    match_count: MATCH_COUNT,
  });
  if (error) {
    throw new Error(`検索に失敗: ${error.message}`);
  }
  const matches = (data ?? []) as Match[];

  // 4. 結果を表示する
  console.log(`\n質問: ${question}\n`);
  if (matches.length === 0) {
    console.log("結果が0件でした（documents テーブルが空かもしれません）");
    return;
  }
  matches.forEach((m, i) => {
    console.log(
      `${i + 1}位  類似度 ${m.similarity.toFixed(3)}  ${m.source_file}  [${m.metadata.section ?? "-"}]`,
    );
    console.log(`     ${preview(m.content)}`);
  });
}

main().catch((err) => {
  console.error("エラー:", err instanceof Error ? err.message : err);
  process.exit(1);
});
