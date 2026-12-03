"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, Bookmark, Loader2, Table2, Tags } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/src/components/ui/Tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/src/components/ui/Dialog";
import type { Study4Attempt, Study4Overview, Study4Skill } from "@/src/declaration/study4";
import { Study4Workbook, type AnswerPatch } from "./Study4Workbook";
import { Study4ColumnToggle, readHiddenColumns, writeHiddenColumns } from "./Study4ColumnToggle";
import { Study4Charts } from "./Study4Charts";
import { Study4MistakeTypesDialog } from "./Study4MistakeTypesDialog";

const INITIAL_SKILL: Study4Skill = "reading";

function bookmarkletHref(token: string, lang: string) {
  const src = `${window.location.origin}/study4-bridge.js`;
  return `javascript:(()=>{const s=document.createElement("script");s.src=${JSON.stringify(src)}+"?t="+Date.now();s.dataset.token=${JSON.stringify(token)};s.dataset.lang=${JSON.stringify(lang)};document.body.appendChild(s)})()`;
}

export function Study4Tab() {
  const t = useTranslations("English.Study4");
  const locale = useLocale();
  const [data, setData] = useState<Study4Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bridgeOpen, setBridgeOpen] = useState(false);
  const [bookmarklet, setBookmarklet] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [hidden, setHidden] = useState<number[]>([]);
  const attemptCount = useRef<number | null>(null);

  const load = useCallback(async (onlyIfChanged = false) => {
    const res = await fetch("/api/english/study4");
    if (!res.ok) return;
    const next = (await res.json()) as Study4Overview;
    if (onlyIfChanged && next.attempts.length === attemptCount.current) return;
    attemptCount.current = next.attempts.length;
    setData(next);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    setHidden(readHiddenColumns());
    void load();
  }, [load]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [load]);

  async function createBookmarklet() {
    setCreating(true);
    try {
      const res = await fetch("/api/english/study4/bridge/token", { method: "POST" });
      if (!res.ok) throw new Error();
      const { token } = (await res.json()) as { token: string };
      setBookmarklet(bookmarkletHref(token, locale));
      setData((d) => (d ? { ...d, bridge: true } : d));
    } catch {
      setError(t("errors.serverError"));
    } finally {
      setCreating(false);
    }
  }

  function toggleColumn(col: number, visible: boolean) {
    const next = visible ? hidden.filter((c) => c !== col) : [...hidden, col];
    setHidden(next);
    writeHiddenColumns(next);
  }

  function patchAnswer(id: number, patch: AnswerPatch) {
    setData((d) => (d ? { ...d, wrong: d.wrong.map((w) => (w.id === id ? { ...w, ...patch } : w)) } : d));
    void fetch(`/api/english/study4/answers/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
  }

  async function deleteAttempt(attempt: Study4Attempt) {
    if (!window.confirm(t("deleteConfirm", { title: attempt.title }))) return;
    await fetch(`/api/english/study4/attempts/${attempt.id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setBridgeOpen(true)} title={t("bridge.button")}>
            <Bookmark className="h-4 w-4" />
            <span className="ml-2">{t("bridge.button")}</span>
          </Button>
          <Button type="button" variant="outline" onClick={() => setTypesOpen(true)} title={t("mistakeTypes.button")}>
            <Tags className="h-4 w-4" />
            <span className="ml-2">{t("mistakeTypes.button")}</span>
          </Button>
          <Study4ColumnToggle hidden={hidden} onToggle={toggleColumn} />
        </div>
        {data && !data.bridge && <p className="text-sm text-muted-foreground">{t("bridge.missing")}</p>}
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>

      {!data ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : (
        <Tabs defaultValue="sheet" className="space-y-4">
          <TabsList>
            <TabsTrigger value="sheet" className="flex items-center gap-2">
              <Table2 className="h-4 w-4" />
              {t("views.sheet")}
            </TabsTrigger>
            <TabsTrigger value="stats" className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4" />
              {t("views.stats")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="sheet" forceMount className="data-[state=inactive]:hidden">
            <Study4Workbook data={data} version={version} initialSkill={INITIAL_SKILL} hiddenColumns={hidden} onPatch={patchAnswer} />
          </TabsContent>
          <TabsContent value="stats">
            <Study4Charts data={data} initialSkill={INITIAL_SKILL} onDeleteAttempt={(attempt) => void deleteAttempt(attempt)} />
          </TabsContent>
        </Tabs>
      )}

      {data && (
        <Study4MistakeTypesDialog
          open={typesOpen}
          onOpenChange={setTypesOpen}
          mistakeTypes={data.mistakeTypes}
          initialSkill={INITIAL_SKILL}
          onChanged={load}
        />
      )}

      <Dialog open={bridgeOpen} onOpenChange={setBridgeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("bridge.title")}</DialogTitle>
            <DialogDescription>{t("bridge.description")}</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {(t.raw("bridge.steps") as string[]).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {bookmarklet && (
            <div className="space-y-2 rounded-md border p-3 text-center">
              <a
                ref={(el) => el?.setAttribute("href", bookmarklet)}
                onClick={(e) => e.preventDefault()}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
              >
                <Bookmark className="h-4 w-4" />
                {t("bridge.link")}
              </a>
              <p className="text-xs text-muted-foreground">{t("bridge.drag")}</p>
            </div>
          )}
          <DialogFooter className="items-center gap-2">
            {data?.bridge && <p className="text-xs text-muted-foreground">{t("bridge.recreateHint")}</p>}
            <Button onClick={() => void createBookmarklet()} disabled={creating}>
              {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t(data?.bridge ? "bridge.recreate" : "bridge.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
