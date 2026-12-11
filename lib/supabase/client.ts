// =====================================================================
// lib/supabase/client.ts
// 画面側（"use client" のコンポーネント）で使う Supabase クライアント。
// ログイン・新規登録・ログアウト・ログイン中のユーザーの取得に使う。
//
// ※ ここでは publishable key（NEXT_PUBLIC_SUPABASE_ANON_KEY）だけを使う。
//   secret key（SUPABASE_SERVICE_ROLE_KEY）は絶対に画面側で使わない。
// =====================================================================

import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
