import type { Study4Attempt, Study4PartScore, Study4Skill } from "@/src/declaration/study4";
import { attemptDate, isFullTest } from "./study4-sheets";

const BAND_TABLE: Record<Study4Skill, [number, number][]> = {
  listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  reading: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
};

const PART_COUNT: Record<Study4Skill, number> = { reading: 3, listening: 4 };
const DAY = 24 * 60 * 60 * 1000;

export const RANGES = ["all", 7, 30, 90] as const;
export const RECENT = [5, 10, 20, 50, "all"] as const;

export interface Study4ChartFilter {
  range: (typeof RANGES)[number];
  recent: (typeof RECENT)[number];
  practice: boolean;
  retakes: boolean;
}

export const DEFAULT_CHART_FILTER: Study4ChartFilter = { range: "all", recent: "all", practice: false, retakes: true };

export function bandFromScore(skill: Study4Skill, correct: number, total: number): number | null {
  if (!total) return null;
  const outOf40 = Math.round((correct / total) * 40);
  return BAND_TABLE[skill].find(([min]) => outOf40 >= min)?.[1] ?? null;
}

export const roundIeltsBand = (value: number) => Math.round(value * 2) / 2;

export interface BandRow {
  key: string;
  date: string;
  title: string;
  url: string;
  score: number;
  total: number;
  band: number | null;
  full: boolean;
  counted: boolean;
  combinedParts: number[] | null;
  attempt: Study4Attempt | null;
  attempts: Study4Attempt[];
}

interface PartUnit {
  attempt: Study4Attempt;
  date: string;
  correct: number;
  total: number;
}

const byDate = (a: { date: string; id: number }, b: { date: string; id: number }) => a.date.localeCompare(b.date) || a.id - b.id;

function combineTest(skill: Study4Skill, practices: Study4Attempt[], scores: Map<number, Study4PartScore[]>, retakes: boolean): BandRow[] {
  const parts = Array.from({ length: PART_COUNT[skill] }, (_, i) => i + 1);
  const queues = parts.map((part) =>
    practices
      .flatMap((a) =>
        (scores.get(a.id) ?? [])
          .filter((s) => s.part === part)
          .map((s): PartUnit => ({ attempt: a, date: attemptDate(a), correct: s.correct, total: s.total })),
      )
      .sort((x, y) => byDate({ date: x.date, id: x.attempt.id }, { date: y.date, id: y.attempt.id })),
  );
  const sets = Math.min(...queues.map((q) => q.length), retakes ? Infinity : 1);

  return Array.from({ length: sets }, (_, k) => {
    const units = queues.map((q) => q[k]);
    const correct = units.reduce((sum, u) => sum + u.correct, 0);
    const total = units.reduce((sum, u) => sum + u.total, 0);
    const first = units[0].attempt;
    return {
      key: `combined-${first.testKey}-${k}`,
      date: units.map((u) => u.date).sort()[units.length - 1],
      title: first.title,
      url: first.url,
      score: correct,
      total,
      band: bandFromScore(skill, correct, total),
      full: false,
      counted: true,
      combinedParts: parts,
      attempt: null,
      attempts: [...new Set(units.map((u) => u.attempt))],
    };
  });
}

export function buildBandRows(
  skill: Study4Skill,
  attempts: Study4Attempt[],
  partScores: Study4PartScore[],
  options: { practice: boolean; retakes: boolean },
): BandRow[] {
  const scores = new Map<number, Study4PartScore[]>();
  partScores.forEach((s) => scores.set(s.attemptId, [...(scores.get(s.attemptId) ?? []), s]));

  const real: BandRow[] = attempts.map((a) => ({
    key: `attempt-${a.id}`,
    date: attemptDate(a),
    title: a.title,
    url: a.url,
    score: a.score,
    total: a.total,
    band: a.band,
    full: isFullTest(a),
    counted: false,
    combinedParts: null,
    attempt: a,
    attempts: [a],
  }));

  const byTest = new Map<string, BandRow[]>();
  real.forEach((r) => {
    const key = `${r.attempt!.source}:${r.attempt!.testKey}`;
    byTest.set(key, [...(byTest.get(key) ?? []), r]);
  });

  const combined: BandRow[] = [];
  byTest.forEach((rows) => {
    const fulls = rows.filter((r) => r.full).sort((a, b) => byDate({ date: a.date, id: a.attempt!.id }, { date: b.date, id: b.attempt!.id }));
    const practices = rows.filter((r) => !r.full).map((r) => r.attempt!);
    const sets = options.practice && (options.retakes || fulls.length === 0) ? combineTest(skill, practices, scores, options.retakes) : [];
    if (options.retakes) {
      fulls.forEach((r) => (r.counted = true));
      combined.push(...sets);
    } else if (fulls.length) {
      fulls[0].counted = true;
    } else {
      combined.push(...sets.slice(0, 1));
    }
  });

  return [...real, ...combined].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

export function scopeBandRows(skill: Study4Skill, attempts: Study4Attempt[], partScores: Study4PartScore[], filter: Study4ChartFilter): BandRow[] {
  const since = filter.range === "all" ? "" : new Date(Date.now() - filter.range * DAY).toISOString().slice(0, 10);
  const dated = buildBandRows(skill, attempts, partScores, filter).filter((r) => r.date >= since);
  if (filter.recent === "all") return dated;
  const kept = dated.filter((r) => r.counted).slice(-filter.recent);
  const keys = new Set(kept.map((r) => r.key));
  const from = kept[0]?.date ?? "";
  return dated.filter((r) => (r.counted ? keys.has(r.key) : r.date >= from));
}
