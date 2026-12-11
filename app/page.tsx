"use client";

import { useEffect, useRef, useState } from "react";
import { sendChat, UnauthorizedError } from "@/lib/chat-client";
import ChatInput from "@/components/ChatInput";
import ExampleQuestions from "@/components/ExampleQuestions";
import HeaderUser from "@/components/HeaderUser";
import LoadingBubble from "@/components/LoadingBubble";
import MessageBubble, { type Message } from "@/components/MessageBubble";

/** 401 のメッセージを見せてから /login へ移動するまでの待ち時間（ミリ秒） */
const LOGIN_REDIRECT_DELAY_MS = 1500;

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // メッセージが増えたら一番下までスクロールする
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  // 送信中かどうかを「すぐに」確かめるための目印。
  // state（isSending）は画面の再描画まで値が変わらないので、
  // すばやく2回押されたときに2回送信されるのを、こちらで防ぐ。
  const sendingRef = useRef(false);
  // 401 で /login へ移動する途中かどうか
  const isRedirectingRef = useRef(false);

  // 質問を送信して、回答を会話に追加する（入力欄からも、質問の例からも使う）
  async function sendQuestion(question: string) {
    if (!question || sendingRef.current) return;
    sendingRef.current = true;

    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "user", text: question }]);
    setIsSending(true);

    try {
      const res = await sendChat(question);
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: res.answer,
          found: res.found,
          sources: res.sources,
        },
      ]);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        // ログインが切れている：知らせてから、少し待って /login へ移動する
        isRedirectingRef.current = true;
        setMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), role: "error", text: "ログインしてください。ログイン画面に移動します。" },
        ]);
        setTimeout(() => {
          // ログアウトと同じく、ページ全体を読み込み直して画面に残った会話を消す
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.href = "/login";
        }, LOGIN_REDIRECT_DELAY_MS);
        return;
      }
      const text = err instanceof Error ? err.message : "エラーが発生しました。";
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "error", text }]);
    } finally {
      // /login へ移動する途中は、次の送信を受け付けないままにする
      if (!isRedirectingRef.current) {
        sendingRef.current = false;
        inputRef.current?.focus();
      }
      setIsSending(false);
    }
  }

  // 入力欄から送信：入力欄を空にしてから送る
  function handleSubmit() {
    const question = input.trim();
    if (!question || sendingRef.current) return;
    setInput("");
    void sendQuestion(question);
  }

  // 「新しい会話」：会話と入力欄を空にして、最初の画面（質問の例）に戻す
  function handleNewChat() {
    if (isSending) return; // 回答の作成中は何もしない（ボタンも押せない）
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  }

  // 質問の例を押したら、入力欄を通さずにそのまま送信する
  function handleSelectExample(question: string) {
    void sendQuestion(question);
  }

  return (
    <div className="flex h-dvh flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-800">テックブリッジ 社内規程アシスタント</h1>
            <p className="text-xs text-slate-500">社内文書をもとに、出典付きで回答します</p>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            {/* 会話が1件もないときは表示しない */}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                disabled={isSending}
                title={isSending ? "回答の作成中は押せません" : undefined}
                className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-white disabled:text-slate-300"
              >
                新しい会話
              </button>
            )}
            <HeaderUser />
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6">
          {messages.length === 0 && !isSending && (
            <ExampleQuestions onSelect={handleSelectExample} disabled={isSending} />
          )}
          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} />
          ))}
          {isSending && <LoadingBubble />}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-3">
          <ChatInput
            value={input}
            onChange={setInput}
            onSubmit={handleSubmit}
            disabled={isSending}
            inputRef={inputRef}
          />
        </div>
      </footer>
    </div>
  );
}
