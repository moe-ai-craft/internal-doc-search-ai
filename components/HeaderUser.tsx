"use client";

// =====================================================================
// components/HeaderUser.tsx
// ヘッダー右側の「ログイン中のメールアドレス」と「ログアウト」ボタン。
// =====================================================================

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function HeaderUser() {
  const [email, setEmail] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // ログイン中のユーザーのメールアドレスを取ってくる
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setEmail(data.user?.email ?? null);
    });

    // 別のタブでログアウトしたときなども表示を合わせる
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setEmail(session?.user.email ?? null);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await createClient().auth.signOut();
    } finally {
      // router.replace ではなく、ページ全体を読み込み直して /login へ移動する。
      // cacheComponents が有効だと、Next.js は前の画面を隠して取っておくため、
      // router で移動すると会話やボタンの状態が残ってしまう（次の人に前の会話が見える）。
      // 読み込み直せば、画面に残っていたものがすべて消える。
      // （Next.js のドキュメント「Preserving UI state > State and authentication」の勧め方。
      //   ESLint のルールは「状態が消えるので使わないで」という趣旨だが、ここでは消すのが目的なので外す）
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/login";
    }
  }

  return (
    <div className="flex items-center gap-3">
      {email && (
        <span className="hidden max-w-48 truncate text-xs text-slate-500 sm:inline" title={email}>
          {email}
        </span>
      )}
      <button
        type="button"
        onClick={handleLogout}
        disabled={isLoggingOut}
        className="shrink-0 text-sm text-slate-500 underline-offset-4 transition hover:text-blue-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-300"
      >
        ログアウト
      </button>
    </div>
  );
}
