import {
  type Study4AnswerPatch,
  type Study4Attempt,
  type Study4MistakeTypeDef,
  type Study4Overview,
  type Study4Skill,
  type Study4WrongAnswer,
} from "@/src/declaration/study4";
import { canonicalQtypes } from "@/src/lib/qtype-canonical";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export const SKILLS: Study4Skill[] = ["reading", "listening"];

export const ANSWER_COLUMNS = [
  "test",
  "source",
  "date",
  "part",
  "number",
  "qtype",
  "question",
  "yours",
  "correct",
  "location",
  "keywords",
  "mistake",
  "note",
  "excerpt",
  "explanation",
] as const;

export type AnswerColumn = (typeof ANSWER_COLUMNS)[number];

const colIndex = (name: AnswerColumn) => ANSWER_COLUMNS.indexOf(name) + 1;

const MANUAL_FIELD_BY_NAME: Partial<Record<AnswerColumn, keyof Study4AnswerPatch>> = {
  number: "number",
  part: "part",
  qtype: "qtype",
  question: "question",
  yours: "userAnswer",
  correct: "correctAnswer",
  location: "location",
  keywords: "keywords",
  excerpt: "excerpt",
  explanation: "explanation",
};

export const MANUAL_FIELD_BY_COLUMN = new Map(
  Object.entries(MANUAL_FIELD_BY_NAME).map(([name, field]) => [colIndex(name as AnswerColumn), field!]),
);

export const COL = {
  id: 0,
  test: colIndex("test"),
  source: colIndex("source"),
  date: colIndex("date"),
  part: colIndex("part"),
  qtype: colIndex("qtype"),
  location: colIndex("location"),
  mistake: colIndex("mistake"),
  note: colIndex("note"),
};

export const statsSheetIndex = (skill: Study4Skill) => SKILLS.length + SKILLS.indexOf(skill);

const letter = (col: number) => String.fromCharCode(65 + col);
const cellRef = (col: number, row: number) => `${letter(col)}${row + 1}`;
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BOLD = "font-weight:600;";
const HEAD = "font-weight:600;background-color:hsl(var(--muted));";

const LOCKED = {
  filters: false,
  columnSorting: false,
  allowInsertRow: false,
  allowManualInsertRow: false,
  allowInsertColumn: false,
  allowManualInsertColumn: false,
  allowDeleteRow: false,
  allowDeleteColumn: false,
  allowRenameColumn: false,
  allowComments: false,
  columnDrag: false,
  rowDrag: false,
  tableOverflow: true,
  tableWidth: "100%",
  tableHeight: "65vh",
};

export const UNCLASSIFIED = "unclassified";

export const attemptDate = (a: Study4Attempt) => a.takenAt ?? a.importedAt.slice(0, 10);

export const isFullTest = (a: Study4Attempt) => !a.kind || /full/i.test(a.kind);

export const shortKind = (a: Study4Attempt) =>
  a.kind && !isFullTest(a) ? a.kind.replace(/Passage\s*/gi, "P").replace(/Recording\s*/gi, "R") : "";

function sortedWrong(skill: Study4Skill, attempts: Study4Attempt[], wrong: Study4WrongAnswer[]) {
  const order = new Map(
    attempts
      .filter((a) => a.skill === skill)
      .sort((a, b) => attemptDate(b).localeCompare(attemptDate(a)) || b.id - a.id)
      .map((a, i) => [a.id, i]),
  );
  return wrong
    .filter((w) => order.has(w.attemptId))
    .sort((a, b) => order.get(a.attemptId)! - order.get(b.attemptId)! || (a.position ?? 0) - (b.position ?? 0) || a.number - b.number);
}

function mergeRuns(rows: Study4WrongAnswer[], key: (w: Study4WrongAnswer) => string, cols: number[], merges: Record<string, [number, number]>) {
  let start = 0;
  for (let i = 1; i <= rows.length; i++) {
    if (i < rows.length && key(rows[i]) === key(rows[start])) continue;
    if (i - start > 1) cols.forEach((c) => (merges[cellRef(c, start)] = [1, i - start]));
    start = i;
  }
}

