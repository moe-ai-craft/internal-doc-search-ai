// =====================================================================
// proxy.ts
// ページを表示する前に、サーバーで毎回実行される処理（Next.js 16 の Proxy）。
// ※ Next.js 15 までの middleware.ts と同じ役割。16 で名前が proxy に変わった。
//
// やっていること:
//   1. ログインの有効期限が近ければ延ばす（cookie を更新する）
//   2. ログインしていないのに / などを開いたら /login へ移動させる
//   3. ログイン済みで /login を開いたら / へ戻す
//
// ※ ここは「入口での簡単なチェック」。本当の確認は /api/chat の中でも行う。
// =====================================================================

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const LOGIN_PATH = "/login";

export async function proxy(request: NextRequest) {
  // 何もしなければ、このままページへ進む
  let response = NextResponse.next({ request });

  // 書き込む予定の cookie と、キャッシュさせないためのヘッダーを覚えておく
  // （リダイレクトするときにも同じものを付けるため）
  let pendingCookies: { name: string; value: string; options: object }[] = [];
  let pendingHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          // 新しい cookie を、この先のページ処理とブラウザの両方に渡す
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
          pendingCookies = cookiesToSet;
          pendingHeaders = headers;
        },
      },
    },
  );

  // ログイン情報（JWT）の署名を確かめて、ログイン中かどうかを調べる。
  // ※ この間に別の処理を挟まないこと（ログインが切れる原因になる）
  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = Boolean(data?.claims);

  const { pathname } = request.nextUrl;
  const isLoginPage = pathname === LOGIN_PATH;

  // リダイレクトするときも、更新した cookie を忘れずに付ける
  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    pendingCookies.forEach(({ name, value, options }) =>
      redirect.cookies.set(name, value, options),
    );
    Object.entries(pendingHeaders).forEach(([key, value]) =>
      redirect.headers.set(key, value),
    );
    return redirect;
  };

  if (!isLoggedIn && !isLoginPage) {
    return redirectTo(LOGIN_PATH);
  }
  if (isLoggedIn && isLoginPage) {
    return redirectTo("/");
  }

  return response;
}

export const config = {
  matcher: [
    // 次のものには proxy を使わない:
    //   api/            … API は自分でログインを確認して 401 を返す
    //   _next/static    … JavaScript や CSS
    //   _next/image     … 画像の最適化
    //   favicon.ico・画像ファイル
    "/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
