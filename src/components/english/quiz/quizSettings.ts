"use client";

import { useCallback, useEffect, useState } from "react";
import { EMPTY_SCOPE, validScopeMode, type WordScope } from "../shared/scope";

export const QUESTION_TYPES = ["blank", "meaningEn", "meaningVi"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_COUNTS = [10, 20, 50, 0];

export interface QuizSettings extends WordScope {
  types: Record<QuestionType, boolean>;
  count: number;
}

const DEFAULT_QUIZ_SETTINGS: QuizSettings = {
  ...EMPTY_SCOPE,
  types: { blank: true, meaningEn: true, meaningVi: true },
  count: 20,
};

const STORAGE_KEY = "english-quiz-settings";

function load(): QuizSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_QUIZ_SETTINGS;
    const stored = JSON.parse(raw) as Partial<QuizSettings>;
    return {
      ...DEFAULT_QUIZ_SETTINGS,
      ...stored,
      scopeMode: validScopeMode(stored.scopeMode) ?? DEFAULT_QUIZ_SETTINGS.scopeMode,
      types: { ...DEFAULT_QUIZ_SETTINGS.types, ...stored.types },
      count: QUESTION_COUNTS.includes(stored.count as number) ? (stored.count as number) : DEFAULT_QUIZ_SETTINGS.count,
    };
  } catch {
    return DEFAULT_QUIZ_SETTINGS;
  }
}

export function useQuizSettings() {
  const [settings, setSettings] = useState<QuizSettings>(DEFAULT_QUIZ_SETTINGS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSettings(load());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings, hydrated]);

  const update = useCallback((patch: Partial<QuizSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return { settings, update };
}