export function buildAnswerSheet(
  t: Translate,
  skill: Study4Skill,
  attempts: Study4Attempt[],
  wrong: Study4WrongAnswer[],
  mistakeTypes: Study4MistakeTypeDef[],
) {
  const attemptById = new Map(attempts.map((a) => [a.id, a]));
  const rows = sortedWrong(skill, attempts, wrong);
  const style: Record<string, string> = {};
  const mergeCells: Record<string, [number, number]> = {};

  const data = rows.map((w, i) => {
    const a = attemptById.get(w.attemptId)!;
    style[cellRef(colIndex("yours"), i)] = "color:#dc2626;";
    style[cellRef(colIndex("correct"), i)] = "color:#16a34a;font-weight:600;";
    return [
      w.id,
      `<a href="${escapeHtml(a.url)}" target="_blank" rel="noreferrer">${escapeHtml(a.title)}</a>${
        shortKind(a) ? `<div style="font-size:11px;opacity:.7">${escapeHtml(shortKind(a))}</div>` : ""
      }`,
      a.manual ? a.sourceLabel : t(`sources.${a.source}`),
      a.takenAt ?? "",
      t(skill === "reading" ? "passageLabel" : "partLabel", { n: w.part }),
      w.number > 0 ? w.number : "",
      w.qtype,
      w.question,
      w.userAnswer || (a.manual ? "" : "—"),
      w.correctAnswer,
      w.location,
      w.keywords.map((k) => (k.passage ? `${k.question} ⇒ ${k.passage}` : k.question)).join("\n"),
      w.mistakeType ?? "",
      w.note,
      w.excerpt,
      w.explanation,
    ];
  });

  const rowAttempts = rows.map((w) => attemptById.get(w.attemptId)!);
  mergeRuns(rows, (w) => String(w.attemptId), [COL.test, COL.source, COL.date], mergeCells);
  mergeRuns(rows, (w) => (attemptById.get(w.attemptId)!.manual ? `id:${w.id}` : `${w.attemptId}:${w.part}`), [COL.part], mergeCells);

  const ro = { readOnly: true };
  const empty = data.length === 0;
  const widths: Record<AnswerColumn, number> = {
    test: 220, source: 80, date: 95, part: 90, number: 50, qtype: 190, question: 280, yours: 130, correct: 130,
    location: 130, keywords: 300, mistake: 210, note: 260, excerpt: 380, explanation: 420,
  };

  const sheet = {
    worksheetName: t(skill),
    data: empty ? [["", t("emptySheet")]] : data,
    style,
    mergeCells,
    editable: !empty,
    columns: [
      { type: "hidden" as const, title: "id" },
      ...ANSWER_COLUMNS.map((name) => {
        const base = { title: t(`columns.${name === "part" && skill === "reading" ? "passage" : name}`), width: widths[name], wordWrap: true };
        if (name === "mistake") {
          return {
            ...base,
            type: "dropdown" as const,
            source: mistakeTypes.filter((m) => m.skill === skill).map((m) => ({ id: m.id, name: m.name })),
          };
        }
        if (name === "qtype" && !empty) {
          const known = canonicalQtypes(skill);
          const extra = [...new Set(rows.map((w) => w.qtype).filter((q) => q && !known.includes(q)))];
          return { ...base, type: "dropdown" as const, source: [...known, ...extra], autocomplete: true };
        }
        if (name === "location" && skill === "reading") return { ...base, type: "hidden" as const };
        if (empty) return { ...base, ...ro };
        return {
          ...base,
          ...(name === "note" || name === "source" || MANUAL_FIELD_BY_NAME[name] ? {} : ro),
          ...(name === "test" ? { type: "html" as const } : {}),
          ...(["source", "date", "part", "number"].includes(name) ? { align: "center" as const } : {}),
        };
      }),
    ],
    ...LOCKED,
  };
  return { sheet, rowAttempts };
}

