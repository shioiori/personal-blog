import type { EnglishSense, EnglishWord } from "@/src/declaration/english";
import { QUESTION_TYPES, type QuestionType } from "./quizSettings";

export const BLANK = "____";

export interface QuizQuestion {
  word: EnglishWord;
  sense: EnglishSense;
  type: QuestionType;
  prompt: string;
  options: EnglishWord[];
  answerIndex: number;
}

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pickRandom = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

const norm =(s: string) => s.trim().toLowerCase();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function spellings(w: EnglishWord): string[] {
  return [w.word, w.altSpelling ?? ""].map(norm).filter(Boolean);
}

function formsRegex(w: EnglishWord): RegExp {
  const alts = spellings(w).flatMap((b) => {
    const e = escapeRe(b);
    const stem = escapeRe(b.slice(0, -1));
    const last = escapeRe(b.slice(-1));
    return [
      `${e}(?:s|es|ed|d|ing)?`,
      ...(b.endsWith("y") ? [`${stem}(?:ies|ied)`] : []),
      ...(b.endsWith("e") ? [`${stem}ing`] : []),
      `${e}${last}(?:ed|ing)`,
    ];
  });
  alts.sort((a, b) => b.length - a.length);
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

function blankOut(w: EnglishWord, example: string): string | null {
  const re = formsRegex(w);
  const out = example.replace(re, BLANK);
  return out === example ? null : out;
}

function promptFor(w: EnglishWord, s: EnglishSense, type: QuestionType): string | null {
  if (type === "blank") return s.example ? blankOut(w, s.example) : null;
  const text = type === "meaningEn" ? s.cambridgeMeaning : s.meaningVi;
  return text?.trim() || null;
}

function candidates(w: EnglishWord, types: QuestionType[]) {
  return w.senses.flatMap((sense) =>
    types.flatMap((type) => {
      const prompt = promptFor(w, sense, type);
      return prompt ? [{ sense, type, prompt }] : [];
    })
  );
}

export function enabledTypes(types: Record<QuestionType, boolean>): QuestionType[] {
  return QUESTION_TYPES.filter((t) => types[t]);
}

export function isQuizzable(w: EnglishWord, types: QuestionType[]): boolean {
  return candidates(w, types).length > 0;
}

function sharesMeaning(w: EnglishWord, type: QuestionType, prompt: string): boolean {
  if (type === "blank") return false;
  const key = type === "meaningEn" ? "cambridgeMeaning" : "meaningVi";
  return w.senses.some((s) => s[key] && norm(s[key]!) === norm(prompt));
}

function pickDistractors(target: EnglishWord, sense: EnglishSense, type: QuestionType, prompt: string, pool: EnglishWord[]): EnglishWord[] {
  const taken = new Set(spellings(target));
  const pos = norm(sense.partOfSpeech ?? "");
  const usable = shuffle(pool.filter((w) => w.id !== target.id && !sharesMeaning(w, type, prompt)));
  const samePos = pos ? usable.filter((w) => w.senses.some((s) => norm(s.partOfSpeech ?? "") === pos)) : [];
  const picked: EnglishWord[] = [];
  for (const w of [...samePos, ...usable]) {
    if (picked.length === 3) break;
    const keys = spellings(w);
    if (keys.some((k) => taken.has(k))) continue;
    keys.forEach((k) => taken.add(k));
    picked.push(w);
  }
  return picked;
}

export function buildQuiz(scope: EnglishWord[], pool: EnglishWord[], types: QuestionType[], count: number): QuizQuestion[] {
  const chosen = shuffle(scope.filter((w) => isQuizzable(w, types)));
  const limited = count > 0 ? chosen.slice(0, count) : chosen;
  return limited.flatMap((word) => {
    const options = candidates(word, types);
    const type = pickRandom([...new Set(options.map((o) => o.type))]);
    const { sense, prompt } = pickRandom(options.filter((o) => o.type === type));
    const distractors = pickDistractors(word, sense, type, prompt, pool);
    if (distractors.length < 3) return [];
    const all = shuffle([word, ...distractors]);
    return [{ word, sense, type, prompt, options: all, answerIndex: all.indexOf(word) }];
  });
}
