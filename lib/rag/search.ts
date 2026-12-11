// =====================================================================
// lib/rag/search.ts
// 質問ベクトルに近いチャンクを Supabase（match_documents）から探す。
// 類似度がしきい値未満のチャンクはここで捨てる。
// =====================================================================

import { createClient } from "@supabase/supabase-js";
import type { ChatSource } from "@/lib/chat-types";
import { MATCH_COUNT, SIMILARITY_THRESHOLD } from "@/lib/rag-config";

/** match_documents が返す1行の形 */
type MatchRow = {
  id: string;
  content: string;
  source_file: string;
  page_number: number | null;
  metadata: { title?: string; section?: string } | null;
  similarity: number;
};

/** 検索で見つかったチャンク（本文＋出典） */
export type FoundChunk = {
  content: string;
  source: ChatSource;
};

/**
 * 近いチャンクを MATCH_COUNT 件取り、しきい値以上のものだけ返す。
 * secret key（service_role）を使うので、必ずサーバー側で呼ぶこと。
 */
export async function searchChunks(
  queryEmbedding: number[],
  supabaseUrl: string,
  supabaseSecretKey: string,
): Promise<FoundChunk[]> {
  const supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: { persistSession: false },
  });

  const { data, error } = await supabase.rpc("match_documents", {
    query_embedding: queryEmbedding,
    match_count: MATCH_COUNT,
  });
  if (error) {
    throw new Error(`match_documents の呼び出しに失敗: ${error.message}`);
  }

  const rows = (data ?? []) as MatchRow[];

  return rows
    .filter((row) => row.similarity >= SIMILARITY_THRESHOLD)
    .map((row) => ({
      content: row.content,
      source: {
        sourceFile: row.source_file,
        title: row.metadata?.title ?? "",
        section: row.metadata?.section ?? "",
        pageNumber: row.page_number,
        similarity: row.similarity,
      },
    }));
}
