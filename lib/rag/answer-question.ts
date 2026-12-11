// =====================================================================
// lib/rag/answer-question.ts
// 「質問 → 検索 → しきい値 → Claude で回答」をまとめた関数。
// POST /api/chat と、12問テスト（scripts/eval.ts）の両方から使う。
//
// ※ secret key（service_role）を使うので、サーバー側かスクリプトからだけ呼ぶこと。
// ※ ログインの確認や入力チェックはしない（呼ぶ側で済ませておく）。
// ※ 失敗したときはエラーを投げる。画面向けの日本語に変えるのは呼ぶ側の役目。
// =====================================================================

import type { ChatResponse } from "@/lib/chat-types";
import { NOT_FOUND_MESSAGE } from "@/lib/rag-config";
import { normalizeText } from "@/lib/text/normalize";
import { getRagEnv } from "./env";
import { embedQuestion } from "./embedding";
import { searchChunks, type FoundChunk } from "./search";
import { generateAnswer, isNotFoundAnswer } from "./answer";

/** 「見つかりません」のときの返事 */
const notFoundResponse = (): ChatResponse => ({
  answer: NOT_FOUND_MESSAGE,
  found: false,
  sources: [],
});

/** 質問に、社内文書を根拠にした回答と出典を返す（POST /api/chat から使う） */
export async function answerQuestion(rawQuestion: string): Promise<ChatResponse> {
  const { response } = await answerQuestionWithChunks(rawQuestion);
  return response;
}

/**
 * answerQuestion と同じ処理をして、回答に加えて「Claude に渡したチャンクの本文」も返す。
 * 12問テストの採点で「回答が文書に書かれているか」を確かめるために使う。
 * （chunks は画面には返さない。lib/chat-types.ts の形は変えない）
 */
export async function answerQuestionWithChunks(
  rawQuestion: string,
): Promise<{ response: ChatResponse; chunks: FoundChunk[] }> {
  const env = getRagEnv();

  // 0. 文字のゆれをそろえる（取り込んだ文書と同じ変換をかけて、比べられるようにする）
  const question = normalizeText(rawQuestion);

  // 1. 質問をベクトルにする
  const embedding = await embedQuestion(question, env.openaiApiKey);

  // 2. 検索して、しきい値未満を捨てる
  const chunks = await searchChunks(
    embedding,
    env.supabaseUrl,
    env.supabaseSecretKey,
  );

  // 1件も残らなければ Claude を呼ばずに「見つかりません」を返す
  if (chunks.length === 0) {
    return { response: notFoundResponse(), chunks };
  }

  // 3. Claude に回答を作ってもらう
  const answer = await generateAnswer(question, chunks, env.anthropicApiKey);

  // 4. 「見つかりません」なら出典は空にする
  if (isNotFoundAnswer(answer)) {
    return { response: notFoundResponse(), chunks };
  }

  return {
    response: {
      answer,
      found: true,
      sources: chunks.map((chunk) => chunk.source),
    },
    chunks,
  };
}
