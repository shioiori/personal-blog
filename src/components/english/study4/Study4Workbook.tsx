"use client";

import "jsuites/dist/jsuites.css";
import "jspreadsheet-ce/dist/jspreadsheet.css";
import "jspreadsheet-ce/dist/jspreadsheet.themes.css";
import "./study4-workbook.css";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type jspreadsheetType from "jspreadsheet-ce";
import type { Study4AnswerPatch, Study4Attempt, Study4MistakeType, Study4Overview, Study4PatchHandler, Study4Skill, Study4WrongAnswer } from "@/src/declaration/study4";
import {
  COL,
  MANUAL_FIELD_BY_COLUMN,
  SKILLS,
  buildAnswerSheet,
  buildStatsSheet,
  computeStats,
  statsSheetIndex,
  type Translate,
} from "./study4-sheets";

type Worksheet = jspreadsheetType.WorksheetInstance;

function parseManualField(field: keyof Study4AnswerPatch, value: string): Study4AnswerPatch | null {
  if (field === "number" || field === "part") {
    const n = Number(value.match(/\d+/)?.[0]);
    return n > 0 ? { [field]: n } : null;
  }
  if (field === "keywords") {
    return {
      keywords: value
        .split("\n")
        .map((line) => {
          const [question, ...passage] = line.split(/⇒|=>/);
          return { question: question.trim(), passage: passage.join("⇒").trim() };
        })
        .filter((k) => k.question || k.passage),
    };
  }
  return { [field]: value === "—" ? "" : value };
}

const alwaysHidden = (skill: Study4Skill, col: number) => skill === "reading" && col === COL.location;

/** Cells a paste starting at (x, y) would write to, mirroring jspreadsheet: hidden rows/columns are skipped. null = paste would grow the table. */
function pasteTargets(sheet: Worksheet, x: number, y: number, rows: number, cols: number) {
  const pick = (start: number, count: number, total: number, hidden: (i: number) => boolean) => {
    const out: number[] = [];
    for (let i = start; out.length < count; i++) {
      if (i >= total) return null;
      if (!hidden(i)) out.push(i);
    }
    return out;
  };
  const xs = pick(x, cols, sheet.headers.length, (i) => sheet.headers[i].style.display === "none");
  const ys = pick(y, rows, sheet.rows.length, (i) => sheet.rows[i].element.style.display === "none");
  return xs && ys ? { xs, ys } : null;
}

const isLocked = (sheet: Worksheet, x: number, y: number) =>
  sheet.isReadOnly(x, y) || !!sheet.getCellFromCoords(x, y)?.classList.contains("readonly");

type DropdownItem = string | { id: string | number; name: string };

/** Maps a pasted dropdown value (id or display name, any case) to its stored id; undefined = not in the list. */
function dropdownId(sheet: Worksheet, x: number, value: string) {
  const source = (sheet.options.columns?.[x] as { source?: DropdownItem[] } | undefined)?.source ?? [];
  const v = value.trim().toLowerCase();
  for (const item of source) {
    const { id, name } = typeof item === "object" ? item : { id: item, name: item };
    if (String(id).toLowerCase() === v || name.toLowerCase() === v) return String(id);
  }
  return undefined;
}

function selectedTabIndex(root: Element) {
  const headers = root.querySelector(".jtabs-headers");
  if (!headers) return -1;
  return [...headers.children].filter((el) => !el.classList.contains("jtabs-border")).findIndex((el) => el.classList.contains("jtabs-selected"));
}

