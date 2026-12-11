// =====================================================================
// scripts/eval.ts
// 12問テスト：docs/case3-test-questions.csv の質問を1問ずつ answerQuestionWithChunks に渡し、
// 「該当なしの判定・出典・正答・応答時間」を判定して集計する。
// 結果は eval-results/ に日時入りの Markdown で保存する。
//
// 実行方法: npm run eval
// ※ HTTP やログインは通さず、answerQuestionWithChunks を直接呼ぶ。
// ※ lib/rag/env.ts に import "server-only" があるため、package.json では
//   tsx --conditions=react-server で実行している（付けないと読み込みエラーになる）。
// ※ 実行のたびに OpenAI と Claude の API を呼ぶので、少しだけ費用がかかる。
// =====================================================================

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { ChatResponse } from "@/lib/chat-types";
import { MATCH_COUNT, SIMILARITY_THRESHOLD } from "@/lib/rag-config";
import { CLAUDE_MODEL } from "@/lib/rag/answer";
import { answerQuestionWithChunks } from "@/lib/rag/answer-question";
import type { FoundChunk } from "@/lib/rag/search";

const CSV_PATH = path.join(process.cwd(), "docs", "case3-test-questions.csv");
const RESULTS_DIR = path.join(process.cwd(), "eval-results");

/** 採点に使う Claude のモデル（回答を作るモデルより強いモデルで採点する） */
const GRADER_MODEL = "claude-opus-5-5";

/** 応答時間の目標（秒） */
const TIME_LIMIT_SEC = 5;

// ---------------------------------------------------------------------
// 型
// ---------------------------------------------------------------------

/** CSV の1行 */
type TestCase = {
  no: string;
  question: string;
  expectedAnswer: string;
  expectedDocs: string[]; // 拡張子なしのファイル名（例: case3-doc2-expense-manual）
  expectedSection: string;
  kind: string; // 種別（そのままの文字）
  shouldFind: boolean; // 種別が「該当あり」なら true
};

type Verdict = "正解" | "部分的に正解" | "不正解";

/** 1問分の結果 */
type CaseResult = {
  test: TestCase;
  response: ChatResponse | null; // エラーのときは null
  error: string | null;
  seconds: number;
  foundOk: boolean; // a. 該当なしの判定が合っているか
  sourceOk: boolean | null; // b. 出典（該当なしの問題は null = 判定しない）
  verdict: Verdict; // c. 正答
  reason: string; // c. の理由
  timeOk: boolean; // d. 応答時間
};

// ---------------------------------------------------------------------
// CSV の読み込み
// ---------------------------------------------------------------------

/**
 * CSV を読んで TestCase の配列にする。
 * 「期待される回答」に引用符なしのカンマ（例: 月額3,000円）が入っている行があるので、
 * 前の2列と後ろの3列を固定で取り、残った真ん中を「期待される回答」としてつなげ直す。
 */
async function loadTestCases(): Promise<TestCase[]> {
  const text = (await readFile(CSV_PATH, "utf-8")).replace(/^﻿/, ""); // 先頭の BOM を外す
  const lines = text.replace(/\r\n/g, "\n").split("\n").filter((line) => line.trim() !== "");

  return lines.slice(1).map((line, i) => {
    const fields = line.split(",");
    if (fields.length < 6) {
      throw new Error(`CSV の ${i + 2} 行目の列が足りません: ${line}`);
    }
    const n = fields.length;
    const kind = fields[n - 1].trim();
    return {
      no: fields[0].trim(),
      question: fields[1].trim(),
      expectedAnswer: fields.slice(2, n - 3).join(",").trim(),
      // 「doc2 / doc4」のように複数あるときは「/」で区切る
      expectedDocs: fields[n - 3].split("/").map((d) => stripExtension(d.trim())),
      expectedSection: fields[n - 2].trim(),
      kind,
      shouldFind: !kind.startsWith("該当なし"),
    };
  });
}

/** ファイル名から .md / .pdf を外す */
function stripExtension(fileName: string): string {
  return fileName.replace(/\.(md|pdf)$/i, "");
}

