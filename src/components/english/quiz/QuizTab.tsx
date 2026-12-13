"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Checkbox } from "@/src/components/ui/Checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/src/components/ui/Select";
import { useEnglishStudy } from "@/src/context/english";
import { cn } from "@/src/utils/ui";
import { pickScope, ScopePicker } from "../shared/scope";
import { FlashcardProgress } from "../shared/FlashcardCard";
import { QUESTION_COUNTS, QUESTION_TYPES, useQuizSettings } from "./quizSettings";
import { BLANK, buildQuiz, enabledTypes, isQuizzable, type QuizQuestion } from "./buildQuiz";
import type { EnglishSense, EnglishWord } from "@/src/declaration/english";

const LETTERS = ["A", "B", "C", "D"];
const DONT_KNOW = -1;

function senseFor(w: EnglishWord, pos?: string): EnglishSense | undefined {
  const p = pos?.toLowerCase();
  return w.senses.find((s) => p && s.partOfSpeech?.toLowerCase() === p) ?? w.senses[0];
}

interface Session {
  questions: QuizQuestion[];
  answers: number[];
  graded: boolean;
}

function sendGrade(wordId: number, correct: boolean) {
  fetch("/api/english/quiz/grade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ wordId, correct }),
    keepalive: true,
  }).catch(() => {});
}

export function QuizTab() {
  const t = useTranslations("English");
  const { words, groups, loaded } = useEnglishStudy();
  const { settings, update } = useQuizSettings();
  const [session, setSession] = useState<Session | null>(null);

  const types = useMemo(() => enabledTypes(settings.types), [settings.types]);
  const scoped = useMemo(() => pickScope(words, settings, groups), [words, settings, groups]);
  const usableCount = useMemo(() => scoped.filter((w) => isQuizzable(w, types)).length, [scoped, types]);

  function start(scope = scoped, graded = true, count = settings.count) {
    setSession({ questions: buildQuiz(scope, words, types, count), answers: [], graded });
  }

  if (!loaded) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-muted-foreground">
        <div className="w-6 h-6 border-2 border-border border-t-foreground rounded-full animate-spin" />
        <p className="text-sm">{t("Common.loadingData")}</p>
      </div>
    );
  }

  if (session) {
    const { questions, answers } = session;
    if (answers.length >= questions.length) {
      const wrong = questions.filter((q, i) => answers[i] !== q.answerIndex);
      return (
        <ResultScreen
          questions={questions}
          answers={answers}
          graded={session.graded}
          onRetry={wrong.length > 0 ? () => start(wrong.map((q) => ({ ...q.word, senses: [q.sense] })), false, 0) : undefined}
          onNew={() => setSession(null)}
        />
      );
    }
    return (
      <QuestionView
        key={answers.length}
        question={questions[answers.length]}
        index={answers.length}
        total={questions.length}
        isLast={answers.length === questions.length - 1}
        practice={!session.graded}
        onAnswer={(picked) => {
          if (session.graded) sendGrade(questions[answers.length].word.id, picked === questions[answers.length].answerIndex);
        }}
        onNext={(picked) => setSession({ ...session, answers: [...answers, picked] })}
        onQuit={() => setSession(null)}
      />
    );
  }

  const problem =
    types.length === 0 ? t("Quiz.noType") : words.length < 4 ? t("Quiz.needMoreWords") : usableCount === 0 ? t("Quiz.noUsable") : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
      <div className="lg:col-span-3 lg:order-last lg:sticky lg:top-20 rounded-2xl border border-border p-6 space-y-4 text-center">
        <p className="text-sm text-muted-foreground">{t("Quiz.wordCount", { count: scoped.length })}</p>
        <p className="text-sm">{t("Quiz.usableCount", { count: usableCount })}</p>
        {problem && <p className="text-xs text-destructive">{problem}</p>}
        <Button size="lg" onClick={() => start()} disabled={!!problem}>
          {t("Quiz.start")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("Quiz.srsHint")}</p>
      </div>

      <div className="lg:col-span-2 space-y-4">
        <Section title={t("Quiz.scope")}>
          <ScopePicker scope={settings} update={update} words={words} groups={groups} extraHint={t("Quiz.extraWordsHint")} />
        </Section>
        <Section title={t("Quiz.types")}>
          {QUESTION_TYPES.map((type) => (
            <label key={type} className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={settings.types[type]}
                onCheckedChange={(v) => update({ types: { ...settings.types, [type]: v === true } })}
              />
              {t(`Quiz.type_${type}`)}
            </label>
          ))}
        </Section>
        <Section title={t("Quiz.count")}>
          <Select value={String(settings.count)} onValueChange={(v) => update({ count: Number(v) })}>
            <SelectTrigger className="h-8 w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {QUESTION_COUNTS.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n === 0 ? t("Quiz.countAll") : n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Section>
      </div>
    </div>
  );
}

