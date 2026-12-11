"use client";

import { useEffect, useRef, useState } from "react";
import { sendChat } from "@/lib/chat-client";
import ChatInput from "@/components/ChatInput";
import ExampleQuestions from "@/components/ExampleQuestions";
import LoadingBubble from "@/components/LoadingBubble";
import MessageBubble, { type Message } from "@/components/MessageBubble";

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

  async function handleSubmit() {
    const question = input.trim();
    if (!question || isSending) return;

    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "user", text: question }]);
    setInput("");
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
      const text = err instanceof Error ? err.message : "エラーが発生しました。";
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "error", text }]);
    } finally {
      setIsSending(false);
      inputRef.current?.focus();
    }
  }

  function handleSelectExample(question: string) {
    setInput(question);
    inputRef.current?.focus();
  }

  return (
    <div className="flex h-dvh flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <h1 className="text-lg font-semibold text-slate-800">テックブリッジ 社内規程アシスタント</h1>
          <p className="text-xs text-slate-500">社内文書をもとに、出典付きで回答します</p>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6">
          {messages.length === 0 && !isSending && (
            <ExampleQuestions onSelect={handleSelectExample} />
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
