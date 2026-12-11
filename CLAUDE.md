@AGENTS.md

# プロジェクト概要
架空企業「株式会社テックブリッジ」向けの社内文書検索AI（RAG）。スクールの模擬案件。

# 技術構成
- Next.js（App Router, TypeScript, Tailwind）※srcディレクトリなし、appディレクトリ直下
- Supabase（東京リージョン）+ pgvector
- Embedding: OpenAI text-embedding-3-small（1536次元）
- 回答生成: Anthropic Claude API
- 認証: Supabase Auth（社内メールドメイン制限）

# MVPスコープ
- 文書取り込み（まずdocs/のMarkdown、後でPDF）→ チャンキング → Embedding → pgvector保存
- 質問 → ベクトル検索（上位5件）→ Claudeが出典（ファイル名＋ページ番号）付きで回答
- 文書にない質問には「該当する情報が見つかりません」と答える
- シンプルなチャットUI

# ルール
- APIキーは.env.localで管理し、コードに直接書かない
- service_roleキーはサーバー側でのみ使う
- 初心者が学びながら進めているので、変更内容は日本語で短く説明すること
- 一度に大きく作らず、小さく作って動作確認しながら進める
- 機能ごとに作業用ブランチを作り、動作確認できたらmainにマージする（マージ前に確認を取る）
- GitHubへのpushは、指示があるまでしない
- APIのやり取りの形は lib/chat-types.ts に従う。変更するときは確認を取る
