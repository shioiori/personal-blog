"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, Bookmark, Loader2, Save, Table2, Tags } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Input } from "@/src/components/ui/Input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/src/components/ui/Tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/src/components/ui/Dialog";
import { detectStudy4Source, type Study4Attempt, type Study4MistakeType, type Study4Overview, type Study4Skill } from "@/src/declaration/study4";
import { Study4Workbook, type AnswerPatch } from "./Study4Workbook";
import { Study4ColumnToggle, readHiddenColumns, writeHiddenColumns } from "./Study4ColumnToggle";
import { Study4Charts } from "./Study4Charts";
import { Study4ViewFilters } from "./Study4ViewFilters";
import { Study4MistakeTypesDialog } from "./Study4MistakeTypesDialog";
import { applyViewFilter, type Study4ViewFilter } from "./study4-sheets";

function bookmarkletHref(token: string, lang: string) {
  const src = `${window.location.origin}/study4-bridge.js`;
  return `javascript:(()=>{const s=document.createElement("script");s.src=${JSON.stringify(src)}+"?t="+Date.now();s.dataset.token=${JSON.stringify(token)};s.dataset.lang=${JSON.stringify(lang)};document.body.appendChild(s)})()`;
}

export function Study4Tab() {
  const t = useTranslations("English.Study4");
  const locale = useLocale();
  const [data, setData] = useState<Study4Overview | null>(null);
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState<{ ok?: boolean; text: string } | null>(null);
  const [bridgeOpen, setBridgeOpen] = useState(false);
  const [bookmarklet, setBookmarklet] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [skill, setSkill] = useState<Study4Skill>("reading");
  const [version, setVersion] = useState(0);
  const [hidden, setHidden] = useState<number[]>([]);
  const [filter, setFilter] = useState<Study4ViewFilter>({ source: "all", kind: "all" });
  const [pendingCount, setPendingCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const pending = useRef(new Map<number, Study4MistakeType | null>());
  const attemptCount = useRef<number | null>(null);
  const view = useMemo(() => data && applyViewFilter(data, filter), [data, filter]);

  const load = useCallback(async (onlyIfChanged = false) => {
    const res = await fetch("/api/english/study4");
    if (!res.ok) return;
    const next = (await res.json()) as Study4Overview;
    if (onlyIfChanged && next.attempts.length === attemptCount.current) return;
    attemptCount.current = next.attempts.length;
    const unsaved = pending.current;
    setData({ ...next, wrong: next.wrong.map((w) => (unsaved.has(w.id) ? { ...w, mistakeType: unsaved.get(w.id)! } : w)) });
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

  useEffect(() => {
    if (!pendingCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pendingCount]);

  function importUrl() {
    const source = detectStudy4Source(url);
    if (source === "study4") {
      setMessage({ text: t("errors.useBookmarklet") });
      setBridgeOpen(true);
      return;
    }
    setMessage({ ok: false, text: t(source === "dol" ? "errors.dolUnsupported" : "errors.invalidUrl") });
  }

  async function createBookmarklet() {
    setCreating(true);
    try {
      const res = await fetch("/api/english/study4/bridge/token", { method: "POST" });
      if (!res.ok) throw new Error();
      const { token } = (await res.json()) as { token: string };
      setBookmarklet(bookmarkletHref(token, locale));
      setData((d) => (d ? { ...d, bridge: true } : d));
    } catch {
      setMessage({ ok: false, text: t("errors.serverError") });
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
    if ("note" in patch) {
      void fetch(`/api/english/study4/answers/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      return;
    }
    pending.current.set(id, patch.mistakeType);
    setPendingCount(pending.current.size);
  }

  async function saveMistakes() {
    const items = [...pending.current].map(([id, mistakeType]) => ({ id, mistakeType }));
    if (!items.length) return;
    setSaving(true);
    try {
      const res = await fetch("/api/english/study4/answers", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) throw new Error();
      items.forEach(({ id, mistakeType }) => {
        if (pending.current.get(id) === mistakeType) pending.current.delete(id);
      });
      setPendingCount(pending.current.size);
      setMessage({ ok: true, text: t("mistakesSaved", { n: items.length }) });
    } catch {
      setMessage({ ok: false, text: t("errors.serverError") });
    } finally {
      setSaving(false);
    }
  }

  async function deleteAttempt(attempt: Study4Attempt) {
    if (!window.confirm(t("deleteConfirm", { title: attempt.title }))) return;
    await fetch(`/api/english/study4/attempts/${attempt.id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <form
          className="flex flex-col gap-2 lg:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            importUrl();
          }}
        >
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("urlPlaceholder")} className="flex-1" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!url.trim()} className="flex-1 sm:flex-none">
              {t("import")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setBridgeOpen(true)} title={t("bridge.button")}>
              <Bookmark className="h-4 w-4" />
              <span className="ml-2">{t("bridge.button")}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => setTypesOpen(true)} title={t("mistakeTypes.button")}>
              <Tags className="h-4 w-4" />
              <span className="ml-2 sm:hidden md:inline">{t("mistakeTypes.button")}</span>
            </Button>
            <Study4ColumnToggle hidden={hidden} onToggle={toggleColumn} />
          </div>
        </form>
        {data && !data.bridge && <p className="text-sm text-muted-foreground">{t("bridge.missing")}</p>}
        {message && (
          <p
            className={`text-sm ${
              message.ok === undefined ? "text-muted-foreground" : message.ok ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"
            }`}
          >
            {message.text}
          </p>
        )}
      </div>

      {!view ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Study4ViewFilters filter={filter} onChange={setFilter} />
            <Button type="button" disabled={!pendingCount || saving} onClick={() => void saveMistakes()}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              {t("saveMistakes", { n: pendingCount })}
            </Button>
          </div>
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
              <Study4Workbook
                data={view}
                version={version}
                initialSkill={skill}
                hiddenColumns={hidden}
                filterKey={JSON.stringify(filter)}
                onPatch={patchAnswer}
              />
            </TabsContent>
            <TabsContent value="stats">
              <Study4Charts data={view} initialSkill={skill} onDeleteAttempt={(attempt) => void deleteAttempt(attempt)} />
            </TabsContent>
          </Tabs>
        </div>
      )}

      {data && (
        <Study4MistakeTypesDialog
          open={typesOpen}
          onOpenChange={setTypesOpen}
          mistakeTypes={data.mistakeTypes}
          initialSkill={skill}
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
