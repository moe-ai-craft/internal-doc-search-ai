-- =====================================================================
-- 002_before_user_created_hook.sql
-- 新規登録の入口で、許可ドメイン以外のメールアドレスを拒否する。
-- Supabase Auth の「Before User Created」フックから呼ばれる関数を作る。
--
-- 実行方法:
--   1. このファイルの中身を Supabase の SQL Editor に貼り付けて実行する
--   2. ダッシュボードの Authentication → Auth Hooks で、
--      「Before User Created」に public.hook_before_user_created を設定する
--
-- ★ 許可ドメインについて
--   開発中は gmail.com を許可している（Gmail を持っていれば誰でも登録できる状態）。
--   納品時には、クライアントの社内メールのドメインに変えること。
--   アプリ側の .env.local の ALLOWED_EMAIL_DOMAIN にも同じドメインを書いているので、
--   変えるときは「このテーブル」と「ALLOWED_EMAIL_DOMAIN」の両方を必ず直す。
--
--   ドメインの変え方（例: クライアントのドメインが client-company.co.jp のとき）:
--     insert into private.allowed_email_domains (domain) values ('client-company.co.jp');
--     delete from private.allowed_email_domains where domain = 'gmail.com';
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. 許可ドメインを入れておくテーブルを作る（private スキーマ）
-- ---------------------------------------------------------------------
-- public スキーマに置くと、ブラウザ側の API（publishable key）から見える場所に
-- 出てしまうので、API に公開されていない private スキーマに置く。
create schema if not exists private;

create table if not exists private.allowed_email_domains (
  -- 許可するドメイン（例: gmail.com）。「@」は付けず、小文字で入れる
  domain text primary key
    check (domain <> '' and domain = lower(domain) and domain not like '%@%'),

  -- 行を作った日時
  created_at timestamptz not null default now()
);

-- 開発中の許可ドメイン。★ 納品時にクライアントのドメインに変える（上の説明を参照）
insert into private.allowed_email_domains (domain)
values ('gmail.com')
on conflict (domain) do nothing;   -- すでに入っていれば何もしない（何度実行しても大丈夫）


-- ---------------------------------------------------------------------
-- 2. テーブルの権限：フックを実行する supabase_auth_admin だけが読める
-- ---------------------------------------------------------------------
-- ブラウザ側（anon）とログインユーザー（authenticated）からは一切触れないようにする
revoke all on schema private from public, anon, authenticated;
revoke all on table private.allowed_email_domains from public, anon, authenticated;

-- フックは supabase_auth_admin という役割で実行されるので、読む権限を与える
grant usage on schema private to supabase_auth_admin;
grant select on table private.allowed_email_domains to supabase_auth_admin;

-- 念のため RLS も有効にして、supabase_auth_admin が読むことだけを許可する
alter table private.allowed_email_domains enable row level security;

drop policy if exists "auth admin can read allowed domains" on private.allowed_email_domains;
create policy "auth admin can read allowed domains"
  on private.allowed_email_domains
  as permissive
  for select
  to supabase_auth_admin
  using (true);


-- ---------------------------------------------------------------------
-- 3. フック用の関数を作る
-- ---------------------------------------------------------------------
-- Supabase Auth が、ユーザーを作る直前にこの関数を呼ぶ。
--   引数 event … 登録しようとしているユーザーの情報（event->'user'->>'email' にメール）
--   戻り値     … {} なら登録を許可、{"error": {...}} なら登録を拒否
--
-- ドメインは「@ より後ろが完全一致するか」で判定する（大文字・小文字は区別しない）。
-- 末尾一致にすると evil-gmail.com のような別ドメインを通してしまうので使わない。
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
set search_path = ''   -- 関数の中では、スキーマ名を必ず書いて参照する（安全のため）
as $$
declare
  user_email   text;
  email_domain text;
begin
  user_email := event->'user'->>'email';

  -- 最後の「@」より後ろを取り出して小文字にする（メールがなければ null）
  email_domain := lower(substring(user_email from '@([^@]+)$'));

  if email_domain is not null and exists (
    select 1
    from private.allowed_email_domains as d
    where d.domain = email_domain
  ) then
    return '{}'::jsonb;   -- 許可ドメイン：登録を許可する
  end if;

  -- 許可ドメイン以外（またはメールアドレスがない）：登録を拒否する。
  -- message はログイン画面にそのまま表示される
  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'このメールアドレスでは登録できません。社内メールアドレスを使ってください。'
    )
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 4. 関数の権限：supabase_auth_admin だけが実行できる
-- ---------------------------------------------------------------------
-- 関数は作った直後、誰でも実行できる状態なので、ほかの役割からは外す
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
