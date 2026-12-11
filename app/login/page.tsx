"use client";

// =====================================================================
// app/login/page.tsx
// ログイン・新規登録の画面。上のタブで切り替える。
// =====================================================================

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canSubmit = !isSubmitting && email.trim() !== "" && password !== "";

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setError(null);
    setNotice(null);

    const supabase = createClient();

    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setError(toJapaneseMessage(error.message));
          return;
        }
        goToChat();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) {
          setError(toJapaneseMessage(error.message));
          return;
        }
        if (data.session) {
          // メール確認がオフなら、登録と同時にログインした状態になる
          goToChat();
        } else {
          // メール確認がオンなら、確認メールのリンクを押すまでログインできない
          setNotice("確認メールを送りました。メールのリンクを開いてから、ログインしてください。");
        }
      }
    } catch {
      setError("サーバーに接続できませんでした。ネットワークを確認してください。");
    } finally {
      setIsSubmitting(false);
    }
  }

  // チャット画面へ移動する（refresh でサーバー側にもログインを反映させる）
  function goToChat() {
    router.replace("/");
    router.refresh();
  }

  const tabClass = (active: boolean) =>
    `flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
      active ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"
    }`;

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <h1 className="text-lg font-semibold text-slate-800">テックブリッジ 社内規程アシスタント</h1>
          <p className="text-xs text-slate-500">社内文書をもとに、出典付きで回答します</p>
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-12">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {/* ログイン／新規登録の切り替え */}
          <div className="mb-6 flex gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => switchMode("login")}
              className={tabClass(mode === "login")}
            >
              ログイン
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => switchMode("signup")}
              className={tabClass(mode === "signup")}
            >
              新規登録
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-sm text-slate-600">メールアドレス</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="社内メールアドレス"
                required
                className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-sm text-slate-600">パスワード</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              {mode === "signup" && (
                <span className="text-xs text-slate-400">6文字以上で入力してください</span>
              )}
            </label>

            {error && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-xl bg-blue-700 px-5 py-3 font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {isSubmitting
                ? "送信中…"
                : mode === "login"
                  ? "ログイン"
                  : "登録する"}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            社内メールアドレスのみ利用できます
          </p>
        </div>
      </main>
    </div>
  );
}

/** 知らないエラーのときに出す文 */
const GENERIC_ERROR_MESSAGE = "エラーが発生しました。時間をおいてもう一度お試しください。";

/**
 * Supabase のよくある英語エラーを日本語にする。
 * 知らない英語のエラーは、そのまま出さずに決まった日本語の文にする（詳細はブラウザのコンソールにだけ出す）。
 */
function toJapaneseMessage(message: string): string {
  if (message.includes("Invalid login credentials")) {
    return "メールアドレスまたはパスワードが正しくありません。";
  }
  if (message.includes("User already registered")) {
    return "このメールアドレスはすでに登録されています。ログインしてください。";
  }
  if (message.includes("Password should be at least")) {
    return "パスワードは6文字以上で入力してください。";
  }
  if (message.includes("Email not confirmed")) {
    return "メールアドレスの確認が済んでいません。確認メールのリンクを開いてください。";
  }
  if (message.includes("Unable to validate email address")) {
    return "メールアドレスの形式が正しくありません。";
  }
  // 登録フック（002 の SQL）が返す日本語のメッセージは、利用者向けに書いた文なのでそのまま出す
  if (/[ぁ-んァ-ヶ一-龠]/.test(message)) {
    return message;
  }
  console.error("[login] 想定していないエラー:", message);
  return GENERIC_ERROR_MESSAGE;
}
