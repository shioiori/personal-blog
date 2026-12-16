'use client'

import { useTranslations } from 'next-intl'
import { Checkbox } from '@/src/components/ui/Checkbox'
import { RANGES, RECENT, type Study4ChartFilter } from './study4-band'

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label
}: {
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  label: (value: T) => string
}) {
  return (
    <div className="inline-flex rounded-md border p-0.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={`rounded px-2 py-0.5 text-xs ${o === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
        >
          {label(o)}
        </button>
      ))}
    </div>
  )
}

export function Study4Filters({
  value,
  onChange
}: {
  value: Study4ChartFilter
  onChange: (value: Study4ChartFilter) => void
}) {
  const t = useTranslations('English.Study4')
  const set = <K extends keyof Study4ChartFilter>(
    key: K,
    v: Study4ChartFilter[K]
  ) => onChange({ ...value, [key]: v })

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        options={RANGES}
        value={value.range}
        onChange={(v) => set('range', v)}
        label={(v) => (v === 'all' ? t('band.all') : t('band.days', { n: v }))}
      />
      <Segmented
        options={RECENT}
        value={value.recent}
        onChange={(v) => set('recent', v)}
        label={(v) =>
          v === 'all' ? t('band.allTests') : t('band.recent', { n: v })
        }
      />
      {(['practice', 'retakes'] as const).map((key) => (
        <label
          key={key}
          className="flex cursor-pointer items-center gap-1.5 text-xs"
        >
          <Checkbox
            checked={value[key]}
            onCheckedChange={(v) => set(key, v === true)}
          />
          {t(`band.${key}`)}
        </label>
      ))}
    </div>
  )
}
