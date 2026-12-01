"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import type { EnglishWord } from "@/src/declaration/english";
import { useListenSettings, type ListenSettings } from "@/src/components/english/listen/listenSettings";
import { useAutoReader } from "@/src/components/english/listen/useAutoReader";
import { leadIns, type LeadLang } from "@/src/components/english/listen/leadPhrases";
import { BROWSER_VOICE_PREFIX, usePiperStore } from "@/src/components/english/listen/ViVoiceSection";
import { isPiperVoice, type PiperVoiceId } from "@/src/components/english/listen/piperVoice";

interface ListenPlayerValue {
  settings: ListenSettings;
  update: (patch: Partial<ListenSettings>) => void;
  leadLang: LeadLang;
  piper: ReturnType<typeof usePiperStore>;
  viPiper: PiperVoiceId | null;
  reader: ReturnType<typeof useAutoReader>;
  setQueueWords: (words: EnglishWord[]) => void;
  viewing: boolean;
  setViewing: (v: boolean) => void;
  sessionOpen: boolean;
  close: () => void;
  openSignal: number;
  requestOpen: () => void;
}

const ListenPlayerContext = createContext<ListenPlayerValue | null>(null);

export function ListenPlayerProvider({ children }: { children: React.ReactNode }) {
  const { settings, update } = useListenSettings();
  const [queueWords, setQueueWords] = useState<EnglishWord[]>([]);
  const [viewing, setViewing] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [openSignal, setOpenSignal] = useState(0);

  const locale = useLocale();
  const leadLang: LeadLang = settings.leadLang === "site" ? (locale.startsWith("vi") ? "vi" : "en") : settings.leadLang;
  const leads = useMemo(() => leadIns(leadLang), [leadLang]);
  const piper = usePiperStore();
  const viPiper = isPiperVoice(settings.viVoice) && piper.stored.includes(settings.viVoice) ? settings.viVoice : null;
  const viBrowserVoice = settings.viVoice.startsWith(BROWSER_VOICE_PREFIX) ? settings.viVoice.slice(BROWSER_VOICE_PREFIX.length) : null;
  const reader = useAutoReader(queueWords, settings, leads, viPiper, viBrowserVoice);

  useEffect(() => {
    if (reader.playing) setSessionOpen(true);
  }, [reader.playing]);

  const { pause } = reader;
  const close = useCallback(() => {
    pause();
    setSessionOpen(false);
  }, [pause]);

  const requestOpen = useCallback(() => setOpenSignal((n) => n + 1), []);

  return (
    <ListenPlayerContext.Provider
      value={{
        settings,
        update,
        leadLang,
        piper,
        viPiper,
        reader,
        setQueueWords,
        viewing,
        setViewing,
        sessionOpen,
        close,
        openSignal,
        requestOpen,
      }}
    >
      {children}
    </ListenPlayerContext.Provider>
  );
}

export function useListenPlayer() {
  const ctx = useContext(ListenPlayerContext);
  if (!ctx) throw new Error("useListenPlayer must be used within ListenPlayerProvider");
  return ctx;
}