function QuestionView({
  question,
  index,
  total,
  isLast,
  practice,
  onAnswer,
  onNext,
  onQuit,
}: {
  question: QuizQuestion;
  index: number;
  total: number;
  isLast: boolean;
  practice: boolean;
  onAnswer: (picked: number) => void;
  onNext: (picked: number) => void;
  onQuit: () => void;
}) {
  const t = useTranslations("English");
  const [picked, setPicked] = useState<number | null>(null);
  const answered = picked !== null;

  function choose(i: number) {
    if (answered) return;
    setPicked(i);
    onAnswer(i);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      const k = e.key.toLowerCase();
      if (!answered) {
        const i = /^[1-4]$/.test(k) ? Number(k) - 1 : "abcd".indexOf(k);
        if (i >= 0 && k.length === 1) choose(i);
        else if (k === "0" || k === "?") choose(DONT_KNOW);
        else return;
      } else if (k === "enter" || k === " ") onNext(picked);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const { word, sense, type, prompt, options, answerIndex } = question;
  const parts = type === "blank" ? prompt.split(BLANK) : [prompt];

  return (
    <div className="flex flex-col gap-5 max-w-2xl mx-auto py-4">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <FlashcardProgress index={index} total={total} />
        </div>
        <Button variant="ghost" size="sm" onClick={onQuit}>
          {t("Quiz.quit")}
        </Button>
      </div>

      <div className="rounded-2xl border border-border p-5 sm:p-6 shadow-sm space-y-3">
        <p className="text-xs font-medium uppercase text-muted-foreground">
          {t(`Quiz.prompt_${type}`)}
          {practice && <span className="ml-2 normal-case text-amber-600">· {t("Quiz.practice")}</span>}
        </p>
        <p className={cn("text-lg", type === "meaningEn" && "italic")}>
          {parts.map((p, i) => (
            <span key={i}>
              {p}
              {i < parts.length - 1 && (
                <span className={cn("inline-block min-w-16 border-b-2 mx-1 text-center font-semibold", answered ? "border-green-600 text-green-600" : "border-foreground")}>
                  {answered ? word.word : " "}
                </span>
              )}
            </span>
          ))}
        </p>
        {sense.partOfSpeech && <p className="text-[10px] font-medium uppercase text-muted-foreground">{sense.partOfSpeech}</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {options.map((o, i) => {
          const s = !answered ? undefined : i === answerIndex ? sense : senseFor(o, sense.partOfSpeech);
          return (
          <button
            key={o.id}
            type="button"
            onClick={() => choose(i)}
            disabled={answered}
            className={cn(
              "flex gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
              answered ? "items-start" : "items-center",
              !answered && "border-border hover:bg-muted/50",
              answered && i === answerIndex && "border-green-600 bg-green-600/10",
              answered && i === picked && i !== answerIndex && "border-red-500 bg-red-500/10",
              answered && i !== answerIndex && i !== picked && "border-border opacity-60"
            )}
          >
            <span className="w-6 h-6 shrink-0 rounded-full border border-border flex items-center justify-center text-xs font-medium">
              {LETTERS[i]}
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block">
                <span className="font-medium">{o.word}</span>
                {s?.phonetic && <span className="ml-2 text-xs text-muted-foreground">/{s.phonetic}/</span>}
              </span>
              {s?.partOfSpeech && <span className="block text-[10px] uppercase text-muted-foreground">{s.partOfSpeech}</span>}
              {s?.cambridgeMeaning && <span className="block text-xs italic text-muted-foreground">{s.cambridgeMeaning}</span>}
              {s?.meaningVi && <span className="block text-sm font-medium">{s.meaningVi}</span>}
              {s?.example && <span className="block text-xs text-muted-foreground">&quot;{s.example}&quot;</span>}
            </span>
            {answered && i === answerIndex && <Check className="w-4 h-4 ml-auto shrink-0 text-green-600" />}
            {answered && i === picked && i !== answerIndex && <X className="w-4 h-4 ml-auto shrink-0 text-red-500" />}
          </button>
          );
        })}
      </div>

      {!answered ? (
        <Button variant="outline" onClick={() => choose(DONT_KNOW)}>
          {t("Quiz.dontKnow")}
        </Button>
      ) : (
        <Button onClick={() => onNext(picked)}>{isLast ? t("Quiz.finish") : t("Quiz.next")}</Button>
      )}
      <p className="text-center text-xs text-muted-foreground">{t("Quiz.keyHint")}</p>
    </div>
  );
}

function ResultScreen({
  questions,
  answers,
  graded,
  onRetry,
  onNew,
}: {
  questions: QuizQuestion[];
  answers: number[];
  graded: boolean;
  onRetry?: () => void;
  onNew: () => void;
}) {
  const t = useTranslations("English");
  const wrong = questions.flatMap((q, i) => (answers[i] === q.answerIndex ? [] : [{ q, picked: answers[i] }]));
  return (
    <div className="flex flex-col items-center gap-6 max-w-2xl mx-auto py-12 px-4">
      <p className="text-2xl font-semibold">{t("Quiz.score", { correct: questions.length - wrong.length, total: questions.length })}</p>
      {!graded && <p className="text-xs text-muted-foreground">{t("Quiz.practiceHint")}</p>}
      {wrong.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("Quiz.allCorrect")}</p>
      ) : (
        <div className="w-full space-y-2">
          <p className="text-sm font-medium">{t("Quiz.wrongList")}</p>
          <div className="rounded-md border border-border divide-y divide-border">
            {wrong.map(({ q, picked }) => (
              <div key={q.word.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="font-semibold">{q.word.word}</span>
                <span className="text-muted-foreground truncate flex-1 min-w-0">{q.sense.meaningVi || q.sense.cambridgeMeaning}</span>
                <span className="text-xs text-red-500">
                  {picked === DONT_KNOW ? t("Quiz.dontKnow") : q.options[picked].word}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-2">
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            {t("Quiz.retryWrong")}
          </Button>
        )}
        <Button onClick={onNew}>{t("Quiz.newQuiz")}</Button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border p-4 space-y-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}
