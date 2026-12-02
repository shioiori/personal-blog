"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, CloudDownload, KeyRound, Loader2, Table2, Tags } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Input } from "@/src/components/ui/Input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/src/components/ui/Tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/src/components/ui/Dialog";
import type { Study4Attempt, Study4Overview, Study4Skill } from "@/src/declaration/study4";
import { Study4Workbook, type AnswerPatch } from "./Study4Workbook";
import { Study4ColumnToggle, readHiddenColumns, writeHiddenColumns } from "./Study4ColumnToggle";
import { Study4Charts } from "./Study4Charts";
import { Study4SheetFilters } from "./Study4SheetFilters";
import { Study4MistakeTypesDialog } from "./Study4MistakeTypesDialog";
import type { Study4SheetFilter } from "./study4-sheets";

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
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [cookie, setCookie] = useState("");
  const [skill, setSkill] = useState<Study4Skill>("reading");
  const [version, setVersion] = useState(0);
  const [hidden, setHidden] = useState<number[]>([]);
  const [filter, setFilter] = useState<Study4SheetFilter>({ attemptId: null, qtype: null });
  const retryAfterSession = useRef<(() => Promise<void>) | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/english/study4");
    if (!res.ok) return;
    setData((await res.json()) as Study4Overview);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    setHidden(readHiddenColumns());
    void load();
  }, [load]);

  function fail(error: string, retry: () => Promise<void>) {
    if (needsSession(error)) {
      retryAfterSession.current = retry;
      setSessionOpen(true);
    }
    setMessage({ ok: false, text: t(`errors.${error}`) });
  }

  async function importUrl() {
    if (!url.trim()) return;
    setBusy(true);
    setMessage(null);
    const result = await postImport(url);
    setBusy(false);
    if (!result.ok) return fail(result.error, importUrl);
    setMessage({ ok: true, text: t("imported", { questions: result.questions, wrong: result.wrong }) });
    setUrl("");
    setSkill(result.skill);
    await load();
  }

  async function syncAccount() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/english/study4/sync", { method: "POST" });
      const body = (await res.json()) as { error?: string; total?: number; existing?: number; pending?: SyncEntry[] };
      if (!res.ok) return fail(body.error ?? "serverError", syncAccount);

      const pending = body.pending ?? [];
      let added = 0;
      let failed = 0;
      setProgress({ done: 0, total: pending.length });
      for (const [i, entry] of pending.entries()) {
        const result = await postImport(entry.url, { takenAt: entry.takenAt, kind: entry.kind });
        if (!result.ok && needsSession(result.error)) {
          await load();
          return fail(result.error, syncAccount);
        }
        if (result.ok) added++;
        else if (result.error !== "exists") failed++;
        setProgress({ done: i + 1, total: pending.length });
      }
      setMessage({
        ok: failed === 0,
        text: t("synced", { added, existing: (body.existing ?? 0) + (pending.length - added - failed), failed }),
      });
      if (added) await load();
    } catch {
      setMessage({ ok: false, text: t("errors.serverError") });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function saveSession() {
    if (!cookie.trim()) return;
    const res = await fetch("/api/english/study4/session", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cookie }),
    });
    if (!res.ok) return;
    setCookie("");
    setSessionOpen(false);
    setData((d) => (d ? { ...d, hasSession: true } : d));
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
            <Button type="button" variant="outline" disabled={busy} onClick={() => void syncAccount()} title={t("sync")}>
              {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
              <span className="ml-2">{progress ? t("syncing", progress) : t("sync")}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => setSessionOpen(true)} title={t("session.button")}>
              <KeyRound className="h-4 w-4" />
              <span className="ml-2 sm:hidden md:inline">{t("session.button")}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => setTypesOpen(true)} title={t("mistakeTypes.button")}>
              <Tags className="h-4 w-4" />
              <span className="ml-2 sm:hidden md:inline">{t("mistakeTypes.button")}</span>
            </Button>
            <Study4ColumnToggle hidden={hidden} onToggle={toggleColumn} />
          </div>
        </form>
        {data && !data.hasSession && <p className="text-sm text-muted-foreground">{t("session.missing")}</p>}
        {message && <p className={`text-sm ${message.ok ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{message.text}</p>}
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
          <TabsContent value="sheet" forceMount className="space-y-3 data-[state=inactive]:hidden">
            <Study4SheetFilters data={data} filter={filter} onChange={setFilter} />
            <Study4Workbook data={data} version={version} initialSkill={skill} hiddenColumns={hidden} filter={filter} onPatch={patchAnswer} />
          </TabsContent>
          <TabsContent value="stats">
            <Study4Charts data={data} initialSkill={skill} onDeleteAttempt={(attempt) => void deleteAttempt(attempt)} />
          </TabsContent>
        </Tabs>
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

      <Dialog open={sessionOpen} onOpenChange={setSessionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("session.title")}</DialogTitle>
            <DialogDescription>{t("session.description")}</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {(t.raw("session.steps") as string[]).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <Input
            type="password"
            autoComplete="off"
            value={cookie}
            onChange={(e) => setCookie(e.target.value)}
            placeholder={t("session.placeholder")}
          />
          <DialogFooter>
            <Button onClick={() => void saveSession()} disabled={!cookie.trim()}>
              {t("session.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
