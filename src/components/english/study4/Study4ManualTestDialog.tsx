"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Input } from "@/src/components/ui/Input";
import { Label } from "@/src/components/ui/Label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/src/components/ui/Select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/src/components/ui/Dialog";
import { MANUAL_TEST_TOTAL, isHttpUrl, isManualWrongCount, type Study4Attempt, type Study4Skill } from "@/src/declaration/study4";
import { SKILLS } from "./study4-sheets";

export function Study4ManualTestDialog({
  open,
  attempt,
  initialSkill,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  attempt: Study4Attempt | null;
  initialSkill: Study4Skill;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("English.Study4");
  const [skill, setSkill] = useState<Study4Skill>(initialSkill);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [wrongCount, setWrongCount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSkill(attempt?.skill ?? initialSkill);
    setTitle(attempt?.title ?? "");
    setUrl(attempt?.url ?? "");
    setSourceLabel(attempt?.sourceLabel ?? "");
    setWrongCount(attempt ? String(attempt.total - attempt.score) : "");
    setError(null);
  }, [open, attempt, initialSkill]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const wrong = Number(wrongCount);
    if (!title.trim()) return setError(t("manual.invalidName"));
    if (!isHttpUrl(url.trim())) return setError(t("manual.invalidUrl"));
    const deleting = attempt !== null && wrongCount.trim() !== "" && wrong === 0;
    if (!deleting && !isManualWrongCount(wrong)) {
      return setError(t(attempt ? "manual.invalidWrongCountEdit" : "manual.invalidWrongCount", { max: MANUAL_TEST_TOTAL }));
    }
    if (deleting && !window.confirm(t("deleteConfirm", { title: attempt.title }))) return;
    setSaving(true);
    setError(null);
    try {
      if (deleting) {
        const res = await fetch(`/api/english/study4/attempts/${attempt.id}`, { method: "DELETE" });
        if (!res.ok) throw new Error();
        await onSaved();
        onOpenChange(false);
        return;
      }
      const fields = { title: title.trim(), url: url.trim(), sourceLabel: sourceLabel.trim(), wrongCount: wrong, skill };
      const body = attempt ? fields : { ...fields, takenAt: new Date().toLocaleDateString("sv-SE") };
      const res = await fetch(attempt ? `/api/english/study4/attempts/${attempt.id}` : "/api/english/study4/attempts", {
        method: attempt ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      await onSaved();
      onOpenChange(false);
    } catch {
      setError(t("errors.serverError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t(attempt ? "manual.editTitle" : "manual.addTitle")}</DialogTitle>
            <DialogDescription>{t(attempt ? "manual.editDescription" : "manual.addDescription", { max: MANUAL_TEST_TOTAL })}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>{t("manual.skill")}</Label>
              <Select value={skill} onValueChange={(v) => setSkill(v as Study4Skill)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SKILLS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="study4-manual-source">{t("columns.source")}</Label>
              <Input id="study4-manual-source" value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="study4-manual-title">{t("manual.name")}</Label>
            <Input id="study4-manual-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="study4-manual-url">{t("manual.url")}</Label>
            <Input id="study4-manual-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="study4-manual-wrong">{t("manual.wrongCount")}</Label>
            <Input
              id="study4-manual-wrong"
              type="number"
              min={attempt ? 0 : 1}
              max={MANUAL_TEST_TOTAL}
              value={wrongCount}
              onChange={(e) => setWrongCount(e.target.value)}
            />
          </div>
          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("manual.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
