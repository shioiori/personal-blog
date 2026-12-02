'use client'

import { useTranslations } from 'next-intl'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/src/components/ui/Select'
import type { Study4Overview } from '@/src/declaration/study4'
import { attemptDate, shortKind, type Study4SheetFilter } from './study4-sheets'

const ALL = '__all'

function FilterSelect({
  value,
  onChange,
  allLabel,
  options
}: {
  value: string | null
  onChange: (value: string | null) => void
  allLabel: string
  options: { value: string; label: string }[]
}) {
  return (
    <Select
      value={value ?? ALL}
      onValueChange={(v) => onChange(v === ALL ? null : v)}
    >
      <SelectTrigger className="h-9 w-full sm:w-64">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function Study4SheetFilters({
  data,
  filter,
  onChange
}: {
  data: Study4Overview
  filter: Study4SheetFilter
  onChange: (filter: Study4SheetFilter) => void
}) {
  const t = useTranslations('English.Study4')
  const attempts = [...data.attempts].sort(
    (a, b) => attemptDate(b).localeCompare(attemptDate(a)) || b.id - a.id
  )
  const qtypes = [...new Set(data.wrong.map((w) => w.qtype))].sort()

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <FilterSelect
        value={filter.attemptId == null ? null : String(filter.attemptId)}
        onChange={(v) =>
          onChange({ ...filter, attemptId: v == null ? null : Number(v) })
        }
        allLabel={t('filters.allTests')}
        options={attempts.map((a) => ({
          value: String(a.id),
          label: `${attemptDate(a)} · ${a.title}${shortKind(a) ? ` · ${shortKind(a)}` : ''}`
        }))}
      />
      <FilterSelect
        value={filter.qtype}
        onChange={(v) => onChange({ ...filter, qtype: v })}
        allLabel={t('filters.allTypes')}
        options={qtypes.map((q) => ({ value: q, label: q }))}
      />
    </div>
  )
}
