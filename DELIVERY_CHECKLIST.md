# 納品前チェックリスト

社内文書検索AI（株式会社テックブリッジ向け）を納品・公開する前に、必ず確認すること。
開発中の設定のまま公開すると、**社外の人でも登録して社内文書の内容を引き出せる状態**になる。

---

## 現在の状態（2026-12-12 時点）

- 本番URL：https://internal-doc-search-ai.vercel.app
- [x] **Vercel にデプロイ済み**（サーバー側の処理は東京リージョン `hnd1`）
  - ログインしていない状態で `/api/chat` に質問を送ると 401、トップページを開くと `/login` に移動（307）することを確認済み
- [x] **新規登録を停止済み**（Supabase の設定で、新しいユーザーの登録を受け付けない）
  - 新規登録を再開するときは、先に下の 1 と 2 を済ませること

---

## 1. 許可ドメインをクライアントのドメインに変える（必須）

開発中は `gmail.com` を許可している。**2か所とも**クライアントの社内メールのドメインに変える。

- [ ] `.env.local`（とデプロイ先の環境変数）の `ALLOWED_EMAIL_DOMAIN`
  - アプリ側のチェック（`/api/chat` が 403 を返す判定）に使う
- [ ] Supabase の `private.allowed_email_domains` テーブル
  - 新規登録の入口（Before User Created フック）のチェックに使う
  - SQL Editor で実行する（例: クライアントのドメインが `client-company.co.jp` のとき）

    ```sql
    insert into private.allowed_email_domains (domain) values ('client-company.co.jp');
    delete from private.allowed_email_domains where domain = 'gmail.com';
    select * from private.allowed_email_domains;  -- クライアントのドメインだけになっていることを確認
    ```

- [ ] 変えたあと、`gmail.com` のアドレスでは新規登録できないこと、すでにある `gmail.com` のユーザーで質問すると 403 になることを確認する
- [ ] 開発中に作った `gmail.com` などのテスト用ユーザーを「Authentication → Users」から削除する

## 2. メール確認（Confirm email）をオンに戻す（必須）

- [ ] 「Authentication → Sign In / Providers → Email」で **Confirm email をオン**にする

メール確認がオフのままだと、**持っていないメールアドレス（例: `someone@クライアントのドメイン`）でも登録してログインできる**。
許可ドメインの制限が意味をなさなくなるので、1 とセットで必ず行う。

- [ ] オンにしたあと、新規登録すると確認メールが届き、リンクを開くまでログインできないことを確認する

## 3. Supabase のダッシュボードで確認すること

- [ ] **Auth Hooks**：「Authentication → Auth Hooks」で、Before User Created に `public.hook_before_user_created`（Postgres）が設定され、有効になっている
- [ ] **匿名ログインが無効**：「Authentication → Sign In / Providers」で Anonymous sign-ins がオフ
- [ ] **外部ログインが無効**：同じ画面で、Google・GitHub などのプロバイダーが使われていない（メール＋パスワードだけ）
- [ ] **Data API の公開スキーマ**：「Project Settings → Data API」の Exposed schemas に `private` が**入っていない**
- [ ] **SQL がすべて実行済み**：`supabase/migrations/` の 001・002・003 を SQL Editor で実行している
  - 確認用（すべて `false` なら OK）

    ```sql
    select has_function_privilege('anon', 'public.match_documents(extensions.vector, int)', 'execute') as anon_can_search,
           has_table_privilege('anon', 'public.documents', 'select') as anon_can_read_documents,
           has_table_privilege('authenticated', 'public.documents', 'select') as user_can_read_documents;
    ```

## 4. API の月額の利用上限を設定する

大量に質問を送られたときに、費用が上がり続けないようにする（アプリ側の回数制限はまだない。5 を参照）。

- [ ] **OpenAI**：管理画面（Billing → Limits）で月額の上限を設定する
- [ ] **Anthropic**：Claude Console（Settings → Limits）で月額の上限を設定する
- [ ] 上限に近づいたときの通知メールの宛先を、クライアントの担当者と確認する

## 5. Phase 2 で対応すること（今回の納品には含めない）

- **回数制限（レート制限）**：1人あたり・時間あたりの質問数の上限
  - 質問ログ・管理画面と一緒に作る（質問ログがあれば、ユーザーごとの回数を数えられるため）
  - それまでは 4 の月額上限で費用の上限を守る

## 6. 最後の確認

- [ ] `npm run eval` を実行して、12問テストの結果が前回と変わらない（`eval-results/` に保存される）
- [ ] デプロイ先の環境変数に、`NEXT_PUBLIC_` 付きの秘密の値（secret key・API キー）が入っていない
  - `NEXT_PUBLIC_` が付いてよいのは `NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_ANON_KEY`（publishable key）だけ
