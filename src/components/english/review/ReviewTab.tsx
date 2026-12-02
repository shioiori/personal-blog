"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/src/components/ui/Button";
import { FlashcardTab } from "./FlashcardTab";
import { QuizTab } from "../quiz/QuizTab";
import { DueForecastChart } from "./DueForecastChart";

const MODES = ["flashcard", "quiz", "forecast"] as const;
type Mode = (typeof MODES)[number];
const STORAGE_KEY = "english-review-mode";

export function ReviewTab() {
  const t = useTranslations("English");
  const [mode, setMode] = useState<Mode>("flashcard");

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (MODES.includes(stored as Mode)) setMode(stored as Mode);
    } catch {}
  }, []);

  function changeMode(m: Mode) {
    setMode(m);
    try {
      localStorage.setItem(STORAGE_KEY, m);
    } catch {}
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-center">
        <div className="grid grid-cols-3 gap-1 rounded-md border border-border p-0.5 w-80">
          {MODES.map((m) => (
            <Button key={m} size="sm" variant={mode === m ? "default" : "ghost"} className="h-8" onClick={() => changeMode(m)}>
              {t(`Review.mode_${m}`)}
            </Button>
          ))}
        </div>
      </div>
      {mode === "flashcard" ? <FlashcardTab /> : mode === "quiz" ? <QuizTab /> : (
        <div className="max-w-2xl mx-auto px-4 sm:px-0">
          <p className="text-sm font-medium mb-2">{t("Settings.forecast")}</p>
          <DueForecastChart />
        </div>
      )}
    </div>
  );
}
