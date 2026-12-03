"use client";

import { useTranslations } from "next-intl";
import { Columns3 } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Checkbox } from "@/src/components/ui/Checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/Popover";
import { ANSWER_COLUMNS } from "./study4-sheets";

const HIDDEN_KEY = "study4.hiddenColumns.v2";

export function readHiddenColumns(): number[] {
  try {
    const value = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

export function writeHiddenColumns(cols: number[]) {
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(cols));
  } catch {}
}

export function Study4ColumnToggle({ hidden, onToggle }: { hidden: number[]; onToggle: (col: number, visible: boolean) => void }) {
  const t = useTranslations("English.Study4");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" title={t("columnsToggle")}>
          <Columns3 className="h-4 w-4" />
          <span className="ml-2 sm:hidden md:inline">{t("columnsToggle")}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60">
        <ul className="space-y-2">
          {ANSWER_COLUMNS.map((name, i) => (
            <li key={name}>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={!hidden.includes(i + 1)} onCheckedChange={(v) => onToggle(i + 1, v === true)} />
                {t(`columns.${name === "part" ? "passagePart" : name}`)}
              </label>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
