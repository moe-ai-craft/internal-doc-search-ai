const EXAMPLES = [
  "在宅勤務手当はいくらですか？",
  "リモートワークは週何日までできますか？",
  "有給休暇は入社何ヶ月後に何日もらえますか？",
];

type Props = {
  onSelect: (question: string) => void;
  /** true のとき（回答の作成中）は押せない */
  disabled?: boolean;
};

/** 最初の画面に出す質問の例。押すとその質問をそのまま送信する */
export default function ExampleQuestions({ onSelect, disabled = false }: Props) {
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
            disabled={disabled}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm text-slate-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:border-slate-200 disabled:hover:bg-white"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}
