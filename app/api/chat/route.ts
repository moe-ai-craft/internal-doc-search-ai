// =====================================================================
// app/api/chat/route.ts
// POST /api/chat … 質問を受け取り、社内文書を検索して Claude が回答する。
// やり取りの形は lib/chat-types.ts に従う。
// =====================================================================

import type {
  ChatErrorResponse,
  ChatRequest,
  ChatResponse,
} from "@/lib/chat-types";
import { NOT_FOUND_MESSAGE } from "@/lib/rag-config";
import { getRagEnv } from "@/lib/rag/env";
import { embedQuestion } from "@/lib/rag/embedding";
import { searchChunks } from "@/lib/rag/search";
import { generateAnswer, isNotFoundAnswer } from "@/lib/rag/answer";

/** 質問の最大文字数 */
const MAX_QUESTION_LENGTH = 500;

/** エラーを ChatErrorResponse の形で返す */
function errorResponse(message: string, status: number) {
  const body: ChatErrorResponse = { error: message };
  return Response.json(body, { status });
}

export async function POST(request: Request) {
  // ---------------------------------------------------------------
  // 1. 質問のチェック
  // ---------------------------------------------------------------
  let body: Partial<ChatRequest>;
  try {
    body = await request.json();
  } catch {
    return errorResponse("リクエストの形式が正しくありません", 400);
  }

  if (typeof body?.question !== "string") {
    return errorResponse("質問を入力してください", 400);
  }
  const question = body.question.trim();
  if (question === "") {
    return errorResponse("質問を入力してください", 400);
  }
  // 日本語も1文字ずつ数えられるように、配列にしてから数える
  if ([...question].length > MAX_QUESTION_LENGTH) {
    return errorResponse(
      `質問は${MAX_QUESTION_LENGTH}文字以内で入力してください`,
      400,
    );
  }

  try {
    const env = getRagEnv();

    // -------------------------------------------------------------
    // 2. 質問をベクトルにする
    // -------------------------------------------------------------
    const embedding = await embedQuestion(question, env.openaiApiKey);

    // -------------------------------------------------------------
    // 3〜4. 検索して、しきい値未満を捨てる
    // -------------------------------------------------------------
    const chunks = await searchChunks(
      embedding,
      env.supabaseUrl,
      env.supabaseSecretKey,
    );

    // 1件も残らなければ Claude を呼ばずに「見つかりません」を返す
    if (chunks.length === 0) {
      const res: ChatResponse = {
        answer: NOT_FOUND_MESSAGE,
        found: false,
        sources: [],
      };
      return Response.json(res);
    }

    // -------------------------------------------------------------
    // 5. Claude に回答を作ってもらう
    // -------------------------------------------------------------
    const answer = await generateAnswer(question, chunks, env.anthropicApiKey);

    // -------------------------------------------------------------
    // 6. 「見つかりません」なら出典は空にする
    // -------------------------------------------------------------
    if (isNotFoundAnswer(answer)) {
      const res: ChatResponse = {
        answer: NOT_FOUND_MESSAGE,
        found: false,
        sources: [],
      };
      return Response.json(res);
    }

    const res: ChatResponse = {
      answer,
      found: true,
      sources: chunks.map((chunk) => chunk.source),
    };
    return Response.json(res);
  } catch (err) {
    // -------------------------------------------------------------
    // 7. エラー：原因はサーバーのログにだけ出し、画面には日本語の文だけ返す
    // -------------------------------------------------------------
    console.error("[/api/chat] エラー:", err instanceof Error ? err.message : err);
    return errorResponse(
      "回答の作成中にエラーが発生しました。時間をおいてもう一度お試しください",
      500,
    );
  }
}
