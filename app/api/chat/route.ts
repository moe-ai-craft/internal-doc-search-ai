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
import { answerQuestion } from "@/lib/rag/answer-question";
import { createClient } from "@/lib/supabase/server";
import { getAllowedDomain, isAllowedEmail } from "@/lib/auth/allowed-domain";

/** 質問の最大文字数 */
const MAX_QUESTION_LENGTH = 500;

/** エラーを ChatErrorResponse の形で返す */
function errorResponse(message: string, status: number) {
  const body: ChatErrorResponse = { error: message };
  return Response.json(body, { status });
}

export async function POST(request: Request) {
  // ---------------------------------------------------------------
  // 0. ログインの確認（ほかの処理より先に行う）
  // ---------------------------------------------------------------
  // 許可ドメインが設定されていないときは、全員を断る（安全側に倒す）
  const allowedDomain = getAllowedDomain();
  if (!allowedDomain) {
    console.error("[/api/chat] ALLOWED_EMAIL_DOMAIN が設定されていません");
    return errorResponse(
      "サーバーの設定に問題があります。管理者に連絡してください",
      500,
    );
  }

  // getUser() は Supabase に問い合わせてログインを確かめる（一番確実な方法）
  let email: string | undefined;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return errorResponse("ログインしてください", 401);
    }
    email = data.user.email;
  } catch (err) {
    console.error("[/api/chat] ログインの確認に失敗:", err instanceof Error ? err.message : err);
    return errorResponse("ログインしてください", 401);
  }

  if (!isAllowedEmail(email, allowedDomain)) {
    return errorResponse("このメールアドレスでは利用できません", 403);
  }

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
    // ---------------------------------------------------------------
    // 2. 検索して Claude に回答を作ってもらう（中身は lib/rag/answer-question.ts）
    // ---------------------------------------------------------------
    const res: ChatResponse = await answerQuestion(question);
    return Response.json(res);
  } catch (err) {
    // ---------------------------------------------------------------
    // 3. エラー：原因はサーバーのログにだけ出し、画面には日本語の文だけ返す
    // ---------------------------------------------------------------
    console.error("[/api/chat] エラー:", err instanceof Error ? err.message : err);
    return errorResponse(
      "回答の作成中にエラーが発生しました。時間をおいてもう一度お試しください",
      500,
    );
  }
}