// ---------------------------------------------------------------------
// 採点（Claude に「回答」を「期待される回答」と「AIに渡した文書」で確かめさせる）
// ---------------------------------------------------------------------

const GRADER_SYSTEM_PROMPT = `あなたは社内文書検索AIの回答を採点する、厳しい採点者です。
<文書> は、AIが回答を作るときに渡された社内文書の抜粋です。
<AIの回答> を、次の2つの基準だけで判定してください。
  基準1: <期待される回答> の要素がそろっているか
  基準2: <AIの回答> の内容が、すべて <文書> に書かれているか

判定は次の3つから選びます。
- 正解: 期待される回答の要素がすべて含まれ、数値や条件がすべて一致し、回答の内容はすべて <文書> に書かれている。
- 部分的に正解: 回答の内容はすべて <文書> に書かれていて誤りもないが、期待される回答の要素の一部が欠けている。
- 不正解: 次のどれかに当てはまる。
  - 数字・日数・時間・時刻・金額・回数・文字数・期限などが、期待される回答や <文書> と1つでも違う
  - 期待される回答や <文書> と矛盾する内容が含まれている
  - <文書> に書かれていない内容を付け足している（推測・一般論・文書にない条件など）
  - 質問に答えていない、または「見つかりません」と答えている

採点の注意:
- 一般常識や法律の知識で正誤を判断しない。<文書> に書かれていれば、世間一般の基準と違っていても正しいとみなす。
- 期待される回答に含まれない補足でも、<文書> に書かれている内容なら減点しない。
- 言い回しや語順の違い、敬語の有無、「です・ます」の違いは気にしない。
- 甘く採点しない。迷ったら厳しい方を選ぶ。
- 理由は日本語で、1〜2文で短く書く。何が合っていて何が違う（欠けている・文書にない）かを具体的に書く。`;

/** 採点結果の JSON の形（構造化出力で、この形でしか返せないようにする） */
const GRADE_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["正解", "部分的に正解", "不正解"] },
    reason: { type: "string" },
  },
  required: ["verdict", "reason"],
  additionalProperties: false,
};

/** 回答を作るときに Claude に渡したチャンクを、採点用の <文書> にまとめる */
function buildGraderDocuments(chunks: FoundChunk[]): string {
  return chunks
    .map((chunk, i) => {
      const s = chunk.source;
      const page = s.pageNumber !== null ? ` ${s.pageNumber}ページ` : "";
      return `<文書 番号="${i + 1}" 出典="${s.sourceFile}${page} / ${s.section}">\n${chunk.content}\n</文書>`;
    })
    .join("\n\n");
}

async function gradeAnswer(
  client: Anthropic,
  test: TestCase,
  answer: string,
  chunks: FoundChunk[],
): Promise<{ verdict: Verdict; reason: string }> {
  const response = await client.messages.create({
    model: GRADER_MODEL,
    max_tokens: 4000,
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: GRADE_SCHEMA },
    },
    system: GRADER_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `${buildGraderDocuments(chunks)}\n\n<質問>${test.question}</質問>\n<期待される回答>${test.expectedAnswer}</期待される回答>\n<AIの回答>${answer}</AIの回答>`,
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("採点を断られました（refusal）");
  }
  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
  const parsed = JSON.parse(text) as { verdict: Verdict; reason: string };
  return parsed;
}

// ---------------------------------------------------------------------
// 1問を実行して判定する
// ---------------------------------------------------------------------

