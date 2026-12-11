// =====================================================================
// lib/chat-client.ts
// 画面からAPI（POST /api/chat）を呼ぶ処理をまとめた場所。
// NEXT_PUBLIC_USE_MOCK=true のときは、APIを呼ばずにモックを返す。
// =====================================================================

import type { ChatErrorResponse, ChatRequest, ChatResponse } from "./chat-types";
import { getMockResponse } from "./chat-mock";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

/** ログインしていない（API が 401 を返した）ときに投げるエラー */
export class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * 質問を送って回答を受け取る。
 * 失敗したときは、画面に出せる日本語メッセージ付きの Error を投げる。
 */
export async function sendChat(question: string): Promise<ChatResponse> {
  if (USE_MOCK) {
    return getMockResponse(question);
  }

  const body: ChatRequest = { question };

  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("サーバーに接続できませんでした。ネットワークを確認してください。");
  }

  if (!res.ok) {
    // エラー時は ChatErrorResponse（{ error: string }）が返ってくる約束
    const data = (await res.json().catch(() => null)) as ChatErrorResponse | null;
    // 401 だけは画面側で /login へ移動させたいので、別の種類のエラーにする
    if (res.status === 401) {
      throw new UnauthorizedError(data?.error ?? "ログインしてください");
    }
    throw new Error(data?.error ?? `エラーが発生しました（${res.status}）`);
  }

  return (await res.json()) as ChatResponse;
}