export function Study4Workbook({
  data,
  version,
  initialSkill,
  hiddenColumns,
  onPatch,
  onEditTest,
  onReorder,
  onError,
}: {
  data: Study4Overview;
  version: number;
  initialSkill: Study4Skill;
  hiddenColumns: number[];
  onPatch: Study4PatchHandler;
  onEditTest: (attempt: Study4Attempt) => void;
  onReorder: (attemptId: number, ids: number[]) => void;
  onError: (message: string | null) => void;
}) {
  const t = useTranslations("English.Study4") as Translate;
  const hostRef = useRef<HTMLDivElement>(null);
  const sheetsRef = useRef<Worksheet[]>([]);
  const appliedHidden = useRef<number[]>([]);
  const activeTab = useRef<number | null>(null);
  const latest = useRef({ data, t, initialSkill, hiddenColumns, onPatch, onEditTest, onReorder, onError });
  latest.current = { data, t, initialSkill, hiddenColumns, onPatch, onEditTest, onReorder, onError };

  function applyHidden(next: number[]) {
    const prev = appliedHidden.current;
    SKILLS.forEach((skill, i) => {
      const sheet = sheetsRef.current[i];
      if (!sheet) return;
      next.filter((c) => !prev.includes(c)).forEach((c) => sheet.hideColumn(c));
      prev.filter((c) => !next.includes(c) && !alwaysHidden(skill, c)).forEach((c) => sheet.showColumn(c));
    });
    appliedHidden.current = next;
  }

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let destroy = () => {};

    void import("jspreadsheet-ce").then(({ default: jspreadsheet }) => {
      if (cancelled) return;
      const { data, t, initialSkill } = latest.current;
      const live = data.wrong.map((w) => ({ ...w }));
      const answerBuilt = SKILLS.map((s) => buildAnswerSheet(t, s, data.attempts, live, data.mistakeTypes));
      const statsBuilt = SKILLS.map((s) => buildStatsSheet(t, s, computeStats(s, data, live, t("mistakes.unclassified"))));
      const skillOfSheet = (instance: Worksheet) => SKILLS.find((_, i) => sheetsRef.current[i] === instance);
      const container = document.createElement("div");
      host.appendChild(container);

      const sheets: Worksheet[] = jspreadsheet(container, {
        tabs: true,
        about: false,
        worksheets: [...answerBuilt.map((b) => b.sheet), ...statsBuilt.map((b) => b.sheet)],
        onchange: (instance, _cell, colIndex, rowIndex, newValue) => {
          const skill = skillOfSheet(instance);
          const col = Number(colIndex);
          const field = MANUAL_FIELD_BY_COLUMN.get(col);
          const row = Number(rowIndex);
          if (skill && col === COL.source) {
            const attempt = answerBuilt[SKILLS.indexOf(skill)].rowAttempts[row];
            if (attempt?.manual) latest.current.onPatch("attempts", attempt.id, { sourceLabel: String(newValue ?? "").trim() });
            return;
          }
          if (!skill || (!field && col !== COL.mistake && col !== COL.note)) return;
          const id = Number(instance.getValueFromCoords(COL.id, row));
          const answer = live.find((w) => w.id === id);
          if (!answer) return;
          if (field) {
            const patch = parseManualField(field, String(newValue ?? ""));
            if (!patch) return;
            Object.assign(answer, patch as Partial<Study4WrongAnswer>);
            latest.current.onPatch("answers", id, patch);
            if (field === "part") {
              instance.parent.ignoreEvents = true;
              instance.setValueFromCoords(col, row, latest.current.t(skill === "reading" ? "passageLabel" : "partLabel", { n: answer.part }), true);
              instance.parent.ignoreEvents = false;
            }
          } else if (col === COL.note) {
            answer.note = String(newValue ?? "");
            latest.current.onPatch("answers", id, { note: answer.note });
          } else {
            answer.mistakeType = (String(newValue ?? "") || null) as Study4MistakeType | null;
            latest.current.onPatch("answers", id, { mistakeType: answer.mistakeType });
            const { mistakes } = computeStats(skill, latest.current.data, live, latest.current.t("mistakes.unclassified"));
            const statsSheet = sheets[statsSheetIndex(skill)];
            const start = statsBuilt[SKILLS.indexOf(skill)].mistakeStart;
            mistakes.forEach((m, i) => statsSheet.setValueFromCoords(1, start + i, m.count, true));
          }
        },
        onbeforepaste: (instance, copied, colIndex, rowIndex) => {
          const { onError, t } = latest.current;
          const targets = skillOfSheet(instance) && copied.length
            ? pasteTargets(instance, Number(colIndex), Number(rowIndex), copied.length, Math.max(...copied.map((r) => r.length)))
            : null;
          if (!targets || targets.ys.some((y) => targets.xs.some((x) => isLocked(instance, x, y)))) {
            onError(t("errors.pasteReadOnly"));
            return false;
          }
          const values = copied.map((row) => row.map((c) => String(c.value ?? "")));
          for (const [r, y] of targets.ys.entries()) {
            for (const [c, x] of targets.xs.entries()) {
              if ((x !== COL.qtype && x !== COL.mistake) || values[r][c] === undefined) continue;
              const raw = values[r][c].trim();
              if (!raw && x === COL.mistake) continue;
              const id = raw ? dropdownId(instance, x, raw) : undefined;
              if (id === undefined) {
                onError(raw ? t("errors.pasteInvalidOption", { value: raw }) : t("errors.pasteEmptyOption"));
                return false;
              }
              values[r][c] = id;
            }
          }
          onError(null);
          return values as unknown as string;
        },
        contextMenu: (instance, _col, _row, _event, items) => (skillOfSheet(instance) ? items : []),
        onload: (instance) => {
          if (cancelled) return;
          sheetsRef.current = instance.worksheets;
          answerBuilt.forEach(({ rowAttempts }, i) => {
            const sheet = instance.worksheets[i];
            rowAttempts.forEach((attempt, y) => {
              if (attempt.manual) {
                sheet.getCellFromCoords(COL.test, y)?.classList.add("study4-editable");
                sheet.table.querySelector(`td.jss_row[data-y="${y}"]`)?.classList.add("study4-row-draggable");
              } else [COL.source, ...MANUAL_FIELD_BY_COLUMN.keys()].forEach((x) => sheet.setReadOnly(sheet.getCellFromCoords(x, y), true));
            });
          });
          appliedHidden.current = [];
          applyHidden(latest.current.hiddenColumns);
        },
      });

      const openOnClick = (e: MouseEvent) => {
        const td = (e.target as Element).closest<HTMLTableCellElement>(`td[data-x="${COL.mistake}"]`);
        const sheet = td && sheetsRef.current.slice(0, SKILLS.length).find((s) => s?.table?.contains(td));
        if (!td || !sheet || td.classList.contains("readonly") || sheet.edition || td.dataset.y == null) return;
        sheet.openEditor(td, false, e);
      };
      container.addEventListener("click", openOnClick);

      const hitAt = (e: MouseEvent, selector: string) => {
        const td = (e.target as Element).closest<HTMLTableCellElement>(selector);
        const index = td ? sheetsRef.current.slice(0, SKILLS.length).findIndex((s) => s?.table?.contains(td)) : -1;
        const y = td?.dataset.y != null ? Number(td.dataset.y) : -1;
        return { index, y, attempt: index >= 0 && y >= 0 ? answerBuilt[index].rowAttempts[y] : undefined };
      };

      const editTestOnDblClick = (e: MouseEvent) => {
        const { attempt } = hitAt(e, `td[data-x="${COL.test}"]`);
        if (!attempt?.manual) return;
        e.preventDefault();
        latest.current.onEditTest(latest.current.data.attempts.find((a) => a.id === attempt.id) ?? attempt);
      };
      container.addEventListener("dblclick", editTestOnDblClick);

      let drag: { index: number; attemptId: number; from: number; to: number; row: Element | null } | null = null;
      const startDrag = (e: MouseEvent) => {
        if (e.button !== 0) return;
        const { index, y, attempt } = hitAt(e, "td.jss_row");
        if (!attempt?.manual) return;
        e.preventDefault();
        e.stopPropagation();
        drag = { index, attemptId: attempt.id, from: y, to: y, row: null };
        container.classList.add("study4-dragging");
      };
      const overDrag = (e: MouseEvent) => {
        if (!drag) return;
        const { index, y, attempt } = hitAt(e, "td[data-y]");
        if (index !== drag.index || attempt?.id !== drag.attemptId) return;
        drag.to = y;
        drag.row?.classList.remove("study4-drop-target");
        drag.row = (e.target as Element).closest("tr");
        drag.row?.classList.add("study4-drop-target");
      };
      const endDrag = () => {
        if (!drag) return;
        const { index, attemptId, from, to, row } = drag;
        drag = null;
        row?.classList.remove("study4-drop-target");
        container.classList.remove("study4-dragging");
        if (from === to) return;
        const ys = answerBuilt[index].rowAttempts.flatMap((a, y) => (a.id === attemptId ? [y] : []));
        const ids = ys.map((y) => Number(sheetsRef.current[index].getValueFromCoords(COL.id, y)));
        ids.splice(to - ys[0], 0, ...ids.splice(from - ys[0], 1));
        latest.current.onReorder(attemptId, ids);
      };
      container.addEventListener("mousedown", startDrag, true);
      container.addEventListener("mouseover", overDrag);
      document.addEventListener("mouseup", endDrag);

      sheets[0].openWorksheet(activeTab.current ?? SKILLS.indexOf(initialSkill));

      destroy = () => {
        const index = selectedTabIndex(container);
        if (index >= 0) activeTab.current = index;
        container.removeEventListener("click", openOnClick);
        container.removeEventListener("dblclick", editTestOnDblClick);
        container.removeEventListener("mousedown", startDrag, true);
        container.removeEventListener("mouseover", overDrag);
        document.removeEventListener("mouseup", endDrag);
        sheetsRef.current = [];
        jspreadsheet.destroy(container as jspreadsheetType.JspreadsheetInstanceElement, true);
        container.remove();
      };
    });

    return () => {
      cancelled = true;
      destroy();
    };
  }, [version]);

  useEffect(() => {
    applyHidden(hiddenColumns);
  }, [hiddenColumns]);

  return <div ref={hostRef} className="study4-workbook overflow-hidden rounded-md border" />;
}
