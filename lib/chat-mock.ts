// =====================================================================
// lib/chat-mock.ts
// API（POST /api/chat）がまだ無いあいだ、画面を作るための「仮の回答」。
// NEXT_PUBLIC_USE_MOCK=true のときだけ lib/chat-client.ts から使われる。
// =====================================================================

import type { ChatResponse } from "./chat-types";
import { NOT_FOUND_MESSAGE } from "./rag-config";

/** 指定したミリ秒だけ待つ */
function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 質問に応じて仮の回答を返す（1秒待ってから）。
 * - 「エラー」を含む → エラーを投げる（エラー表示の確認用）
 * - 「在宅勤務手当」を含む → found: true（出典2件）
 * - それ以外 → found: false
 */
export async function getMockResponse(question: string): Promise<ChatResponse> {
  await wait(1000);

  if (question.includes("エラー")) {
    throw new Error("サーバーでエラーが発生しました。時間をおいて再度お試しください。（モック）");
  }

  if (question.includes("在宅勤務手当")) {
    return {
      answer:
        "在宅勤務手当は月額3,000円です（通信費・光熱費の補助）。\n" +
        "支給の対象は、月の在宅勤務日数が4日以上の月です。",
      found: true,
      sources: [
        {
          // 提案A：PDF扱いにして「p.3」の表示を確認できるようにしている
          sourceFile: "case3-doc2-expense-manual.pdf",
          title: "経費精算マニュアル",
          section: "5. 在宅勤務手当",
          pageNumber: 3,
          similarity: 0.71,
        },
        {
          sourceFile: "case3-doc4-remote-work.md",
          title: "リモートワーク規程",
          section: "4. 手当",
          pageNumber: null,
          similarity: 0.64,
        },
      ],
    };
  }

  return {
    answer: NOT_FOUND_MESSAGE,
    found: false,
    sources: [],
  };
}