export function computeStats(
  skill: Study4Skill,
  data: Pick<Study4Overview, "attempts" | "typeStats" | "mistakeTypes">,
  wrong: Study4WrongAnswer[],
  unclassifiedLabel: string,
  scope?: Set<number>,
) {
  const attempts = data.attempts
    .filter((a) => a.skill === skill && (!scope || scope.has(a.id)))
    .sort((a, b) => attemptDate(a).localeCompare(attemptDate(b)) || a.id - b.id);
  const ids = new Set(attempts.map((a) => a.id));
  const typedIds = new Set(attempts.filter((a) => !a.manual).map((a) => a.id));
  const skillWrong = wrong.filter((w) => ids.has(w.attemptId));

  const byType = new Map<string, { total: number; wrong: number }>();
  data.typeStats
    .filter((s) => typedIds.has(s.attemptId))
    .forEach((s) => {
      const acc = byType.get(s.qtype) ?? { total: 0, wrong: 0 };
      byType.set(s.qtype, { total: acc.total + s.total, wrong: acc.wrong + s.wrong });
    });
  const types = [...byType.entries()]
    .map(([qtype, s]) => ({ qtype, correct: s.total - s.wrong, wrong: s.wrong, total: s.total, accuracy: s.total ? Math.round(((s.total - s.wrong) / s.total) * 100) : 0 }))
    .sort((a, b) => a.accuracy - b.accuracy);

  const known = data.mistakeTypes.filter((m) => m.skill === skill);
  const knownIds = new Set(known.map((m) => m.id));
  const mistakes = [
    ...known.map((m) => ({ key: m.id, label: m.name, count: skillWrong.filter((w) => w.mistakeType === m.id).length })),
    { key: UNCLASSIFIED, label: unclassifiedLabel, count: skillWrong.filter((w) => !w.mistakeType || !knownIds.has(w.mistakeType)).length },
  ];

  const partCounts = new Map<number, number>();
  skillWrong.forEach((w) => partCounts.set(w.part, (partCounts.get(w.part) ?? 0) + 1));
  const parts = [...partCounts.entries()].sort((a, b) => a[0] - b[0]).map(([part, count]) => ({ part, count }));

  return { attempts, types, mistakes, parts };
}

export type Study4Stats = ReturnType<typeof computeStats>;

export function buildStatsSheet(t: Translate, skill: Study4Skill, stats: Study4Stats) {
  const rows: (string | number)[][] = [];
  const style: Record<string, string> = {};
  const title = (text: string) => {
    style[cellRef(0, rows.length)] = `${BOLD}font-size:14px;`;
    rows.push([text]);
  };
  const header = (cells: string[]) => {
    cells.forEach((_, c) => (style[cellRef(c, rows.length)] = HEAD));
    rows.push(cells);
  };
  const noData = (empty: boolean) => empty && rows.push([t("stats.noData")]);

  title(t("stats.byType"));
  header([t("columns.qtype"), t("stats.correct"), t("stats.wrong"), t("stats.total"), t("stats.accuracy")]);
  noData(!stats.types.length);
  stats.types.forEach((s) => rows.push([s.qtype, s.correct, s.wrong, s.total, `${s.accuracy}%`]));
  rows.push([]);

  title(t("stats.byMistake"));
  header([t("columns.mistake"), t("stats.count")]);
  const mistakeStart = rows.length;
  stats.mistakes.forEach((m) => rows.push([m.label, m.count]));
  rows.push([]);

  title(t("stats.byTest"));
  header([t("columns.date"), t("columns.test"), t("stats.kind"), t("stats.score"), t("stats.band"), t("stats.duration")]);
  noData(!stats.attempts.length);
  stats.attempts.forEach((a) => {
    rows.push([a.takenAt ?? "", a.title, a.kind ?? "", `${a.score}/${a.total}`, a.band != null ? a.band.toFixed(1) : "", a.duration ?? ""]);
  });
  rows.push([]);

  title(t(skill === "reading" ? "stats.byPassage" : "stats.byPart"));
  header([t(skill === "reading" ? "columns.passage" : "columns.part"), t("stats.wrong")]);
  noData(!stats.parts.length);
  stats.parts.forEach((p) => rows.push([t(skill === "reading" ? "passageLabel" : "partLabel", { n: p.part }), p.count]));

  return {
    sheet: {
      worksheetName: t(`stats.sheet.${skill}`),
      data: rows,
      style,
      minDimensions: [6, rows.length] as [number, number],
      columns: [300, 300, 200, 110, 110, 110].map((width) => ({ width, readOnly: true, wordWrap: true })),
      editable: false,
      ...LOCKED,
    },
    mistakeStart,
  };
}
