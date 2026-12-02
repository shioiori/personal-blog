'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { Button } from '@/src/components/ui/Button'
import { Checkbox } from '@/src/components/ui/Checkbox'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from '@/src/components/ui/Chart'
import type {
  Study4Attempt,
  Study4PartScore,
  Study4Skill
} from '@/src/declaration/study4'
import { shortKind } from './study4-sheets'
import { buildBandRows, roundIeltsBand, type BandRow } from './study4-band'

const RANGES = ['all', 7, 30, 90] as const
const RECENT = [5, 10, 20, 50, 'all'] as const
const KINDS = ['all', 'full', 'practice'] as const
const PAGE_SIZE = 5
const DAY = 24 * 60 * 60 * 1000
const MINUTES_PER_TEST: Record<Study4Skill, number> = {
  reading: 60,
  listening: 40
}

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

export function Study4BandCard({
  skill,
  attempts,
  partScores,
  onDeleteAttempt
}: {
  skill: Study4Skill
  attempts: Study4Attempt[]
  partScores: Study4PartScore[]
  onDeleteAttempt: (attempt: Study4Attempt) => void
}) {
  const t = useTranslations('English.Study4')
  const [range, setRange] = useState<(typeof RANGES)[number]>('all')
  const [recent, setRecent] = useState<(typeof RECENT)[number]>('all')
  const [kind, setKind] = useState<(typeof KINDS)[number]>('all')
  const [page, setPage] = useState(0)
  const [practice, setPractice] = useState(false)
  const [retakes, setRetakes] = useState(true)

  const since =
    range === 'all'
      ? ''
      : new Date(Date.now() - range * DAY).toISOString().slice(0, 10)
  const applyFilters = (rows: BandRow[]) => {
    const inScope = rows.filter(
      (r) => r.date >= since && (kind === 'all' || (kind === 'full') === r.full)
    )
    return recent === 'all' ? inScope : inScope.slice(-recent)
  }
  const filtered = applyFilters(
    buildBandRows(skill, attempts, partScores, { practice, retakes })
  )
  const charted = filtered.filter((r) => r.counted && r.band != null)
  const bands = charted.map((r) => r.band!)
  const formatBand = (v: number | null) => (v == null ? '—' : v.toFixed(1))
  const testCount = applyFilters(
    buildBandRows(skill, attempts, partScores, { practice: true, retakes })
  ).filter((r) => r.counted).length
  const tiles = [
    [
      'avg',
      formatBand(
        bands.length
          ? roundIeltsBand(bands.reduce((a, b) => a + b, 0) / bands.length)
          : null
      )
    ],
    ['max', formatBand(bands.length ? Math.max(...bands) : null)],
    ['min', formatBand(bands.length ? Math.min(...bands) : null)],
    ['minutes', String(testCount * MINUTES_PER_TEST[skill])],
    ['fullCount', String(filtered.filter((r) => r.full && r.counted).length)],
    ['withPractice', String(testCount)]
  ] as const
  const partPrefix = skill === 'reading' ? 'P' : 'R'
  const rowKind = (r: BandRow) =>
    r.combinedParts
      ? t('band.combined', {
          parts: r.combinedParts.map((p) => partPrefix + p).join('+')
        })
      : r.attempt
        ? shortKind(r.attempt)
        : ''
  const newestFirst = [...filtered].reverse()
  const pages = Math.max(1, Math.ceil(newestFirst.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const shown = newestFirst.slice(
    current * PAGE_SIZE,
    (current + 1) * PAGE_SIZE
  )
  const bandConfig = {
    band: { label: t('stats.band'), color: 'hsl(var(--primary))' }
  } satisfies ChartConfig

  const change =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setPage(0)
    }

  return (
    <div className="rounded-md border p-4">
      <p className="mb-3 text-sm font-semibold">{t('stats.bandChart')}</p>
      <div className="mb-3 flex flex-wrap gap-2">
        <Segmented
          options={RANGES}
          value={range}
          onChange={change(setRange)}
          label={(v) =>
            v === 'all' ? t('band.all') : t('band.days', { n: v })
          }
        />
        <Segmented
          options={RECENT}
          value={recent}
          onChange={change(setRecent)}
          label={(v) =>
            v === 'all' ? t('band.allTests') : t('band.recent', { n: v })
          }
        />
        <Segmented
          options={KINDS}
          value={kind}
          onChange={change(setKind)}
          label={(v) => t(`band.kind.${v}`)}
        />
        {(
          [
            ['practice', practice, setPractice],
            ['retakes', retakes, setRetakes]
          ] as const
        ).map(([key, checked, set]) => (
          <label
            key={key}
            className="flex cursor-pointer items-center gap-1.5 text-xs"
          >
            <Checkbox
              checked={checked}
              onCheckedChange={(v) => change(set)(v === true)}
            />
            {t(`band.${key}`)}
          </label>
        ))}
      </div>

      <div className="mb-3 grid grid-cols-3 gap-2">
        {tiles.map(([key, value]) => (
          <div key={key} className="rounded-md bg-muted/50 px-3 py-2">
            <p className="text-xs text-muted-foreground">
              {t(`band.tiles.${key}`)}
            </p>
            <p className="text-lg font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      {charted.length ? (
        <ChartContainer config={bandConfig} className="h-48 w-full">
          <LineChart
            data={charted.map((r) => ({
              name: r.date,
              band: r.band
            }))}
            margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
          >
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={false}
              fontSize={11}
            />
            <YAxis
              domain={[0, 9]}
              ticks={[0, 3, 5, 6, 7, 8, 9]}
              tickLine={false}
              axisLine={false}
              fontSize={11}
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Line
              dataKey="band"
              stroke="var(--color-band)"
              strokeWidth={2}
              dot
              connectNulls
            />
          </LineChart>
        </ChartContainer>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t(filtered.length ? 'band.noBand' : 'stats.noData')}
        </p>
      )}

      {shown.length > 0 && (
        <>
          <ul className="mt-3 divide-y border-t text-sm">
            {shown.map((r) => (
              <li
                key={r.key}
                className={`flex items-center gap-2 py-1.5 ${r.full && !r.counted ? 'opacity-50' : ''}`}
                title={r.full && !r.counted ? t('band.notCounted') : undefined}
              >
                <span className="w-24 shrink-0 tabular-nums text-muted-foreground">
                  {r.date}
                </span>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate hover:underline"
                >
                  {r.title}
                  {rowKind(r) && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      · {rowKind(r)}
                    </span>
                  )}
                </a>
                <span className="shrink-0 tabular-nums">
                  {r.score}/{r.total}
                  {r.band != null && (
                    <strong className="ml-2">{r.band.toFixed(1)}</strong>
                  )}
                </span>
                {r.attempt ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    aria-label={t('deleteAttempt')}
                    title={t('deleteAttempt')}
                    onClick={() => onDeleteAttempt(r.attempt!)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <span className="h-7 w-7 shrink-0" />
                )}
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="mt-2 flex items-center justify-end gap-2 text-sm">
              <Button
                variant="ghost"
                size="sm"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
                {t('band.prev')}
              </Button>
              <span className="tabular-nums text-muted-foreground">
                {t('band.page', { page: current + 1, pages })}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                {t('band.next')}
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
