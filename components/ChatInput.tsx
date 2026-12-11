"use client";

import type { KeyboardEvent, RefObject } from "react";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
};

/** 質問の入力欄と送信ボタン。Enterで送信、Shift+Enterで改行 */
export default function ChatInput({ value, onChange, onSubmit, disabled, inputRef }: Props) {
  const canSend = !disabled && value.trim() !== "";

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // 日本語の変換中（isComposing）のEnterは、変換の確定なので送信しない
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSubmit();
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSend) onSubmit();
      }}
      className="flex items-end gap-2"
    >
      <textarea
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        rows={2}
        placeholder="質問を入力（Enterで送信、Shift+Enterで改行）"
        aria-label="質問"
        className="flex-1 resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
      />
      <button
        type="submit"
        disabled={!canSend}
        className="rounded-xl bg-blue-700 px-5 py-3 font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
      >
        送信
      </button>
    </form>
  );
}
