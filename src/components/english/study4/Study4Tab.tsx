"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, CloudDownload, KeyRound, Loader2, Save, Table2, Tags } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Input } from "@/src/components/ui/Input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/src/components/ui/Select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/src/components/ui/Tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/src/components/ui/Dialog";
import {
  STUDY4_SOURCES,
  detectStudy4Source,
  type Study4Attempt,
  type Study4MistakeType,
  type Study4Overview,
  type Study4Skill,
  type Study4Source,
} from "@/src/declaration/study4";
import { Study4Workbook, type AnswerPatch } from "./Study4Workbook";
import { Study4ColumnToggle, readHiddenColumns, writeHiddenColumns } from "./Study4ColumnToggle";
import { Study4Charts } from "./Study4Charts";
import { Study4ViewFilters } from "./Study4ViewFilters";
import { Study4MistakeTypesDialog } from "./Study4MistakeTypesDialog";
import { SOURCE_LABELS, applyViewFilter, type Study4ViewFilter } from "./study4-sheets";

type ImportResult = { ok: true; skill: Study4Skill; questions: number; wrong: number } | { ok: false; error: string };
type SyncEntry = { url: string; takenAt: string | null; kind: string | null };

async function postImport(url: string, meta?: Omit<SyncEntry, "url">): Promise<ImportResult> {
  try {
    const res = await fetch("/api/english/study4", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, meta }),
    });
    const body = (await res.json()) as { error?: string; skill?: Study4Skill; questions?: number; wrong?: number };
    if (!res.ok) return { ok: false, error: body.error ?? "serverError" };
    return { ok: true, skill: body.skill ?? "reading", questions: body.questions ?? 0, wrong: body.wrong ?? 0 };
  } catch {
    return { ok: false, error: "serverError" };
  }
}

const needsSession = (error: string) => error === "noSession" || error === "sessionExpired";

