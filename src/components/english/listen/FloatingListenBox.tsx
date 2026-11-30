"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Headphones, Pause, Play, SkipBack, SkipForward, Square, X } from "lucide-react";
import { useListenPlayer } from "@/src/context/listenPlayer";

export function FloatingListenBox() {
  const t = useTranslations("English");
  const router = useRouter();
  const { reader, viewing, sessionOpen, close, requestOpen } = useListenPlayer();
  const word = reader.current;
  const [expanded, setExpanded] = useState(true);

  if (!sessionOpen || viewing || !word) return null;

  if (!expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        className="fixed bottom-6 left-6 z-50 w-12 h-12 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center hover:scale-110 transition-transform"
        title={word.word}
      >
        {reader.playing ? <Pause className="h-5 w-5" /> : <Headphones className="h-5 w-5" />}
      </button>
    );
  }

  const meaning = word.senses.find((s) => s.meaningVi)?.meaningVi;

  function openTab() {
    requestOpen();
    router.push("/english#listen");
  }

  return (
    <div className="fixed bottom-4 left-4 sm:bottom-6 sm:left-6 z-50 w-[calc(100vw-6rem)] max-w-72 rounded-2xl bg-background/95 backdrop-blur border border-border shadow-xl p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium tracking-wide uppercase">
          <Headphones className="h-3.5 w-3.5" />
          {t("Tabs.listen")}
          <span className="tabular-nums normal-case">
            · {reader.index + 1}/{reader.order.length}
          </span>
        </span>
        <button onClick={() => setExpanded(false)} className="text-muted-foreground hover:text-foreground transition-colors" title={t("Listen.minimize")}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <button type="button" onClick={openTab} className="block w-full text-left mb-3" title={t("Listen.openTab")}>
        <p className="font-semibold text-sm truncate hover:text-primary">{word.word}</p>
        {meaning && <p className="text-xs text-muted-foreground truncate">{meaning}</p>}
      </button>

      <div className="flex items-center justify-center gap-3">
        <button onClick={reader.prev} className="p-1.5 rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground" title={t("Listen.prevWord")}>
          <SkipBack className="h-4 w-4" />
        </button>
        <button
          onClick={reader.playing ? reader.pause : reader.play}
          className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition-opacity"
          title={reader.playing ? t("Listen.pause") : t("Listen.play")}
        >
          {reader.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
        </button>
        <button onClick={reader.next} className="p-1.5 rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground" title={t("Listen.nextWord")}>
          <SkipForward className="h-4 w-4" />
        </button>
        <button onClick={close} className="p-1.5 rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground" title={t("Listen.stopAndClose")}>
          <Square className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
