import type { Study4ParsedAttempt, Study4ParsedQuestion, Study4Skill } from "@/src/declaration/study4";
import { canonicalQtype } from "./qtype-canonical";
import { formatDuration, squash, vnDate } from "./dol-parse";

interface Question {
  id: number;
  order: number;
  text?: string;
  title?: string;
  question_type?: string;
  locate_info?: {
    paragraph?: string;
    source_excerpt?: string;
    audio_time_range?: { start?: string; end?: string } | null;
  } | null;
}

interface QuestionSet {
  question_type?: string;
  description?: string;
  options?: unknown;
  questions?: Question[];
}

interface Part {
  sort?: number;
  question_sets?: QuestionSet[];
}

interface Item {
  questionId: number;
  userAnswer?: string | null;
  correctAnswer?: string | string[] | null;
  isCorrect?: boolean;
  explanation?: string | null;
}

interface Section {
  band?: number | null;
  rawCorrect?: number;
  totalQuestions?: number;
  content?: { title?: string; parts?: Part[] };
  items?: Item[];
}

export interface IelmateReview {
  attemptId: string;
  mockTestId?: number;
  skillType?: string;
  overallBand?: number | null;
  totalTimeTaken?: number;
  createdAt?: string;
  reading?: Section | null;
  listening?: Section | null;
}

interface IelmatePracticeReview {
  attemptId: string;
  testType: string;
  testId?: number;
  testTitle?: string;
  band?: number | null;
  totalQuestions?: number;
  correctQuestions?: number;
  timeTaken?: number;
  createdAt?: string;
  content?: Section["content"];
  items?: Item[];
  retake?: { mockTestId?: number } | null;
}

export type IelmateAnyReview = IelmateReview | IelmatePracticeReview;

export const ielmateReviewUrl = (attemptId: string, kind: "mock-test" | "practice" = "mock-test") =>
  `https://www.ielmate.com/vi/review/${kind}/${attemptId}`;

const isPractice = (r: IelmateAnyReview): r is IelmatePracticeReview => typeof (r as IelmatePracticeReview).testType === "string";

function fromPractice(r: IelmatePracticeReview): IelmateReview {
  const skillType = r.testType.toLowerCase() === "listening" ? "listening" : "reading";
  return {
    attemptId: r.attemptId,
    mockTestId: r.retake?.mockTestId ?? r.testId,
    skillType,
    overallBand: r.band ?? null,
    totalTimeTaken: r.timeTaken,
    createdAt: r.createdAt,
    [skillType]: {
      band: r.band ?? null,
      rawCorrect: r.correctQuestions,
      totalQuestions: r.totalQuestions,
      content: { ...r.content, title: r.testTitle || r.content?.title },
      items: r.items,
    },
  };
}

const plain = (html?: string | null) =>
  squash(
    (html ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&"),
  );

const head = (s: string) => squash(s.split("|")[0]);

const letters = (v?: string | string[] | null) =>
  (Array.isArray(v) ? v : (v ?? "").split(",")).map(head).filter(Boolean);

const answerText = (v?: string | string[] | null) =>
  (Array.isArray(v) ? v : [v ?? ""]).map(head).filter(Boolean).join(" / ");

const QTYPE: Record<string, string> = {
  MATCHING_INFO: "Matching Information",
  MATCHING_FEATURES: "Matching Features",
  MULTIPLE_CHOICE_MANY: "Multiple Choice",
  MULTIPLE_CHOICE: "Multiple Choice",
  MULTIPLE_CHOICE_ONE: "Multiple Choice",
  MATCHING_HEADING: "Matching Headings",
  SINGLE_SELECTION: "Multiple Choice",
};

function qtypeOf(skill: Study4Skill, set: QuestionSet, q: Question) {
  const type = q.question_type ?? set.question_type ?? "";
  const fill = plain(set.description).match(/complete the (flow-?chart|notes?|summary|table|sentences?|form)/i)?.[1];
  const name =
    type === "TRUE_FALSE" || (type === "SINGLE_SELECTION" && /"(TRUE|YES)"/.test(JSON.stringify(set.options ?? "")))
      ? JSON.stringify(set.options ?? "").includes("YES")
        ? "Yes No Not Given"
        : "True False Not Given"
      : fill
        ? `${fill.replace(/s$/i, "")} completion`
        : (QTYPE[type] ?? type.replace(/_/g, " "));
  return canonicalQtype(skill, name);
}

export function buildIelmateAttempt(review: IelmateAnyReview): Study4ParsedAttempt {
  const practice = isPractice(review);
  const r = practice ? fromPractice(review) : review;
  const skill: Study4Skill = r.skillType === "listening" ? "listening" : "reading";
  const section = r[skill] ?? {};
  const items = new Map((section.items ?? []).map((i) => [i.questionId, i]));
  const questions: Study4ParsedQuestion[] = [];

  for (const part of section.content?.parts ?? []) {
    for (const set of part.question_sets ?? []) {
      const qs = set.questions ?? [];
      const owned = qs.filter((q) => items.has(q.id));
      const shared = qs.length > 1 && owned.length === 1 ? items.get(owned[0].id) : undefined;
      const users = letters(shared?.userAnswer);
      const correct = letters(shared?.correctAnswer);
      const missed = correct.filter((c) => !users.includes(c));
      qs.forEach((q, i) => {
        const item = shared ?? items.get(q.id);
        const range = q.locate_info?.audio_time_range;
        const user = shared ? (users[i] ?? "") : squash(item?.userAnswer ?? "");
        const isCorrect = shared ? correct.includes(user) : !!item?.isCorrect;
        questions.push({
          number: q.order,
          part: part.sort ?? 1,
          qtype: qtypeOf(skill, set, q),
          question: plain(q.text || q.title),
          userAnswer: user,
          correctAnswer: shared ? (isCorrect ? user : (missed.shift() ?? "")) : answerText(item?.correctAnswer),
          isCorrect,
          keywords: [],
          excerpt: squash(q.locate_info?.source_excerpt ?? ""),
          explanation: plain(item?.explanation),
          location: squash(q.locate_info?.paragraph || (range ? `${range.start ?? ""}–${range.end ?? ""}` : "")),
        });
      });
    }
  }

  return {
    source: "ielmate",
    externalId: r.attemptId,
    testKey: `ielmate-${r.mockTestId ?? r.attemptId}`,
    resultId: null,
    testId: r.mockTestId ?? null,
    title: squash(section.content?.title ?? r.attemptId),
    url: ielmateReviewUrl(r.attemptId, practice ? "practice" : "mock-test"),
    skill,
    score: section.rawCorrect ?? questions.filter((q) => q.isCorrect).length,
    total: section.totalQuestions ?? questions.length,
    band: section.band ?? r.overallBand ?? null,
    duration: formatDuration(r.totalTimeTaken),
    takenAt: vnDate(r.createdAt),
    kind: null,
    questions,
  };
}
