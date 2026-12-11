/** 送信中に出す「回答を作成中…」の吹き出し */
export default function LoadingBubble() {
  return (
    <div className="flex justify-start" aria-live="polite">
      <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-2.5 text-slate-500 shadow-sm">
        <span className="h-2 w-2 animate-pulse rounded-full bg-blue-600" />
        回答を作成中…
      </div>
    </div>
  );
}
