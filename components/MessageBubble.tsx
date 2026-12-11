import type { ChatSource } from "@/lib/chat-types";
import SourceCard from "./SourceCard";

/** 画面に表示するメッセージ1件分 */
export type Message =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; text: string; found: boolean; sources: ChatSource[] }
  | { id: string; role: "error"; text: string };

/** 吹き出し。自分の質問は右、AIの回答・エラーは左に出す */
export default function MessageBubble({ message }: { message: Message }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-blue-700 px-4 py-2.5 text-white shadow-sm">
          {message.text}
        </div>
      </div>
    );
  }

  if (message.role === "error") {
    return (
      <div className="flex justify-start">
        <div
          role="alert"
          className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-bl-sm border border-red-200 bg-red-50 px-4 py-2.5 text-red-700"
        >
          {message.text}
        </div>
      </div>
    );
  }

  // AIの回答。found: false のときはグレーで控えめにする
  return (
    <div className="flex justify-start">
      <div
        className={
          message.found
            ? "max-w-[80%] rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-3 text-slate-800 shadow-sm"
            : "max-w-[80%] rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-100 px-4 py-2.5 text-slate-500"
        }
      >
        <p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>

        {message.found && message.sources.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <p className="mb-2 text-xs font-semibold text-slate-500">出典</p>
            <ul className="space-y-2">
              {message.sources.map((source, i) => (
                <SourceCard key={`${source.sourceFile}-${i}`} source={source} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
