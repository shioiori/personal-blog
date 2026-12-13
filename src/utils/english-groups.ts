import type { EnglishGroup, EnglishWord } from "@/src/declaration/english";

/**
 * Groups to offer in a picker: hidden ones are left out unless already
 * selected (so a selection made before hiding can still be undone).
 */
export function pickableGroups(groups: EnglishGroup[], selected: Iterable<number> = []): EnglishGroup[] {
  const sel = new Set(selected);
  return groups.filter((g) => !g.hidden || sel.has(g.id));
}

/** Ids of every word in the given groups (composite groups already carry their descendants' words). */
export function wordIdsOfGroups(groups: EnglishGroup[], groupIds: Iterable<number>): Set<number> {
  const ids = new Set(groupIds);
  const out = new Set<number>();
  for (const g of groups) if (ids.has(g.id)) for (const w of g.wordIds) out.add(w);
  return out;
}

export function wordsInGroups(words: EnglishWord[], groups: EnglishGroup[], groupIds: Iterable<number>): EnglishWord[] {
  const set = wordIdsOfGroups(groups, groupIds);
  return words.filter((w) => set.has(w.id));
}
