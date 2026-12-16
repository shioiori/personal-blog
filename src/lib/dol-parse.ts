import type { Study4KeywordPair, Study4ParsedAttempt, Study4ParsedQuestion, Study4Skill } from "@/src/declaration/study4";
import { canonicalQtype } from "./qtype-canonical";

interface Node {
  type?: string;
  text?: string;
  id?: string;
  blankId?: string;
  title?: string;
  questionNumbers?: number[];
  children?: Node[];
}

interface Explanation {
  detailExplanation?: string;
  startTimeInSeconds?: number;
  endTimeInSeconds?: number;
  transcripts?: { text?: string }[];
}

interface Answer {
  key?: number;
  value?: string;
  blankId?: string;
  explanation?: Explanation;
}

interface Question {
  type?: string;
  marked?: string[];
  question?: string;
  heading?: string;
  userAnswers?: (number | null | { blankId?: string; userAnswer?: string })[];
  options?: { key: number; value: string }[];
  correctOptions?: Answer[];
  correctAnswers?: Answer[];
  featureNames?: { key: number; value: string }[];
  paragraphKeys?: number[];
  [field: string]: unknown;
}

interface Group {
  questionType?: string;
  displayedQuestionType?: string;
  questions?: Question[];
}

interface UserTest {
  id: string;
  lastModifiedAt?: string;
  testType?: string;
  testTakenTimeInSeconds?: number;
  testResult?: { correct?: number; total?: number };
  testSection: {
    id: string;
    testSectionId?: string;
    name?: string;
    skill?: string;
    passageType?: string;
    sectionType?: string;
    questionGroups?: Group[];
    readingExplanationEditorDoc?: Node;
  };
}

const RESULT_URL = "https://tuhoc.dolenglish.vn/static/practice-test/test-result/";
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv"];

export function parseDolResultUrl(input: string): string | null {
  return input.trim().match(/dolenglish\.vn\/.*test-result\/([0-9a-f]{24})/i)?.[1] ?? null;
}

export const dolResultUrl = (id: string) => `${RESULT_URL}${id}`;

export const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const letter = (key: number) => String.fromCharCode(65 + key);
const isKey = (k: unknown): k is number => typeof k === "number" && k >= 0;

function parseSlate(value: unknown): Node[] {
  if (typeof value === "string") {
    try {
      return parseSlate(JSON.parse(value));
    } catch {
      return [];
    }
  }
  if (Array.isArray(value)) return value as Node[];
  if (value && typeof value === "object" && "children" in value) return [value as Node];
  return [];
}

const blankIdOf = (node: Node) =>
  node.type?.includes("blank") ? (node.id ?? node.blankId ?? node.children?.find((c) => c.blankId)?.blankId) : undefined;

function inline(node: Node, blankId?: string): string {
  if (node.type?.includes("blank")) return blankIdOf(node) === blankId ? " ____ " : " … ";
  if (node.text != null) return node.text;
  const parts = (node.children ?? []).map((c) => inline(c, blankId));
  if (node.type === "tr") return parts.map(squash).filter(Boolean).join(" | ");
  if (node.type === "readingMatchRow") return parts.map(squash).join(" ⇒ ");
  if (node.type === "matchTable") return parts.join("; ");
  return parts.join("");
}

const blocksText = (nodes: Node[]) => nodes.map((n) => squash(inline(n))).filter(Boolean).join("\n");

const plainText = (value: unknown) => (typeof value === "string" && !value.trimStart().startsWith("[") ? squash(value) : blocksText(parseSlate(value)));

function findPath(nodes: Node[], blankId: string, path: Node[] = []): Node[] | null {
  for (const node of nodes) {
    if (blankIdOf(node) === blankId) return [...path, node];
    const found = findPath(node.children ?? [], blankId, [...path, node]);
    if (found) return found;
  }
  return null;
}

function blankContext(q: Question, blankId: string): string {
  const stack: unknown[] = Object.values(q);
  while (stack.length) {
    const value = stack.pop();
    if (typeof value === "string") {
      if (!value.includes(blankId)) continue;
      const path = findPath(parseSlate(value), blankId);
      if (!path) continue;
      const scope =
        path.find((n) => n.type === "tr") ?? [...path].reverse().find((n) => ["li", "p", "paragraph"].includes(n.type ?? "")) ?? path[0];
      return squash(inline(scope, blankId));
    }
    if (value && typeof value === "object") stack.push(...Object.values(value));
  }
  return squash(q.heading ?? "");
}

function formatOption(q: Question, key: unknown): string {
  if (!isKey(key)) return "";
  if (q.type?.startsWith("MATCHING_HEADING")) return ROMAN[key] ?? String(key + 1);
  if (/^(TFN|YNN)_/.test(q.type ?? "")) return (q.options?.find((o) => o.key === key)?.value ?? "").toUpperCase();
  return letter(key);
}

