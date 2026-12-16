"use client";

import { useState, useMemo, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/src/components/ui/Button";
import { Input } from "@/src/components/ui/Input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/src/components/ui/Dialog";
import { ChevronDown, ChevronRight, Eye, EyeOff, Layers, Merge, Plus, Pencil, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useEnglishStudy } from "@/src/context/english";
import { cn } from "@/src/utils/ui";
import type { EnglishGroup, EnglishWord } from "@/src/declaration/english";

interface CreateGroupDialogProps {
  open: boolean;
  initial?: string;
  onClose: () => void;
  onSave: (name: string) => void;
}

function CreateGroupDialog({ open, initial, onClose, onSave }: CreateGroupDialogProps) {
  const t = useTranslations("English");
  const [name, setName] = useState(initial ?? "");

  useEffect(() => {
    if (open) setName(initial ?? "");
  }, [open, initial]);

  function handleSave() {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle>{initial ? t("Groups.rename") : t("Groups.create")}</DialogTitle>
        </DialogHeader>
        <div className="py-2 space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t("Groups.name")}</label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSave()}
            placeholder={t("Groups.namePlaceholder")}
            autoFocus
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t("Common.cancel")}</Button>
          <Button onClick={handleSave} disabled={!name.trim()}>{initial ? t("Common.save") : t("Groups.createShort")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface AddWordsDialogProps {
  open: boolean;
  group: EnglishGroup | null;
  allWords: EnglishWord[];
  onClose: () => void;
  onAdd: (wordIds: number[]) => void;
}

function AddWordsDialog({ open, group, allWords, onClose, onAdd }: AddWordsDialogProps) {
  const t = useTranslations("English");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (open) {
      setSearch("");
      setSelected(new Set());
    }
  }, [open]);

  const candidates = useMemo(() => {
    const memberSet = new Set(group?.wordIds ?? []);
    return allWords
      .filter((w) => !memberSet.has(w.id))
      .filter((w) => !search.trim() || w.word.toLowerCase().includes(search.trim().toLowerCase()));
  }, [allWords, group, search]);

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function handleAdd() {
    if (selected.size === 0) return;
    onAdd([...selected]);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg flex flex-col max-h-[80dvh]">
        <DialogHeader>
          <DialogTitle>{t("Groups.addWordsTitle", { name: group?.name ?? "" })}</DialogTitle>
        </DialogHeader>
        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 py-2 pr-1">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Common.searchWord")} />
          <div className="space-y-1 max-h-72 overflow-y-auto">
            {candidates.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">{t("Groups.noMatch")}</p>
            ) : (
              candidates.map((w) => (
                <label
                  key={w.id}
                  className={cn(
                    "flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer text-sm",
                    selected.has(w.id) ? "bg-primary/10" : "hover:bg-accent"
                  )}
                >
                  <input type="checkbox" checked={selected.has(w.id)} onChange={() => toggle(w.id)} className="shrink-0" />
                  <span className="font-medium shrink-0 max-w-[40%] truncate">{w.word}</span>
                  {w.senses[0]?.meaningVi && (
                    <span className="text-xs text-muted-foreground truncate min-w-0">{w.senses[0].meaningVi}</span>
                  )}
                </label>
              ))
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t("Common.cancel")}</Button>
          <Button onClick={handleAdd} disabled={selected.size === 0}>
            {selected.size > 0 ? t("Groups.addCount", { count: selected.size }) : t("Groups.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface CompositeGroupDialogProps {
  open: boolean;
  /** The composite group being edited; null when creating a new one. */
  group: EnglishGroup | null;
  allGroups: EnglishGroup[];
  onClose: () => void;
  onSave: (name: string, childIds: number[]) => Promise<void>;
}

// Every group reachable from `id` through childIds, `id` included.
function descendantsOf(id: number, byId: Map<number, EnglishGroup>): Set<number> {
  const seen = new Set<number>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const c of byId.get(cur)?.childIds ?? []) stack.push(c);
  }
  return seen;
}

