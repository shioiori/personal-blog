'use client'

import { useTranslations } from 'next-intl'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/src/components/ui/Select'
import { STUDY4_SOURCES } from '@/src/declaration/study4'
import { KIND_FILTERS, SOURCE_LABELS, type Study4ViewFilter } from './study4-sheets'

function FilterSelect<T extends string>({
  value,
  onChange,
  options
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger className="h-9 w-full sm:w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function Study4ViewFilters({
  filter,
  onChange
}: {
  filter: Study4ViewFilter
  onChange: (filter: Study4ViewFilter) => void
}) {
  const t = useTranslations('English.Study4')
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <FilterSelect
        value={filter.source}
        onChange={(source) => onChange({ ...filter, source })}
        options={[
          { value: 'all', label: t('filters.allSources') },
          ...STUDY4_SOURCES.map((s) => ({ value: s, label: SOURCE_LABELS[s] }))
        ]}
      />
      <FilterSelect
        value={filter.kind}
        onChange={(kind) => onChange({ ...filter, kind })}
        options={KIND_FILTERS.map((k) => ({ value: k, label: t(`filters.kind.${k}`) }))}
      />
    </div>
  )
}
