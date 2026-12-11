-- =====================================================================
-- 003_revoke_documents_table_privileges.sql
-- documents テーブルへの、ブラウザ側（anon）とログインユーザー（authenticated）の
-- テーブル権限を外す。
--
-- 実行方法: このファイルの中身を Supabase の SQL Editor に貼り付けて実行する
--
-- なぜ必要か:
--   Supabase は public スキーマのテーブルに、最初から anon・authenticated の権限を付ける。
--   今は RLS（001 で有効化、ポリシーなし）のおかげで1件も読めないが、
--   将来うっかり RLS を外したときに、公開キーで全文書が読めてしまう。
--   権限そのものも外して、守りを2重にしておく。
--
--   検索はサーバー側で secret key（service_role）を使うので、この変更の影響は受けない。
-- =====================================================================

revoke all on table public.documents from anon, authenticated;