function CompositeGroupDialog({ open, group, allGroups, onClose, onSave }: CompositeGroupDialogProps) {
  const t = useTranslations("English");
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(group?.name ?? "");
    setSearch("");
    setSelected(new Set(group?.childIds ?? []));
  }, [open, group]);

  // Picking a group that already contains this one (directly or deeper)
  // would make a cycle, so those are left out.
  const candidates = useMemo(() => {
    const byId = new Map(allGroups.map((g) => [g.id, g]));
    const q = search.trim().toLowerCase();
    return allGroups.filter((g) => {
      if (group && (g.id === group.id || descendantsOf(g.id, byId).has(group.id))) return false;
      return !q || g.name.toLowerCase().includes(q) || selected.has(g.id);
    });
  }, [allGroups, group, search, selected]);

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function handleSave() {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSave(trimmed, [...selected]);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg flex flex-col max-h-[85dvh]">
        <DialogHeader>
          <DialogTitle>{group ? t("Groups.editComposite") : t("Groups.createComposite")}</DialogTitle>
        </DialogHeader>
        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 py-2 pr-1">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t("Groups.name")}</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Groups.namePlaceholder")} autoFocus />
          </div>
          <p className="text-xs text-muted-foreground">{t("Groups.compositeHint")}</p>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t("Groups.childGroups")}</label>
              <span className="text-xs text-muted-foreground">{t("Groups.pickedCount", { count: selected.size })}</span>
            </div>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Groups.searchChildGroups")} />
            <div className="space-y-1 max-h-72 overflow-y-auto">
              {candidates.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">{t("Groups.noGroupMatch")}</p>
              ) : (
                candidates.map((g) => (
                  <label
                    key={g.id}
                    className={cn(
                      "flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer text-sm",
                      selected.has(g.id) ? "bg-primary/10" : "hover:bg-accent"
                    )}
                  >
                    <input type="checkbox" checked={selected.has(g.id)} onChange={() => toggle(g.id)} className="shrink-0" />
                    {g.isComposite && <Layers className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />}
                    <span className="truncate min-w-0">{g.name}</span>
                    <span className="text-xs text-muted-foreground shrink-0">({g.wordIds.length})</span>
                    {g.hidden && (
                      <span className="ml-auto text-[10px] uppercase tracking-wide text-muted-foreground shrink-0">{t("Groups.hiddenBadge")}</span>
                    )}
                  </label>
                ))
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t("Common.cancel")}</Button>
          <Button onClick={handleSave} disabled={!name.trim() || saving}>
            {group ? t("Common.save") : t("Groups.createShort")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface MergeGroupDialogProps {
  group: EnglishGroup | null;
  allGroups: EnglishGroup[];
  onClose: () => void;
  onMerge: (targetId: number, sourceId: number, name?: string) => Promise<void>;
}

type MergeNameMode = "first" | "second" | "new";

function MergeGroupDialog({ group, allGroups, onClose, onMerge }: MergeGroupDialogProps) {
  const t = useTranslations("English");
  const [otherId, setOtherId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<MergeNameMode>("first");
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!group) return;
    setOtherId(null);
    setSearch("");
    setMode("first");
    setNewName("");
  }, [group]);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allGroups.filter(
      (g) => !g.isComposite && g.id !== group?.id && (!q || g.name.toLowerCase().includes(q) || g.id === otherId)
    );
  }, [allGroups, group, search, otherId]);

  const other = allGroups.find((g) => g.id === otherId) ?? null;
  const mergedCount = group && other ? new Set([...group.wordIds, ...other.wordIds]).size : 0;
  const canSave = !!group && !!other && (mode !== "new" || !!newName.trim()) && !saving;

  async function handleSave() {
    if (!canSave || !group || !other) return;
    const [target, source] = mode === "second" ? [other, group] : [group, other];
    setSaving(true);
    try {
      await onMerge(target.id, source.id, mode === "new" ? newName.trim() : undefined);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const nameOptions: { value: MergeNameMode; label: string }[] = [
    { value: "first", label: t("Groups.mergeKeepName", { name: group?.name ?? "" }) },
    { value: "second", label: t("Groups.mergeKeepName", { name: other?.name ?? "" }) },
    { value: "new", label: t("Groups.mergeNewName") },
  ];

  return (
    <Dialog open={group !== null} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg flex flex-col max-h-[85dvh]">
        <DialogHeader>
          <DialogTitle>{t("Groups.mergeTitle", { name: group?.name ?? "" })}</DialogTitle>
        </DialogHeader>
        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 py-2 pr-1">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t("Groups.mergeWith")}</label>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Groups.searchGroups")} />
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {candidates.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">{t("Groups.noGroupMatch")}</p>
              ) : (
                candidates.map((g) => (
                  <label
                    key={g.id}
                    className={cn(
                      "flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer text-sm",
                      otherId === g.id ? "bg-primary/10" : "hover:bg-accent"
                    )}
                  >
                    <input type="radio" name="merge-other" checked={otherId === g.id} onChange={() => setOtherId(g.id)} className="shrink-0" />
                    <span className="truncate min-w-0">{g.name}</span>
                    <span className="text-xs text-muted-foreground shrink-0">({g.wordIds.length})</span>
                    {g.hidden && (
                      <span className="ml-auto text-[10px] uppercase tracking-wide text-muted-foreground shrink-0">{t("Groups.hiddenBadge")}</span>
                    )}
                  </label>
                ))
              )}
            </div>
          </div>
          {other && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t("Groups.name")}</label>
              {nameOptions.map((o) => (
                <label key={o.value} className="flex items-center gap-2 px-2 py-1 text-sm cursor-pointer">
                  <input type="radio" name="merge-name" checked={mode === o.value} onChange={() => setMode(o.value)} className="shrink-0" />
                  <span className="truncate min-w-0">{o.label}</span>
                </label>
              ))}
              {mode === "new" && (
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSave()}
                  placeholder={t("Groups.namePlaceholder")}
                  autoFocus
                />
              )}
              <p className="text-xs text-muted-foreground pt-1">{t("Groups.mergeResultCount", { count: mergedCount })}</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t("Common.cancel")}</Button>
          <Button onClick={handleSave} disabled={!canSave}>{t("Groups.mergeConfirm")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function GroupTab() {
  const t = useTranslations("English");
  const { words, groups, loaded, refetchGroups, refetchWords } = useEnglishStudy();
  const [openGroups, setOpenGroups] = useState<Set<number>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<EnglishGroup | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<EnglishGroup | null>(null);
  const [compositeOpen, setCompositeOpen] = useState(false);
  const [editingComposite, setEditingComposite] = useState<EnglishGroup | null>(null);
  const [mergingGroup, setMergingGroup] = useState<EnglishGroup | null>(null);
  const [search, setSearch] = useState("");
  const [showHidden, setShowHidden] = useState(false);

  const wordMap = useMemo(() => new Map(words.map((w) => [w.id, w])), [words]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const hiddenCount = useMemo(() => groups.filter((g) => g.hidden).length, [groups]);
  const shownGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((g) => (showHidden || !g.hidden) && (!q || g.name.toLowerCase().includes(q)));
  }, [groups, search, showHidden]);

  function toggleGroup(id: number) {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function updateGroup(id: number, patch: { name?: string; hidden?: boolean; childIds?: number[] }) {
    const res = await fetch(`/api/english/groups/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) toast.error(t("Groups.saveFailed"));
    await refetchGroups();
  }

  async function handleCreateGroup(name: string) {
    await fetch("/api/english/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    await refetchGroups();
  }

  async function handleSaveComposite(name: string, childIds: number[]) {
    if (editingComposite) {
      await updateGroup(editingComposite.id, { name, childIds });
      return;
    }
    const res = await fetch("/api/english/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, isComposite: true, childIds }),
    });
    if (!res.ok) toast.error(t("Groups.saveFailed"));
    await refetchGroups();
  }

  async function handleRenameGroup(name: string) {
    if (!editingGroup) return;
    await updateGroup(editingGroup.id, { name });
  }

  async function handleDeleteGroup(id: number) {
    await fetch(`/api/english/groups/${id}`, { method: "DELETE" });
    await refetchGroups();
  }

  async function handleMergeGroups(targetId: number, sourceId: number, name?: string) {
    const res = await fetch(`/api/english/groups/${targetId}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceId, name }),
    });
    if (!res.ok) toast.error(t("Groups.saveFailed"));
    await Promise.all([refetchGroups(), refetchWords()]);
  }

  async function handleAddWords(wordIds: number[]) {
    if (!activeGroup) return;
    await fetch(`/api/english/groups/${activeGroup.id}/words`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordIds }),
    });
    await Promise.all([refetchGroups(), refetchWords()]);
  }

  async function handleRemoveWord(groupId: number, wordId: number) {
    await fetch(`/api/english/groups/${groupId}/words`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordId }),
    });
    await Promise.all([refetchGroups(), refetchWords()]);
  }

  if (!loaded) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-muted-foreground">
        <div className="w-6 h-6 border-2 border-border border-t-foreground rounded-full animate-spin" />
        <p className="text-sm">{t("Common.loadingData")}</p>
      </div>
    );
  }

  const iconBtn = "p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="w-3.5 h-3.5 mr-1" /> {t("Groups.createButton")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => { setEditingComposite(null); setCompositeOpen(true); }}>
          <Layers className="w-3.5 h-3.5 mr-1" /> {t("Groups.createCompositeButton")}
        </Button>
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Groups.searchGroups")} className="pl-8 h-9" />
        </div>
        {hiddenCount > 0 && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
            <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
            {t("Groups.showHidden", { count: hiddenCount })}
          </label>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="text-center text-muted-foreground py-16">{t("Groups.empty")}</p>
      ) : shownGroups.length === 0 ? (
        <p className="text-center text-muted-foreground py-16">{t("Groups.noGroupMatch")}</p>
      ) : (
        <div className="space-y-2">
          {shownGroups.map((group) => {
            const isOpen = openGroups.has(group.id);
            const children = (group.childIds ?? []).map((id) => groupMap.get(id)).filter((g): g is EnglishGroup => !!g);
            return (
              <div key={group.id} className={cn("rounded-lg border border-border overflow-hidden", group.hidden && "opacity-60")}>
                <div
                  role="button"
                  tabIndex={0}
                  className="w-full flex items-center gap-2 px-4 py-3 bg-muted/50 hover:bg-muted transition-colors text-left cursor-pointer"
                  onClick={() => toggleGroup(group.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleGroup(group.id);
                    }
                  }}
                >
                  {isOpen ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
                  {group.isComposite && <Layers className="w-3.5 h-3.5 shrink-0 text-primary" aria-label={t("Groups.compositeBadge")} />}
                  <span className="font-medium text-sm truncate min-w-0">{group.name}</span>
                  <span className="text-xs text-muted-foreground ml-1 shrink-0">({group.wordIds.length})</span>
                  {group.hidden && (
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground shrink-0">{t("Groups.hiddenBadge")}</span>
                  )}
                  <div className="ml-auto flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {group.isComposite ? (
                      <button
                        className={cn(iconBtn, "text-xs flex items-center gap-1")}
                        title={t("Groups.editChildren")}
                        onClick={() => { setEditingComposite(group); setCompositeOpen(true); }}
                      >
                        <Layers className="w-3.5 h-3.5 shrink-0" /> <span className="hidden sm:inline">{t("Groups.editChildren")}</span>
                      </button>
                    ) : (
                      <button
                        className={cn(iconBtn, "text-xs flex items-center gap-1")}
                        title={t("Common.addWord")}
                        onClick={() => { setActiveGroup(group); setAddOpen(true); }}
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" /> <span className="hidden sm:inline">{t("Common.addWord")}</span>
                      </button>
                    )}
                    <button
                      className={iconBtn}
                      title={group.hidden ? t("Groups.unhide") : t("Groups.hide")}
                      aria-label={group.hidden ? t("Groups.unhide") : t("Groups.hide")}
                      onClick={() => updateGroup(group.id, { hidden: !group.hidden })}
                    >
                      {group.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    {!group.isComposite && (
                      <>
                        <button className={iconBtn} title={t("Groups.rename")} onClick={() => setEditingGroup(group)}>
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          className={iconBtn}
                          title={t("Groups.merge")}
                          aria-label={t("Groups.merge")}
                          onClick={() => setMergingGroup(group)}
                        >
                          <Merge className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                      onClick={() => handleDeleteGroup(group.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {isOpen && (
                  <div className="p-3 space-y-3">
                    {group.isComposite && (
                      children.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-2 text-center">{t("Groups.emptyChildren")}</p>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">{t("Groups.childGroups")}:</span>
                          {children.map((c) => (
                            <span key={c.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-primary/10 text-primary max-w-full">
                              {c.isComposite && <Layers className="w-3 h-3 shrink-0" />}
                              <span className="truncate">{c.name}</span>
                              <span className="opacity-60 shrink-0">({c.wordIds.length})</span>
                            </span>
                          ))}
                        </div>
                      )
                    )}
                    {group.wordIds.length === 0 ? (
                      !group.isComposite && <p className="text-sm text-muted-foreground py-4 text-center">{t("Groups.emptyWords")}</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {group.wordIds.map((wid) => {
                          const w = wordMap.get(wid);
                          if (!w) return null;
                          return (
                            <div key={wid} className="rounded-lg border border-border bg-card px-3 py-2 flex items-center gap-2 group max-w-full">
                              <span className="text-sm font-medium truncate">{w.word}</span>
                              {/* A composite group's words come from its child groups, so they're removed there. */}
                              {!group.isComposite && (
                                <button
                                  onClick={() => handleRemoveWord(group.id, wid)}
                                  className="flex sm:hidden sm:group-hover:flex shrink-0 text-muted-foreground hover:text-destructive"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <CreateGroupDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreateGroup} />
      <CreateGroupDialog
        open={editingGroup !== null}
        initial={editingGroup?.name}
        onClose={() => setEditingGroup(null)}
        onSave={handleRenameGroup}
      />
      <AddWordsDialog open={addOpen} group={activeGroup} allWords={words} onClose={() => setAddOpen(false)} onAdd={handleAddWords} />
      <CompositeGroupDialog
        open={compositeOpen}
        group={editingComposite}
        allGroups={groups}
        onClose={() => setCompositeOpen(false)}
        onSave={handleSaveComposite}
      />
      <MergeGroupDialog
        group={mergingGroup}
        allGroups={groups}
        onClose={() => setMergingGroup(null)}
        onMerge={handleMergeGroups}
      />
    </div>
  );
}
