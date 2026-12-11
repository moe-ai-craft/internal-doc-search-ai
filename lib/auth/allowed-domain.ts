// =====================================================================
// lib/auth/allowed-domain.ts
// 「このメールアドレスは使ってよいドメインか」を判定する。
// 許可ドメインは .env.local の ALLOWED_EMAIL_DOMAIN（例: gmail.com）。
//
// ※ サーバー側（app/api/ の中）からだけ使うこと。
//   ALLOWED_EMAIL_DOMAIN は NEXT_PUBLIC_ が付いていないので、画面側では読めない。
// ※ 登録の入口（Supabase の Before User Created フック）にも同じドメインを
//   設定している。変えるときは両方を直すこと。
// ※ 下の import "server-only" により、画面側（"use client"）から読み込むとビルドエラーになる。
// =====================================================================

import "server-only";

/** 許可ドメインを返す。設定されていなければ null */
export function getAllowedDomain(): string | null {
  const domain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
  return domain ? domain : null;
}

/**
 * メールアドレスが許可ドメインのものなら true。
 * 「@ より後ろが完全に一致するか」で判定する（大文字・小文字は区別しない）。
 * 末尾一致にすると evil-gmail.com のような別ドメインを通してしまうので使わない。
 */
export function isAllowedEmail(email: string | null | undefined, allowedDomain: string): boolean {
  if (!email) return false;
  const at = email.lastIndexOf("@");
  if (at === -1) return false;
  return email.slice(at + 1).toLowerCase() === allowedDomain;
}
