"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/src/components/ui/Button";
import type { EnglishGroup, EnglishWord } from "@/src/declaration/english";
import { cn } from "@/src/utils/ui";
import { WordChecklist } from "../listen/WordChecklist";
import { pickableGroups, wordIdsOfGroups } from "@/src/utils/english-groups";

export type ScopeMode = "groups" | "groupWords" | "words";
export const SCOPE_MODES: ScopeMode[] = ["groups", "groupWords", "words"];

export interface WordScope {
  scopeMode: ScopeMode;
  /** Groups picked in "groups" mode. */
  groupIds: number[];
  /** "groupWords" mode: every word of these groups, plus extra words picked from anywhere. */
  gwGroupIds: number[];
  gwExtraWordIds: number[];
  /** Words picked in "words" mode. */
  wordIds: number[];
}

export const EMPTY_SCOPE: WordScope = { scopeMode: "groups", groupIds: [], gwGroupIds: [], gwExtraWordIds: [], wordIds: [] };

export function validScopeMode(mode: unknown): ScopeMode | null {
  return SCOPE_MODES.includes(mode as ScopeMode) ? (mode as ScopeMode) : null;
}

// Group membership is read from the groups' (effective) wordIds, so a
// composite group covers every word of its descendant groups.
export function pickScope(words: EnglishWord[], s: WordScope, groups: EnglishGroup[]): EnglishWord[] {
  switch (s.scopeMode) {
    case "groups": {
      const set = wordIdsOfGroups(groups, s.groupIds);
      return words.filter((w) => set.has(w.id));
    }
    case "groupWords": {
      const groupWordSet = wordIdsOfGroups(groups, s.gwGroupIds);
      const wordSet = new Set(s.gwExtraWordIds);
      return words.filter((w) => wordSet.has(w.id) || groupWordSet.has(w.id));
    }
    case "words": {
      const set = new Set(s.wordIds);
      return words.filter((w) => set.has(w.id));
    }
  }
}

export function ScopePicker({
  scope,
  update,
  words,
  groups,
  extraHint,
}: {
  scope: WordScope;
  update: (patch: Partial<WordScope>) => void;
  words: EnglishWord[];
  groups: EnglishGroup[];
  extraHint: string;
}) {
  const t = useTranslations("English");
  return (
    <>
      <div className="grid grid-cols-3 gap-1 rounded-md border border-border p-0.5">
        {SCOPE_MODES.map((m) => (
          <Button
            key={m}
            size="sm"
            variant={scope.scopeMode === m ? "default" : "ghost"}
            className="h-8"
            onClick={() => update({ scopeMode: m })}
          >
            {t(`Listen.mode_${m}`)}
          </Button>
        ))}
      </div>
      <ScopeEditor scope={scope} update={update} words={words} groups={groups} extraHint={extraHint} />
    </>
  );
}

function ScopeEditor({
  scope,
  update,
  words,
  groups,
  extraHint,
}: {
  scope: WordScope;
  update: (patch: Partial<WordScope>) => void;
  words: EnglishWord[];
  groups: EnglishGroup[];
  extraHint: string;
}) {
  if (scope.scopeMode === "groups") {
    return (
      <GroupChips
        groups={groups}
        selected={scope.groupIds}
        onToggle={(id, on) => update({ groupIds: on ? [...scope.groupIds, id] : scope.groupIds.filter((g) => g !== id) })}
      />
    );
  }

  if (scope.scopeMode === "groupWords") {
    const lockedIds = wordIdsOfGroups(groups, scope.gwGroupIds);
    return (
      <div className="space-y-3">
        <GroupChips
          groups={groups}
          selected={scope.gwGroupIds}
          onToggle={(id, on) =>
            update({ gwGroupIds: on ? [...scope.gwGroupIds, id] : scope.gwGroupIds.filter((g) => g !== id) })
          }
        />
        <p className="text-xs text-muted-foreground">{extraHint}</p>
        <WordChecklist
          words={words}
          selected={scope.gwExtraWordIds}
          lockedIds={lockedIds}
          onChange={(ids) => update({ gwExtraWordIds: ids })}
        />
      </div>
    );
  }

  return <WordChecklist words={words} selected={scope.wordIds} onChange={(ids) => update({ wordIds: ids })} />;
}

function GroupChips({
  groups,
  selected,
  onToggle,
}: {
  groups: EnglishGroup[];
  selected: number[];
  onToggle: (id: number, on: boolean) => void;
}) {
  const t = useTranslations("English");
  const shown = pickableGroups(groups, selected);
  if (shown.length === 0) return <p className="text-xs text-muted-foreground">{t("Listen.noGroups")}</p>;
  return (
    <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
      {shown.map((g) => {
        const on = selected.includes(g.id);
        return (
          <button
            key={g.id}
            type="button"
            onClick={() => onToggle(g.id, !on)}
            className={cn(
              "px-2.5 py-1 rounded-full border text-xs transition-colors",
              on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"
            )}
          >
            {g.name} <span className="opacity-60">({g.wordIds.length})</span>
          </button>
        );
      })}
    </div>
  );
}
