-- =====================================================================
-- 001_create_documents.sql
-- 社内文書検索AI（RAG）用：文書チャンクを保存するテーブルと検索関数
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. pgvector 拡張を有効にする
-- ---------------------------------------------------------------------
-- pgvector は「ベクトル（数字の並び）」を保存・比較できるようにする拡張機能。
-- Supabase では拡張機能を extensions スキーマに入れるのが推奨なので、そこに作る。
-- 「if not exists」は、すでに有効ならエラーにせず何もしない、という意味。
create extension if not exists vector with schema extensions;


-- ---------------------------------------------------------------------
-- 2. documents テーブルを作る
-- ---------------------------------------------------------------------
-- 文書を小さく分けた「チャンク」1つにつき1行を保存する。
create table if not exists public.documents (
  -- 行ごとの ID。gen_random_uuid() で自動的にランダムな ID が入る
  id uuid primary key default gen_random_uuid(),

  -- チャンクの本文（AI に渡す文章そのもの）。空は不可
  content text not null,

  -- 本文を OpenAI text-embedding-3-small でベクトル化したもの（1536 個の数字）
  embedding extensions.vector(1536),

  -- 元のファイル名（例: case3-doc1-employment-rules.md）。回答の出典表示に使う
  source_file text not null,

  -- 元のページ番号（PDF のとき）。Markdown にはページがないので null で OK
  page_number int,

  -- 文書を管轄する部署（例: 人事部）。Phase 2 の部署別アクセス制御で使う予定
  department text,

  -- 見出しなどの追加情報を JSON で自由に入れる欄。何もなければ空の {}
  metadata jsonb not null default '{}'::jsonb,

  -- 行を作った日時。now() で自動的に入る
  created_at timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 3. embedding に HNSW インデックスを付ける（コサイン距離）
-- ---------------------------------------------------------------------
-- インデックスは本の「索引」のようなもの。行が増えても検索を速く保てる。
-- HNSW は似たベクトルを高速に探すための仕組み。
-- vector_cosine_ops は「コサイン距離（向きの近さ）」で比べる、という指定。
-- OpenAI の Embedding はコサイン距離で比べるのが一般的。
create index if not exists documents_embedding_hnsw_idx
  on public.documents
  using hnsw (embedding extensions.vector_cosine_ops);


-- ---------------------------------------------------------------------
-- 4. RLS（行レベルセキュリティ）を有効にする
-- ---------------------------------------------------------------------
-- RLS を有効にして、ポリシー（誰に何を許すかのルール）を1つも作らないと、
-- ブラウザ側の公開キー（anon / publishable key）やログインユーザーからは
-- 一切読み書きできなくなる。
-- サーバー側の secret key（service_role）は RLS を素通りできるので、
-- サーバーからだけ読み書きできる状態になる。
-- ※ Phase 2 で部署別アクセス制御を作るときに、ここへポリシーを追加する。
alter table public.documents enable row level security;


-- ---------------------------------------------------------------------
-- 5. 類似検索の関数 match_documents を作る
-- ---------------------------------------------------------------------
-- 質問文のベクトルを受け取り、内容が近いチャンクを近い順に返す関数。
-- アプリからは supabase.rpc('match_documents', {...}) で呼び出す。
--
-- 引数:
--   query_embedding … 質問文をベクトル化したもの（1536 個の数字）
--   match_count     … 何件返すか。指定しなければ 5 件
--
-- 戻り値の similarity（類似度）は 1 - コサイン距離。
--   1 に近いほど似ている、0 に近いほど似ていない。
--   しきい値（「0.8 以上だけ」など）では絞り込まず、近い順に match_count 件返す。
create or replace function public.match_documents(
  query_embedding extensions.vector(1536),
  match_count int default 5
)
returns table (
  id uuid,
  content text,
  source_file text,
  page_number int,
  metadata jsonb,
  similarity float
)
language sql
stable                                  -- データを書き換えない関数であることを示す
set search_path = public, extensions    -- vector 型や <=> 演算子を見つけられるようにする
as $$
  select
    d.id,
    d.content,
    d.source_file,
    d.page_number,
    d.metadata,
    1 - (d.embedding <=> query_embedding) as similarity  -- <=> はコサイン距離を計算する演算子
  from public.documents as d
  where d.embedding is not null          -- ベクトル化がまだの行は対象外
  order by d.embedding <=> query_embedding  -- 距離が小さい（＝似ている）順に並べる
  limit match_count;                     -- 上位 match_count 件だけ返す
$$;

-- この関数をサーバー側（service_role）からだけ呼べるようにする。
-- 関数は作った直後、誰でも呼べる状態になっている（public に実行権限がある）。
-- RLS のおかげで anon から呼んでも結果は 0 件になるが、念のため権限自体も外しておく。
revoke execute on function public.match_documents(extensions.vector, int) from public, anon, authenticated;
grant execute on function public.match_documents(extensions.vector, int) to service_role;
