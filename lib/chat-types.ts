// =====================================================================
// lib/chat-types.ts
// チャット画面と「検索＋回答API」の間でやり取りするデータの形（型）。
// 画面側・API側の両方がこのファイルを読み込んで使う「共通の約束事」。
//
// エンドポイント: POST /api/chat
//   成功時（200）: ChatResponse を返す
//   失敗時（4xx/5xx）: ChatErrorResponse を返す
//
// ※ この形を変えるときは、画面とAPIの両方に影響するので必ず相談すること。
// =====================================================================

/** 画面 → API に送る内容（リクエストボディ） */
export type ChatRequest = {
  /** ユーザーが入力した質問文 */
  question: string;
};

/** 回答の根拠になった文書チャンク1件分の出典情報 */
export type ChatSource = {
  /** 元のファイル名（例: case3-doc1-employment-rules.md） */
  sourceFile: string;
  /** 文書のタイトル（Markdown の「# 」の行） */
  title: string;
  /** 見出し（Markdown の「## 」の行） */
  section: string;
  /** ページ番号。PDF のときだけ入り、Markdown では null */
  pageNumber: number | null;
  /** 質問との類似度（0〜1。1 に近いほど似ている） */
  similarity: number;
};

/** API → 画面 に返す内容（成功時） */
export type ChatResponse = {
  /** Claude が作った回答文。見つからないときは「該当する情報が見つかりません」 */
  answer: string;
  /** 文書の中に答えが見つかったかどうか */
  found: boolean;
  /** 回答に使った出典の一覧。found が false のときは空配列 */
  sources: ChatSource[];
};

/** API → 画面 に返す内容（エラー時） */
export type ChatErrorResponse = {
  /** 画面に表示できる日本語のエラーメッセージ */
  error: string;
};
