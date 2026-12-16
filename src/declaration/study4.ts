export type Study4Skill = "reading" | "listening";

export const isStudy4Skill = (v: unknown): v is Study4Skill => v === "reading" || v === "listening";

export const STUDY4_SOURCES = ["study4", "dol", "ielmate"] as const;

export type Study4Source = (typeof STUDY4_SOURCES)[number];

export const isStudy4Source = (v: unknown): v is Study4Source => STUDY4_SOURCES.includes(v as Study4Source);

export type Study4AttemptSource = Study4Source | "manual";

export const MANUAL_TEST_TOTAL = 40;

export const isManualWrongCount = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MANUAL_TEST_TOTAL;

export function isHttpUrl(v: unknown): v is string {
  if (typeof v !== "string") return false;
  try {
    return ["http:", "https:"].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}

export const STUDY4_DEFAULT_MISTAKE_TYPES = {
  reading: [
    "spelling",
    "plural",
    "wordLimit",
    "blank",
    "ngConfusion",
    "keyword",
    "wordMatch",
    "partialMatch",
    "qualifier",
    "comparison",
    "tense",
    "causeEffect",
    "negation",
    "opinion",
    "misunderstood",
    "time",
    "other",
  ],
  listening: [
    "spelling",
    "plural",
    "wordLimit",
    "blank",
    "mishearDetail",
    "paraphrase",
    "heardNotAnswer",
    "selfCorrection",
    "rejectedOption",
    "wrongSpeaker",
    "lostAudio",
    "misunderstood",
    "time",
    "other",
  ],
} as const;

export type Study4MistakeType = string;

export interface Study4MistakeTypeDef {
  skill: Study4Skill;
  id: string;
  name: string;
  sortOrder: number;
  usage: number;
}

export interface Study4KeywordPair {
  question: string;
  passage: string;
}

export interface Study4ParsedQuestion {
  number: number;
  part: number;
  qtype: string;
  question: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  keywords: Study4KeywordPair[];
  excerpt: string;
  explanation: string;
  location: string;
}

export interface Study4ParsedAttempt {
  source: Study4Source;
  externalId: string;
  testKey: string;
  resultId: number | null;
  testId: number | null;
  title: string;
  url: string;
  skill: Study4Skill;
  score: number;
  total: number;
  band: number | null;
  duration: string | null;
  takenAt: string | null;
  kind: string | null;
  questions: Study4ParsedQuestion[];
}

export interface Study4Attempt {
  id: number;
  source: Study4AttemptSource;
  manual: boolean;
  sourceLabel: string;
  externalId: string;
  testKey: string;
  title: string;
  url: string;
  skill: Study4Skill;
  score: number;
  total: number;
  band: number | null;
  duration: string | null;
  takenAt: string | null;
  kind: string | null;
  importedAt: string;
}

export interface Study4WrongAnswer extends Study4ParsedQuestion {
  id: number;
  attemptId: number;
  position: number | null;
  mistakeType: Study4MistakeType | null;
  note: string;
}

export const STUDY4_MANUAL_ANSWER_FIELDS = [
  "number",
  "part",
  "qtype",
  "question",
  "userAnswer",
  "correctAnswer",
  "location",
  "keywords",
  "excerpt",
  "explanation",
] as const;

export type Study4AnswerPatch = Partial<
  Pick<Study4WrongAnswer, "mistakeType" | "note" | (typeof STUDY4_MANUAL_ANSWER_FIELDS)[number]>
>;

export type Study4PatchHandler = (
  kind: "answers" | "attempts",
  id: number,
  body: Study4AnswerPatch | Pick<Study4Attempt, "sourceLabel">,
) => void;

export interface Study4TypeStat {
  attemptId: number;
  qtype: string;
  total: number;
  wrong: number;
}

export interface Study4PartScore {
  attemptId: number;
  part: number;
  correct: number;
  total: number;
}

export interface Study4Overview {
  attempts: Study4Attempt[];
  wrong: Study4WrongAnswer[];
  typeStats: Study4TypeStat[];
  partScores: Study4PartScore[];
  mistakeTypes: Study4MistakeTypeDef[];
  bridge: boolean;
}