export const vnDate = (iso?: string) =>
  iso ? new Date(iso.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")).toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }) : null;

export function formatDuration(seconds?: number): string | null {
  if (seconds == null) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
}

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function findAll(node: Node, type: string): Node[] {
  return node.type === type ? [node] : (node.children ?? []).flatMap((c) => findAll(c, type));
}

type Detail = Pick<Study4ParsedQuestion, "keywords" | "excerpt" | "explanation" | "location">;

function readingDetail(doc: Node | undefined, number: number): Detail {
  const empty = { keywords: [], excerpt: "", explanation: "", location: "" };
  const entry = doc?.children?.find((c) => c.questionNumbers?.includes(number));
  if (!entry) return empty;
  const steps = entry.children ?? [];
  const evidence = steps.find((s) => /^(đọc|simplify)/i.test(s.title ?? "")) ?? steps.find((s) => /locate|định vị/i.test(s.title ?? ""));
  const keywords: Study4KeywordPair[] = findAll(entry, "readingMatchRow").map((row) => {
    const [question = "", passage = ""] = (row.children ?? []).map((m) => squash(inline(m)));
    return { question, passage };
  });
  return {
    keywords,
    excerpt: evidence ? blocksText(evidence.children ?? []) : "",
    explanation: steps
      .filter((s) => s !== evidence)
      .map((s) => `${s.title ?? ""}: ${blocksText(s.children ?? [])}`)
      .join("\n\n"),
    location: "",
  };
}

function listeningDetail(exp: Explanation | undefined, part: number): Detail {
  const hasTime = exp?.startTimeInSeconds != null && exp.endTimeInSeconds != null;
  return {
    keywords: [],
    excerpt: squash((exp?.transcripts ?? []).map((t) => t.text ?? "").join(" ")),
    explanation: blocksText(parseSlate(exp?.detailExplanation)),
    location: hasTime ? `Part ${part} · ${clock(exp!.startTimeInSeconds!)}–${clock(exp!.endTimeInSeconds!)}` : "",
  };
}

export function buildDolAttempt(raw: unknown): Study4ParsedAttempt {
  const d = raw as UserTest;
  const s = d.testSection;
  const skill: Study4Skill = /listening/i.test(s.skill ?? "") ? "listening" : "reading";
  const part = Number((s.passageType ?? s.sectionType ?? "").match(/\d+/)?.[0] ?? 1);
  const full = d.testType === "FULL_TEST";
  const questions: Study4ParsedQuestion[] = [];

  for (const g of s.questionGroups ?? []) {
    const qtype = canonicalQtype(skill, g.displayedQuestionType ?? g.questionType ?? "Other");
    for (const q of g.questions ?? []) {
      const marked = q.marked ?? [];
      const blanks = q.correctAnswers;
      marked.forEach((mark, i) => {
        const number = questions.length + 1;
        let question: string;
        let userAnswer: string;
        let correctAnswer: string;
        let answer: Answer | undefined;
        if (blanks) {
          answer = blanks[i];
          const typed = q.userAnswers?.find((u) => u && typeof u === "object" && u.blankId === answer?.blankId);
          question = answer?.blankId ? blankContext(q, answer.blankId) : squash(q.heading ?? "");
          userAnswer = squash((typed as { userAnswer?: string } | undefined)?.userAnswer ?? "");
          correctAnswer = squash(answer?.value ?? "");
        } else {
          const correct = q.correctOptions ?? [];
          const single = marked.length === 1;
          answer = correct[i] ?? correct[0];
          question = squash(
            q.featureNames?.[i]?.value ??
              (q.type?.startsWith("MATCHING_PARAGRAPH") ? q.options?.[i]?.value : undefined) ??
              (q.paragraphKeys && isKey(q.paragraphKeys[i]) ? `Paragraph ${letter(q.paragraphKeys[i])}` : undefined) ??
              plainText(q.question),
          );
          const users = single ? (q.userAnswers ?? []) : [q.userAnswers?.[i]];
          userAnswer = users.map((k) => formatOption(q, k)).filter(Boolean).join(", ");
          correctAnswer = (single ? correct : [answer]).map((c) => formatOption(q, c?.key)).filter(Boolean).join(", ");
        }
        questions.push({
          number,
          part,
          qtype,
          question,
          userAnswer,
          correctAnswer,
          isCorrect: mark === "CORRECT",
          ...(skill === "listening" ? listeningDetail(answer?.explanation, part) : readingDetail(s.readingExplanationEditorDoc, number)),
        });
      });
    }
  }

  return {
    source: "dol",
    externalId: d.id,
    testKey: (s.testSectionId ?? s.id).replace(/_(P|S)\d+$/i, ""),
    resultId: null,
    testId: null,
    title: squash(s.name ?? s.testSectionId ?? d.id),
    url: dolResultUrl(d.id),
    skill,
    score: d.testResult?.correct ?? questions.filter((q) => q.isCorrect).length,
    total: d.testResult?.total ?? questions.length,
    band: null,
    duration: formatDuration(d.testTakenTimeInSeconds),
    takenAt: vnDate(d.lastModifiedAt),
    kind: full ? "Full test" : `Luyện tập ${skill === "reading" ? "Passage" : "Recording"} ${part}`,
    questions,
  };
}
