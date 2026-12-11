const EXAMPLES = [
  "在宅勤務手当はいくらですか？",
  "リモートワークは週何日までできますか？",
  "有給休暇は入社何ヶ月後に何日もらえますか？",
];

/** 最初の画面に出す質問の例。押すと入力欄に入る（送信はしない） */
export default function ExampleQuestions({ onSelect }: { onSelect: (question: string) => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <p className="text-slate-600">社内規程について、気軽に質問してください。</p>
      <p className="text-sm text-slate-400">質問の例</p>
      <div className="flex w-full max-w-md flex-col gap-2">
        {EXAMPLES.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onSelect(q)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm text-slate-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}
