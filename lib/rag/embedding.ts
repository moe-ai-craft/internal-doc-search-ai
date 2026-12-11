// =====================================================================
// lib/rag/embedding.ts
// 質問文をベクトル（1536個の数字）に変換する。
// =====================================================================

import OpenAI from "openai";

// 取り込み（ingest-md.ts）と同じモデルを使う。違うモデルだとベクトルを比べられない
const EMBEDDING_MODEL = "text-embedding-3-small";

/** 質問文を OpenAI でベクトルにする */
export async function embedQuestion(
  question: string,
  apiKey: string,
): Promise<number[]> {
  const openai = new OpenAI({ apiKey });
  const res = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: question,
  });
  return res.data[0].embedding;
}