export function Study4Tab() {
  const t = useTranslations("English.Study4");
  const [data, setData] = useState<Study4Overview | null>(null);
  const [url, setUrl] = useState("");
  const [source, setSource] = useState<Study4Source>("study4");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [sessionFor, setSessionFor] = useState<Study4Source | null>(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const [sessionValue, setSessionValue] = useState("");
  const [skill, setSkill] = useState<Study4Skill>("reading");
  const [version, setVersion] = useState(0);
  const [hidden, setHidden] = useState<number[]>([]);
  const [filter, setFilter] = useState<Study4ViewFilter>({ source: "all", kind: "all" });
  const [pendingCount, setPendingCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const pending = useRef(new Map<number, Study4MistakeType | null>());
  const retryAfterSession = useRef<(() => Promise<void>) | null>(null);
  const view = useMemo(() => data && applyViewFilter(data, filter), [data, filter]);

  const load = useCallback(async () => {
    const res = await fetch("/api/english/study4");
    if (!res.ok) return;
    const next = (await res.json()) as Study4Overview;
    const unsaved = pending.current;
    setData({ ...next, wrong: next.wrong.map((w) => (unsaved.has(w.id) ? { ...w, mistakeType: unsaved.get(w.id)! } : w)) });
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    setHidden(readHiddenColumns());
    void load();
  }, [load]);

  useEffect(() => {
    if (!pendingCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pendingCount]);

  function fail(error: string, src: Study4Source, retry: () => Promise<void>) {
    if (needsSession(error)) {
      retryAfterSession.current = retry;
      setSessionFor(src);
    }
    setMessage({ ok: false, text: t(`errors.${error}`, { source: SOURCE_LABELS[src] }) });
  }

  async function importUrl() {
    if (!url.trim()) return;
    setBusy(true);
    setMessage(null);
    const result = await postImport(url);
    setBusy(false);
    if (!result.ok) return fail(result.error, detectStudy4Source(url) ?? source, importUrl);
    setMessage({ ok: true, text: t("imported", { questions: result.questions, wrong: result.wrong }) });
    setUrl("");
    setSkill(result.skill);
    await load();
  }

  async function syncAccount(src: Study4Source) {
    const retry = () => syncAccount(src);
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/english/study4/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: src }),
      });
      const body = (await res.json()) as { error?: string; total?: number; existing?: number; pending?: SyncEntry[] };
      if (!res.ok) return fail(body.error ?? "serverError", src, retry);

      const entries = body.pending ?? [];
      let added = 0;
      let failed = 0;
      setProgress({ done: 0, total: entries.length });
      for (const [i, entry] of entries.entries()) {
        const result = await postImport(entry.url, src === "study4" ? { takenAt: entry.takenAt, kind: entry.kind } : undefined);
        if (!result.ok && needsSession(result.error)) {
          await load();
          return fail(result.error, src, retry);
        }
        if (result.ok) added++;
        else if (result.error !== "exists") failed++;
        setProgress({ done: i + 1, total: entries.length });
      }
      setMessage({
        ok: failed === 0,
        text: t("synced", { added, existing: (body.existing ?? 0) + (entries.length - added - failed), failed }),
      });
      if (added) await load();
    } catch {
      setMessage({ ok: false, text: t("errors.serverError", { source: SOURCE_LABELS[src] }) });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function saveSession() {
    const src = sessionFor;
    if (!src || !sessionValue.trim()) return;
    const res = await fetch("/api/english/study4/session", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: src, value: sessionValue }),
    });
    if (!res.ok) return;
    setSessionValue("");
    setSessionFor(null);
    setData((d) => (d ? { ...d, sessions: { ...d.sessions, [src]: true } } : d));
    const retry = retryAfterSession.current;
    retryAfterSession.current = null;
    if (retry) await retry();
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

  const sourceLabel = SOURCE_LABELS[source];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <form
          className="flex flex-col gap-2 lg:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void importUrl();
          }}
        >
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("urlPlaceholder")} className="flex-1" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !url.trim()} className="flex-1 sm:flex-none">
              {busy && !progress && url.trim() && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("import")}
            </Button>
            <Select value={source} onValueChange={(v) => setSource(v as Study4Source)}>
              <SelectTrigger className="w-28" aria-label={t("sourceLabel")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STUDY4_SOURCES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {SOURCE_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void syncAccount(source)} title={t("sync")}>
              {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
              <span className="ml-2">{progress ? t("syncing", progress) : t("sync")}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => setSessionFor(source)} title={t("session.button", { source: sourceLabel })}>
              <KeyRound className="h-4 w-4" />
              <span className="ml-2 sm:hidden md:inline">{t("session.button", { source: sourceLabel })}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => setTypesOpen(true)} title={t("mistakeTypes.button")}>
              <Tags className="h-4 w-4" />
              <span className="ml-2 sm:hidden md:inline">{t("mistakeTypes.button")}</span>
            </Button>
            <Study4ColumnToggle hidden={hidden} onToggle={toggleColumn} />
          </div>
        </form>
        {data && !data.sessions[source] && <p className="text-sm text-muted-foreground">{t("session.missing", { source: sourceLabel })}</p>}
        {message && <p className={`text-sm ${message.ok ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{message.text}</p>}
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

      <Dialog open={sessionFor !== null} onOpenChange={(open) => !open && setSessionFor(null)}>
        <DialogContent>
          {sessionFor && (
            <>
              <DialogHeader>
                <DialogTitle>{t(`session.${sessionFor}.title`)}</DialogTitle>
                <DialogDescription>{t(`session.${sessionFor}.description`)}</DialogDescription>
              </DialogHeader>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {(t.raw(`session.${sessionFor}.steps`) as string[]).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <Input
                type="password"
                autoComplete="off"
                value={sessionValue}
                onChange={(e) => setSessionValue(e.target.value)}
                placeholder={t(`session.${sessionFor}.placeholder`)}
              />
              <DialogFooter>
                <Button onClick={() => void saveSession()} disabled={!sessionValue.trim()}>
                  {t("session.save")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
