// =====================================================================
// lib/supabase/server.ts
// サーバー側（Route Handler など）で使う Supabase クライアント。
// ブラウザから届いた cookie を読んで「誰がログインしているか」を確かめる。
//
// ※ ログインの確認には publishable key を使う。
//   secret key で作ると RLS を素通りしてしまうので、ここでは使わない。
// ※ リクエストごとに新しく作ること（使い回さない）。
// =====================================================================

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          // ログインの有効期限を延ばしたときに、新しい cookie を書き込む。
          // Server Component からは cookie を書けないので、そのときは何もしない
          // （proxy.ts の方で更新されるので問題ない）。
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // 書き込めない場所から呼ばれたときは無視する
          }
        },
      },
    },
  );
}
