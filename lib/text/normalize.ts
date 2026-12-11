// =====================================================================
// lib/text/normalize.ts
// 文字のゆれをそろえる共通の関数。
// 文書の取り込み（PDF）と、質問（answerQuestion の入口）の両方にかける。
//
// なぜ必要か:
//   PDF から取り出した文字には、見た目は同じでも別の文字が混ざる。
//   例: 「⼿」(U+2F3F 部首の文字) と「手」(U+624B 普通の漢字)
//   別の文字のままだと、検索や回答の精度が落ちる。
// =====================================================================

/**
 * NFKC 正規化では普通の漢字に戻らない文字の置き換え表。
 * （CJK 部首補助ブロックの文字。docs/ の PDF で見つかったもの）
 * 新しく見つかったら、ここに足す。
 */
const EXTRA_REPLACEMENTS: Record<string, string> = {
  "⻑": "長", // U+2ED1 → U+9577
  "⺠": "民", // U+2EA0 → U+6C11
};

const EXTRA_PATTERN = new RegExp(`[${Object.keys(EXTRA_REPLACEMENTS).join("")}]`, "g");

/**
 * 文字をそろえる。
 * 1. NFKC 正規化：部首の文字を普通の漢字に、全角英数字を半角にするなど
 * 2. NFKC で戻らない文字を、置き換え表で直す
 */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(EXTRA_PATTERN, (ch) => EXTRA_REPLACEMENTS[ch] ?? ch);
}
