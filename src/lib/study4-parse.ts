import * as cheerio from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";
import type {
  Study4KeywordPair,
  Study4ParsedAttempt,
  Study4ParsedQuestion,
  Study4Skill,
} from "@/src/declaration/study4";
import { canonicalQtype } from "./qtype-canonical";

export interface Study4ResultRef {
  testId: number;
  slug: string;
  resultId: number;
  testUrl: string;
  summaryUrl: string;
  detailsUrl: string;
}

export function parseResultUrl(input: string): Study4ResultRef | null {
  const m = input.trim().match(/study4\.com\/tests\/(\d+)\/([^/?#]+)\/results\/(\d+)/i);
  if (!m) return null;
  const testUrl = `https://study4.com/tests/${m[1]}/${m[2]}/`;
  const summaryUrl = `${testUrl}results/${m[3]}/`;
  return {
    testId: Number(m[1]),
    slug: m[2],
    resultId: Number(m[3]),
    testUrl,
    summaryUrl,
    detailsUrl: `${summaryUrl}details/`,
  };
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

const normalizeForMatch = (s: string) =>
  squash(s.replace(/[[\]]/g, "").replace(/[’‘]/g, "'").replace(/[“”]/g, '"')).toLowerCase();

function textWithoutStrong($: CheerioAPI, el: Cheerio<AnyNode>) {
  const clone = el.clone();
  clone.find("strong").first().remove();
  return squash(clone.text());
}

function parseKeywords(raw: string): Study4KeywordPair[] {
  return raw
    .split(";")
    .map((chunk) => chunk.split("=").map(squash).filter(Boolean))
    .filter((parts) => parts.length > 0)
    .map(([question, ...rest]) => ({ question, passage: rest.join(" = ") }));
}

function fallbackType(instruction: string, group: Cheerio<AnyNode>): string {
  const t = instruction;
  if (/TRUE if/i.test(t)) return "True/False/Not Given";
  if (/YES if/i.test(t)) return "Yes/No/Not Given";
  if (/list of headings/i.test(t)) return "Matching Headings";
  if (/which (paragraph|section)/i.test(t)) return "Matching Information to Paragraphs";
  if (/Choose (the correct letter|TWO|THREE)/i.test(t)) return "Multiple Choice";
  if (/(map|plan|diagram)/i.test(t) && group.find("img").length > 0) return "Map/Plan/Diagram Labelling";
  const complete = t.match(/Complete the (\w+)/i);
  if (complete) return `${complete[1][0].toUpperCase()}${complete[1].slice(1).toLowerCase()} Completion`;
  if (/Answer the questions/i.test(t)) return "Short Answer";
  if (/Match|Write the correct letter/i.test(t)) return "Matching";
  return "Other";
}

function findGapContext($: CheerioAPI, group: Cheerio<AnyNode>, num: number): string {
  const gap = new RegExp(`(^|[^\\d])\\(?${num}\\)?\\s*(_{2,}|…|\\.{3,})`);
  let best = "";
  group.find("p, li, td").each((_, el) => {
    const node = $(el);
    if (node.closest(".question-explanation-wrapper").length) return;
    if (!gap.test(squash(node.text()))) return;
    const scope = el.tagName === "td" ? node.closest("tr") : node;
    const text = squash(scope.text());
    if (!best || text.length < best.length) best = text;
  });
  return best;
}

function locate(lines: string[], excerpt: string, skill: Study4Skill, part: number): string {
  const needle = normalizeForMatch(excerpt).slice(0, 40);
  if (!needle) return "";
  const idx = lines.findIndex((line) => normalizeForMatch(line).includes(needle));
  if (idx < 0) return "";
  if (skill === "listening") return `Part ${part} · line ${idx + 1}`;
  for (let i = idx; i >= 0; i--) {
    const m = lines[i].match(/^(?:Section|Paragraph)?\s*([A-Z])(?:[.:)]|\s)/);
    if (m) return `Passage ${part} · ${m[1]}`;
  }
  return `Passage ${part} · ¶${idx + 1}`;
}

type DetailsQuestion = Omit<Study4ParsedQuestion, "qtype"> & { fallbackType: string };

export function parseDetailsPage(html: string): { title: string; skill: Study4Skill; questions: DetailsQuestion[] } {
  const $ = cheerio.load(html);
  const title = squash($("title").text())
    .replace(/^Đáp án chi tiết:\s*/i, "")
    .replace(/\s*-\s*STUDY4$/i, "");
  const skill: Study4Skill =
    $(".context-transcript").length > 0 || /listening/i.test(title) ? "listening" : "reading";

  const questions: DetailsQuestion[] = [];
  const partByPane = new Map<string, number>();
  $('a[href^="#partcontent-"]').each((_, a) => {
    const n = squash($(a).text()).match(/(\d+)/);
    if (n) partByPane.set(($(a).attr("href") ?? "").slice(1), Number(n[1]));
  });

  $(".tab-pane").each((paneIndex, pane) => {
    const paneEl = $(pane);
    const part = partByPane.get(paneEl.attr("id") ?? "") ?? paneIndex + 1;
    const lineSelector = skill === "listening" ? ".context-transcript p" : ".context-content p";
    const lines = paneEl
      .find(lineSelector)
      .filter((_, p) => $(p).closest(".question-group-wrapper").length === 0)
      .map((_, p) => squash($(p).text()))
      .get()
      .filter(Boolean);

    paneEl.find(".question-group-wrapper").each((_, groupNode) => {
      const group = $(groupNode);
      const instruction = squash(
        group
          .find(".context-wrapper")
          .filter((__, c) => $(c).closest(".question-item-wrapper").length === 0)
          .first()
          .text(),
      );
      const groupType = fallbackType(instruction, group);

      group.find(".question-item-wrapper").each((__, itemNode) => {
        const item = $(itemNode);
        const q = item.find(".question-wrapper").first();
        const number = Number(squash(q.find(".question-number").first().text()));
        if (!number) return;

        const checked = q
          .find("input[type=radio], input[type=checkbox]")
          .filter((___, i) => $(i).attr("checked") !== undefined)
          .map((___, i) => $(i).attr("value") ?? "")
          .get();
        const typed = q.find("input[type=text]").first().attr("value") ?? "";
        const userAnswer = squash(checked.length ? checked.join(", ") : typed);

        const isWrong = q.find("input.wrong, select.wrong").length > 0;
        const isCorrect = !isWrong && userAnswer !== "";
        const correctNote = squash(q.find(".text-success").first().text()).replace(/^Đáp án đúng:\s*/i, "");
        const correctAnswer = correctNote || userAnswer;

        const sections: Record<string, string> = {};
        item.find(".question-explanation-wrapper .collapse > div").each((___, d) => {
          const label = squash($(d).find("strong").first().text()).replace(/:$/, "");
          sections[label] = textWithoutStrong($, $(d));
        });
        const excerpt = sections["Trích đoạn chứa đáp án"] ?? "";

        questions.push({
          number,
          part,
          question: squash(q.find(".question-text").first().text()) || findGapContext($, group, number),
          userAnswer,
          correctAnswer,
          isCorrect,
          keywords: parseKeywords(sections["Keywords"] ?? ""),
          excerpt,
          explanation: sections["Giải thích"] ?? "",
          location: locate(lines, excerpt, skill, part),
          fallbackType: groupType,
        });
      });
    });
  });

  return { title, skill, questions };
}

export function parseSummaryPage(html: string) {
  const $ = cheerio.load(html);
  $("script, style, noscript").remove();
  const text = squash($("body").text());
  const score = text.match(/Kết quả làm bài\s*(\d+)\s*\/\s*(\d+)/);
  const band = text.match(/Điểm\s*(\d+(?:\.\d)?)/);
  const duration = text.match(/Thời gian hoàn thành\s*(\d+:\d{2}:\d{2})/);

  const typeByNumber: Record<number, string> = {};
  $("#nav-overview table tbody tr").each((_, tr) => {
    const cells = $(tr).children("td");
    const label = squash(cells.first().text()).replace(/^\[(Reading|Listening)\]\s*/i, "");
    if (!label || /^total$/i.test(label)) return;
    squash(cells.last().text())
      .split(" ")
      .map(Number)
      .filter(Boolean)
      .forEach((n) => {
        typeByNumber[n] = label;
      });
  });

  return {
    score: score ? Number(score[1]) : null,
    total: score ? Number(score[2]) : null,
    band: band ? Number(band[1]) : null,
    duration: duration ? duration[1] : null,
    typeByNumber,
  };
}

export interface Study4AttemptMeta {
  takenAt: string | null;
  kind: string | null;
}

export interface Study4AccountEntry extends Study4AttemptMeta {
  url: string;
  resultId: number;
}

function parseAttemptCell(text: string): Study4AttemptMeta {
  const cell = squash(text);
  const m = cell.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return {
    takenAt: m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null,
    kind: squash(cell.replace(/\d{1,2}\/\d{1,2}\/\d{4}/, "")) || null,
  };
}

export function parseAttemptMeta(testPageHtml: string, resultId: number): Study4AttemptMeta {
  const $ = cheerio.load(testPageHtml);
  const row = $(`a[href*="/results/${resultId}/"]`).first().closest("tr");
  return parseAttemptCell(row.children("td").first().text());
}

export function parseAccountTestsPage(html: string): { entries: Study4AccountEntry[]; lastPage: number } {
  const $ = cheerio.load(html);
  const entries: Study4AccountEntry[] = [];
  $(".user-test tbody tr").each((_, tr) => {
    const href = $(tr).find('a[href*="/results/"]').first().attr("href");
    const ref = href ? parseResultUrl(`https://study4.com${href}`) : null;
    if (!ref) return;
    entries.push({ url: ref.detailsUrl, resultId: ref.resultId, ...parseAttemptCell($(tr).children("td").first().text()) });
  });
  const pages = $('a[href*="page="]')
    .map((_, a) => Number(($(a).attr("href") ?? "").match(/page=(\d+)/)?.[1] ?? 0))
    .get();
  return { entries, lastPage: Math.max(1, ...pages) };
}

export function buildAttempt(
  ref: Study4ResultRef,
  pages: { details: string; summary: string },
  meta: Study4AttemptMeta,
): Study4ParsedAttempt {
  const details = parseDetailsPage(pages.details);
  const summary = parseSummaryPage(pages.summary);
  const questions = details.questions.map(({ fallbackType: groupType, ...q }) => ({
    ...q,
    qtype: canonicalQtype(details.skill, summary.typeByNumber[q.number] ?? groupType),
  }));
  return {
    source: "study4",
    externalId: String(ref.resultId),
    testKey: String(ref.testId),
    resultId: ref.resultId,
    testId: ref.testId,
    title: details.title,
    url: ref.detailsUrl,
    skill: details.skill,
    score: summary.score ?? questions.filter((q) => q.isCorrect).length,
    total: summary.total ?? questions.length,
    band: summary.band,
    duration: summary.duration,
    takenAt: meta.takenAt,
    kind: meta.kind,
    questions,
  };
}