async function runCase(client: Anthropic, test: TestCase): Promise<CaseResult> {
  // 応答時間は回答を作る分だけを測る（採点の時間は含めない）
  const start = performance.now();
  let response: ChatResponse | null = null;
  let chunks: FoundChunk[] = []; // 回答を作るときに Claude に渡したチャンク（採点に使う）
  let error: string | null = null;
  try {
    ({ response, chunks } = await answerQuestionWithChunks(test.question));
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const seconds = (performance.now() - start) / 1000;
  const timeOk = seconds <= TIME_LIMIT_SEC;

  if (!response) {
    return {
      test, response, error, seconds, timeOk,
      foundOk: false,
      sourceOk: test.shouldFind ? false : null,
      verdict: "不正解",
      reason: `エラー: ${error}`,
    };
  }

  // a. 該当なしの判定
  const foundOk = response.found === test.shouldFind;

  // b. 出典：期待される文書が「すべて」sources に入っているか（該当ありの問題だけ）
  const returnedDocs = new Set(response.sources.map((s) => stripExtension(s.sourceFile)));
  const sourceOk = test.shouldFind
    ? test.expectedDocs.every((doc) => returnedDocs.has(doc))
    : null;

  // c. 正答
  let verdict: Verdict;
  let reason: string;
  if (!test.shouldFind) {
    // 該当なしの問題は「見つかりません」と答えられたかで決める（Claude は呼ばない）
    verdict = foundOk ? "正解" : "不正解";
    reason = foundOk
      ? "「該当する情報が見つかりません」と回答できた"
      : "文書にない質問なのに回答してしまった（ハルシネーション）";
  } else if (!response.found) {
    // 該当ありなのに見つからなかった：採点するまでもなく不正解
    verdict = "不正解";
    reason = "文書に答えがあるのに「該当する情報が見つかりません」と回答した";
  } else {
    try {
      ({ verdict, reason } = await gradeAnswer(client, test, response.answer, chunks));
    } catch (err) {
      verdict = "不正解";
      reason = `採点エラー: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  return { test, response, error, seconds, timeOk, foundOk, sourceOk, verdict, reason };
}

// ---------------------------------------------------------------------
// 集計と Markdown
// ---------------------------------------------------------------------

function summarize(results: CaseResult[]) {
  const findCases = results.filter((r) => r.test.shouldFind);
  const notFindCases = results.filter((r) => !r.test.shouldFind);
  const count = (verdict: Verdict) => findCases.filter((r) => r.verdict === verdict).length;
  const times = results.map((r) => r.seconds);

  return {
    findTotal: findCases.length,
    correct: count("正解"),
    partial: count("部分的に正解"),
    wrong: count("不正解"),
    sourceOk: findCases.filter((r) => r.sourceOk).length,
    notFindTotal: notFindCases.length,
    notFindOk: notFindCases.filter((r) => r.verdict === "正解").length,
    foundOk: results.filter((r) => r.foundOk).length,
    avgSec: times.reduce((a, b) => a + b, 0) / times.length,
    maxSec: Math.max(...times),
    overLimit: results.filter((r) => !r.timeOk).length,
    total: results.length,
  };
}

/** Markdown の表のセルに入れられるようにする（| と改行をエスケープ） */
function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
}

const mark = (ok: boolean | null) => (ok === null ? "－" : ok ? "○" : "×");

function buildMarkdown(results: CaseResult[], startedAt: string): string {
  const s = summarize(results);
  const pct = (n: number, d: number) => (d === 0 ? "-" : `${Math.round((n / d) * 100)}%`);
  const lines: string[] = [];

  lines.push(`# 12問テスト結果（${startedAt}）`, "");
  lines.push("## 設定", "");
  lines.push(`- 回答モデル: ${CLAUDE_MODEL}`);
  lines.push(`- 採点モデル: ${GRADER_MODEL}`);
  lines.push(`- MATCH_COUNT: ${MATCH_COUNT}`);
  lines.push(`- SIMILARITY_THRESHOLD: ${SIMILARITY_THRESHOLD}`);
  lines.push(`- 応答時間の目標: ${TIME_LIMIT_SEC}秒以内`, "");

  lines.push("## 集計", "");
  lines.push("| 項目 | 結果 |", "|---|---|");
  lines.push(`| 正答率（該当あり${s.findTotal}問） | ${s.correct}/${s.findTotal}（${pct(s.correct, s.findTotal)}）　部分的に正解 ${s.partial}・不正解 ${s.wrong} |`);
  lines.push(`| 出典の一致 | ${s.sourceOk}/${s.findTotal} |`);
  lines.push(`| 該当なしの正解 | ${s.notFindOk}/${s.notFindTotal} |`);
  lines.push(`| 該当なしの判定（全${s.total}問） | ${s.foundOk}/${s.total} |`);
  lines.push(`| 応答時間 | 平均 ${s.avgSec.toFixed(1)}秒・最大 ${s.maxSec.toFixed(1)}秒（${TIME_LIMIT_SEC}秒超え ${s.overLimit}問） |`, "");

  lines.push("## 1問ずつの結果", "");
  lines.push("| 番号 | 種別 | 質問 | a. 該当判定 | b. 出典 | c. 正答 | d. 秒数 | 理由 |");
  lines.push("|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    lines.push(
      `| ${r.test.no} | ${r.test.shouldFind ? "該当あり" : "該当なし"} | ${cell(r.test.question)} | ${mark(r.foundOk)} | ${mark(r.sourceOk)} | ${r.verdict} | ${r.seconds.toFixed(1)}${r.timeOk ? "" : " ×"} | ${cell(r.reason)} |`,
    );
  }
  lines.push("");

  const problems = results.filter(
    (r) => r.verdict !== "正解" || r.sourceOk === false || !r.foundOk,
  );
  lines.push("## 正解でなかった問題の詳細", "");
  if (problems.length === 0) {
    lines.push("なし", "");
  }
  for (const r of problems) {
    lines.push(`### ${r.test.no}. ${r.test.question}`, "");
    lines.push(`- 判定: ${r.verdict}（該当判定 ${mark(r.foundOk)}・出典 ${mark(r.sourceOk)}）`);
    lines.push(`- 理由: ${r.reason}`);
    lines.push(`- 期待される回答: ${r.test.expectedAnswer}`);
    lines.push(`- 期待される出典: ${r.test.expectedDocs.join(" / ")}（${r.test.expectedSection}）`);
    if (r.response) {
      lines.push(`- 実際の回答: ${r.response.answer.replace(/\r?\n/g, " ")}`);
      const src = r.response.sources
        .map((x) => `${x.sourceFile} [${x.section}] ${x.similarity.toFixed(3)}`)
        .join(" / ");
      lines.push(`- 実際の出典: ${src || "なし"}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

/** 日本時間の日時（表示用と、ファイル名用） */
function nowInTokyo() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  return {
    display: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
    fileName: `${parts.year}-${parts.month}-${parts.day}_${parts.hour}${parts.minute}.md`,
  };
}

// ---------------------------------------------------------------------
// メイン処理
// ---------------------------------------------------------------------
async function main() {
  process.loadEnvFile(".env.local");
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(".env.local に ANTHROPIC_API_KEY がありません");
  }
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const startedAt = nowInTokyo();

  const tests = await loadTestCases();
  console.log(`${tests.length}問のテストを実行します\n`);

  // 時間を正しく測るため、1問ずつ順番に実行する
  const results: CaseResult[] = [];
  for (const test of tests) {
    const r = await runCase(client, test);
    results.push(r);
    console.log(
      `${test.no.padStart(2)}. ${r.verdict.padEnd(6, "　")} 該当${mark(r.foundOk)} 出典${mark(r.sourceOk)} ${r.seconds.toFixed(1)}秒  ${test.question}`,
    );
  }

  const s = summarize(results);
  console.log("\n===== 集計 =====");
  console.log(`正答率（該当あり${s.findTotal}問）: ${s.correct}/${s.findTotal}（部分的に正解 ${s.partial}・不正解 ${s.wrong}）`);
  console.log(`出典の一致: ${s.sourceOk}/${s.findTotal}`);
  console.log(`該当なしの正解: ${s.notFindOk}/${s.notFindTotal}`);
  console.log(`応答時間: 平均 ${s.avgSec.toFixed(1)}秒・最大 ${s.maxSec.toFixed(1)}秒（${TIME_LIMIT_SEC}秒超え ${s.overLimit}問）`);

  await mkdir(RESULTS_DIR, { recursive: true });
  const outPath = path.join(RESULTS_DIR, startedAt.fileName);
  await writeFile(outPath, buildMarkdown(results, startedAt.display), "utf-8");
  console.log(`\n結果を保存しました: eval-results/${startedAt.fileName}`);
}

main().catch((err) => {
  console.error("エラー:", err instanceof Error ? err.message : err);
  process.exit(1);
});
