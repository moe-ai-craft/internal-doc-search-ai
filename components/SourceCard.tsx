import type { ChatSource } from "@/lib/chat-types";

/** 出典1件分のカード */
export default function SourceCard({ source }: { source: ChatSource }) {
  return (
    <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-sm font-medium text-slate-800">
        {source.title}
        <span className="mx-1.5 text-slate-400">&gt;</span>
        {source.section}
      </p>
      <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
        <span className="font-mono">{source.sourceFile}</span>
        {source.pageNumber !== null && (
          <span className="rounded bg-slate-200 px-1.5 py-0.5 font-medium text-slate-600">
            p.{source.pageNumber}
          </span>
        )}
      </p>
    </li>
  );
}
