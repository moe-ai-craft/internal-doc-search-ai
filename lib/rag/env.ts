// =====================================================================
// lib/rag/env.ts
// 検索＋回答API が使う環境変数（APIキーなど）を読み込む。
// ※ サーバー側（app/api/ の中）からだけ使うこと。画面側では読み込まない。
//   下の import "server-only" により、画面側（"use client"）から読み込むとビルドエラーになる。
//   スクリプト（npm run eval）は --conditions=react-server を付けて実行しているので動く。
// =====================================================================

import "server-only";

const NAMES = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
] as const;

/** 必要な環境変数がそろっているか確認して、値をまとめて返す */
export function getRagEnv() {
  // 値の中身は出さず、足りない変数の「名前」だけをエラーにする
  const missing = NAMES.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`環境変数が足りません: ${missing.join(", ")}`);
  }

  return {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    supabaseSecretKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
    openaiApiKey: process.env.OPENAI_API_KEY!,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY!,
  };
}
