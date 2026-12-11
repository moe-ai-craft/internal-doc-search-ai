// =====================================================================
// lib/ingest/pdf-chunks.ts
// PDF を「章 × ページ」のチャンクに分ける。
//
// PDF には Markdown の「##」や「-」のような目印がないので、
// 文字の「位置」と「大きさ」から、見出し・箇条書き・表を見分けて、
// Markdown に近い形の文章を作り直してからチャンクにする。
//
// ※ 見分け方は docs/ の PDF（HTML から Chrome で作られたもの）に合わせている。
//   数字は決め打ちにせず「一番多い文字の大きさ＝本文」のように相対的に決めるが、
//   作りの違う PDF では調整が必要になることがある。
// =====================================================================

import { extractTextItems, getDocumentProxy } from "unpdf";
import { normalizeText } from "@/lib/text/normalize";

/** 1つのチャンク（documents テーブルの1行分。embedding はまだ付けない） */
export type PdfChunk = {
  content: string;
  source_file: string;
  page_number: number;
  department: string | null;
  metadata: { title: string; section: string };
};

/** unpdf が返す文字のかたまり1つ分（使う項目だけ） */
type TextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  hasEOL: boolean; // pdf.js が付ける「行末」の印。長い文が折り返された行に付く
};

/** 同じ高さに並んだ文字のかたまりをまとめた「1行」 */
type Line = {
  page: number;
  x: number; // 行の書き始めの位置（左端）
  fontSize: number;
  cells: string[]; // 表のように大きく離れた部分ごとに分けた文字（ふつうは1つ）
  wrapsToNext: boolean; // 次の行に折り返して続いているか
};

// 同じ行とみなす高さのずれ（これより小さければ同じ行）
const SAME_LINE_TOLERANCE = 2;

// ---------------------------------------------------------------------
// 1. 文字のかたまりを「行」にまとめる
// ---------------------------------------------------------------------
function buildLines(items: TextItem[], page: number): Line[] {
  // 上から下（y が大きい順）、同じ高さなら左から右に並べる
  const sorted = items
    .filter((it) => it.str.trim() !== "")
    .sort((a, b) => b.y - a.y || a.x - b.x);

  // 高さがほぼ同じものを1行にまとめる
  const rows: TextItem[][] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - item.y) < SAME_LINE_TOLERANCE) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  }

  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const fontSize = Math.max(...row.map((it) => it.fontSize));

    // となりのかたまりとの間が大きく空いていたら「表の別の列」、
    // 少しだけ空いていたら空白、ほぼ空いていなければそのままつなぐ
    // （部首の文字のところで、1つの単語が細かく分かれているため）
    const cells: string[] = [];
    let current = "";
    let prevEnd: number | null = null;
    for (const it of row) {
      const gap = prevEnd === null ? 0 : it.x - prevEnd;
      if (prevEnd !== null && gap > fontSize * 2) {
        cells.push(current.trim());
        current = "";
      } else if (prevEnd !== null && gap > fontSize * 0.25 && !current.endsWith(" ")) {
        current += " ";
      }
      current += it.str;
      prevEnd = it.x + it.width;
    }
    cells.push(current.trim());

    return {
      page,
      x: row[0].x,
      fontSize,
      cells: cells.map(normalizeText),
      wrapsToNext: row.some((it) => it.hasEOL),
    };
  });
}

