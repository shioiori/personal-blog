"use client";

import "jsuites/dist/jsuites.css";
import "jspreadsheet-ce/dist/jspreadsheet.css";
import "jspreadsheet-ce/dist/jspreadsheet.themes.css";
import "./study4-workbook.css";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type jspreadsheetType from "jspreadsheet-ce";
import type { Study4MistakeType, Study4Overview, Study4Skill } from "@/src/declaration/study4";
import {
  COL,
  SKILLS,
  buildAnswerSheet,
  buildStatsSheet,
  computeStats,
  matchesFilter,
  statsSheetIndex,
  type Study4SheetFilter,
  type Translate,
} from "./study4-sheets";

export type AnswerPatch = { mistakeType?: Study4MistakeType | null; note?: string };

type Worksheet = jspreadsheetType.WorksheetInstance;

const alwaysHidden = (skill: Study4Skill, col: number) => skill === "reading" && col === COL.location;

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
  filter,
  onPatch,
}: {
  data: Study4Overview;
  version: number;
  initialSkill: Study4Skill;
  hiddenColumns: number[];
  filter: Study4SheetFilter;
  onPatch: (id: number, patch: AnswerPatch) => void;
}) {
  const t = useTranslations("English.Study4") as Translate;
  const hostRef = useRef<HTMLDivElement>(null);
  const sheetsRef = useRef<Worksheet[]>([]);
  const appliedHidden = useRef<number[]>([]);
  const activeTab = useRef<{ version: number; index: number } | null>(null);
  const latest = useRef({ data, t, initialSkill, hiddenColumns, filter, onPatch });
  latest.current = { data, t, initialSkill, hiddenColumns, filter, onPatch };
  const filterKey = JSON.stringify(filter);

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
      const { data, t, initialSkill, filter } = latest.current;
      const live = data.wrong.map((w) => ({ ...w }));
      const shown = live.filter((w) => matchesFilter(w, filter));
      const statsBuilt = SKILLS.map((s) => buildStatsSheet(t, s, computeStats(s, data, live, t("mistakes.unclassified"))));
      const skillOfSheet = (instance: Worksheet) => SKILLS.find((_, i) => sheetsRef.current[i] === instance);
      const container = document.createElement("div");
      host.appendChild(container);

      const sheets: Worksheet[] = jspreadsheet(container, {
        tabs: true,
        about: false,
        worksheets: [...SKILLS.map((s) => buildAnswerSheet(t, s, data.attempts, shown, data.mistakeTypes)), ...statsBuilt.map((b) => b.sheet)],
        onchange: (instance, _cell, colIndex, rowIndex, newValue) => {
          const skill = skillOfSheet(instance);
          const col = Number(colIndex);
          if (!skill || (col !== COL.mistake && col !== COL.note)) return;
          const id = Number(instance.getValueFromCoords(COL.id, Number(rowIndex)));
          const answer = live.find((w) => w.id === id);
          if (!answer) return;
          if (col === COL.note) {
            answer.note = String(newValue ?? "");
            latest.current.onPatch(id, { note: answer.note });
          } else {
            answer.mistakeType = (String(newValue ?? "") || null) as Study4MistakeType | null;
            latest.current.onPatch(id, { mistakeType: answer.mistakeType });
            const { mistakes } = computeStats(skill, latest.current.data, live, latest.current.t("mistakes.unclassified"));
            const statsSheet = sheets[statsSheetIndex(skill)];
            const start = statsBuilt[SKILLS.indexOf(skill)].mistakeStart;
            mistakes.forEach((m, i) => statsSheet.setValueFromCoords(1, start + i, m.count, true));
          }
        },
        contextMenu: (instance, _col, _row, _event, items) => (skillOfSheet(instance) ? items : []),
      });
      sheetsRef.current = sheets;
      appliedHidden.current = [];
      applyHidden(latest.current.hiddenColumns);

      const openOnClick = (e: MouseEvent) => {
        const td = (e.target as Element).closest<HTMLTableCellElement>(`td[data-x="${COL.mistake}"]`);
        const sheet = td && sheetsRef.current.slice(0, SKILLS.length).find((s) => s?.table?.contains(td));
        if (!td || !sheet || td.classList.contains("readonly") || sheet.edition || td.dataset.y == null) return;
        sheet.openEditor(td, false, e);
      };
      container.addEventListener("click", openOnClick);

      const keep = activeTab.current?.version === version ? activeTab.current.index : -1;
      sheets[0].openWorksheet(keep >= 0 ? keep : SKILLS.indexOf(initialSkill));

      destroy = () => {
        activeTab.current = { version, index: selectedTabIndex(container) };
        container.removeEventListener("click", openOnClick);
        sheetsRef.current = [];
        jspreadsheet.destroy(container as jspreadsheetType.JspreadsheetInstanceElement, true);
        container.remove();
      };
    });

    return () => {
      cancelled = true;
      destroy();
    };
  }, [version, filterKey]);

  useEffect(() => {
    applyHidden(hiddenColumns);
  }, [hiddenColumns]);

  return <div ref={hostRef} className="study4-workbook overflow-hidden rounded-md border" />;
}