/** 一番多く使われている文字の大きさ（文字数で数える）＝本文の大きさ */
function findBodyFontSize(lines: Line[]): number {
  const counts = new Map<number, number>();
  for (const line of lines) {
    const size = Math.round(line.fontSize * 10) / 10;
    const chars = line.cells.join("").length;
    counts.set(size, (counts.get(size) ?? 0) + chars);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

// ---------------------------------------------------------------------
// 2. PDF 1つをチャンクの配列にする
// ---------------------------------------------------------------------
export async function chunkPdf(fileName: string, data: Uint8Array): Promise<PdfChunk[]> {
  const pdf = await getDocumentProxy(data);
  const { items } = await extractTextItems(pdf);

  const lines = items.flatMap((pageItems, i) => buildLines(pageItems, i + 1));
  if (lines.length === 0) {
    throw new Error(`${fileName}: 文字を取り出せませんでした（画像だけの PDF かもしれません）`);
  }

  const bodySize = findBodyFontSize(lines);
  const titleSize = Math.max(...lines.map((l) => l.fontSize));
  // 本文の行の左端（一番左）。これより右から始まる行は箇条書き
  const bodyLines = lines.filter((l) => Math.abs(l.fontSize - bodySize) < 0.5);
  const leftMargin = Math.min(...bodyLines.map((l) => l.x));

  const isTitle = (l: Line) => l.fontSize >= titleSize - 0.5;
  const isHeading = (l: Line) => !isTitle(l) && l.fontSize > bodySize * 1.05;
  const isNote = (l: Line) => l.fontSize < bodySize * 0.85; // 「サンプル文書です」などの小さい注意書き
  const isTableRow = (l: Line) => l.cells.length >= 2;

  // タイトル（一番大きい文字）と、管轄（部署）
  const title = lines.find(isTitle)?.cells.join(" ") ?? fileName;
  const deptLine = lines.find((l) => l.cells.join("").includes("管轄:"));
  const department = deptLine?.cells.join("").match(/管轄:\s*([^/\s]+)/)?.[1] ?? null;

  const chunks: PdfChunk[] = [];
  let section: string | null = null; // 今読んでいる見出し（最初の見出しより前は null）
  let page = 1;
  let body: string[] = []; // 今のチャンクの本文（1要素＝1行）
  let tableRows = 0; // 今続いている表の行数（見出し行の下に区切り線を入れるため）
  let prev: Line | null = null; // 1つ前の本文の行（折り返しの判定に使う）

  // 今まで集めた本文を1チャンクとして確定する
  const flush = () => {
    const text = body.join("\n").trim();
    if (section !== null && text !== "") {
      chunks.push({
        content: `【${title} > ${section}】\n${text}`,
        source_file: fileName,
        page_number: page,
        department,
        metadata: { title, section },
      });
    }
    body = [];
    tableRows = 0;
    prev = null;
  };

  for (const line of lines) {
    // ページが変わったら、同じ章でも別のチャンクにする（章 × ページ）
    if (line.page !== page) {
      flush();
      page = line.page;
    }

    if (isTitle(line) || isNote(line)) continue;

    if (isHeading(line)) {
      flush();
      section = line.cells.join(" ");
      continue;
    }

    if (section === null) continue; // 最初の見出しより前（作成日・管轄の行など）は入れない

    // 表：| a | b | c | の形にする。1行目（見出し行）の下に区切り線を入れる
    if (isTableRow(line)) {
      body.push(`| ${line.cells.join(" | ")} |`);
      if (tableRows === 0) {
        body.push(`| ${line.cells.map(() => "---").join(" | ")} |`);
      }
      tableRows++;
      prev = null;
      continue;
    }
    tableRows = 0;

    const text = line.cells[0];

    // 折り返しの続き：前の行に「行末」の印があり、書き始めの位置が同じなら、前の行につなげる。
    // （右端まで届いているかで判断すると、たまたま長い別の箇条書きまでつなげてしまう）
    const wrapped =
      prev !== null && prev.wrapsToNext && Math.abs(prev.x - line.x) < 2;
    if (wrapped && body.length > 0) {
      body[body.length - 1] += text;
    } else if (line.x > leftMargin + 8 && !/^\d+\.\s/.test(text)) {
      // 本文より右から始まる行は箇条書き（「・」や「-」は PDF では消えているので付け直す）
      body.push(`- ${text}`);
    } else {
      body.push(text);
    }
    prev = line;
  }
  flush();

  return chunks;
}
