'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from '@/src/components/ui/Chart'
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/Tabs'
import type {
  Study4Attempt,
  Study4Overview,
  Study4Skill
} from '@/src/declaration/study4'
import { SKILLS, computeStats } from './study4-sheets'
import { Study4BandCard } from './Study4BandCard'

const ROW_HEIGHT = 28

function ChartCard({
  title,
  children
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="rounded-md border p-4">
      <p className="mb-3 text-sm font-semibold">{title}</p>
      {children}
    </div>
  )
}

function HorizontalBars({
  data,
  label,
  unit,
  max
}: {
  data: { name: string; value: number }[]
  label: string
  unit?: string
  max?: number
}) {
  const config = {
    value: { label, color: 'hsl(var(--primary))' }
  } satisfies ChartConfig
  return (
    <ChartContainer
      config={config}
      className="w-full"
      style={{ height: Math.max(120, data.length * ROW_HEIGHT + 24) }}
    >
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 0, right: 24, left: 0, bottom: 0 }}
      >
        <CartesianGrid horizontal={false} strokeDasharray="3 3" />
        <XAxis
          type="number"
          domain={[0, max ?? 'auto']}
          unit={unit}
          tickLine={false}
          axisLine={false}
          fontSize={11}
          allowDecimals={false}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={190}
          tickLine={false}
          axisLine={false}
          fontSize={11}
          interval={0}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="value" fill="var(--color-value)" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ChartContainer>
  )
}

export function Study4Charts({
  data,
  initialSkill,
  onDeleteAttempt
}: {
  data: Study4Overview
  initialSkill: Study4Skill
  onDeleteAttempt: (attempt: Study4Attempt) => void
}) {
  const t = useTranslations('English.Study4')
  const [skill, setSkill] = useState(initialSkill)
  const stats = useMemo(
    () => computeStats(skill, data, data.wrong, t('mistakes.unclassified')),
    [skill, data]
  )
  const partLabel = skill === 'reading' ? 'passageLabel' : 'partLabel'
  const mistakes = stats.mistakes.filter((m) => m.count > 0)
  const partConfig = {
    value: { label: t('stats.wrong'), color: 'hsl(var(--primary))' }
  } satisfies ChartConfig

  return (
    <div className="space-y-4">
      <Tabs value={skill} onValueChange={(v) => setSkill(v as Study4Skill)}>
        <TabsList>
          {SKILLS.map((s) => (
            <TabsTrigger key={s} value={s}>
              {t(s)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="grid gap-4 lg:grid-cols-2">
        <Study4BandCard
          skill={skill}
          attempts={stats.attempts}
          partScores={data.partScores}
          onDeleteAttempt={onDeleteAttempt}
        />
        <ChartCard title={t('stats.byType')}>
          {stats.types.length ? (
            <HorizontalBars
              data={stats.types.map((s) => ({
                name: s.qtype,
                value: 100 - s.accuracy
              }))}
              label={t('stats.wrongRate')}
              unit="%"
              max={100}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{t('stats.noData')}</p>
          )}
        </ChartCard>

        <ChartCard title={t('stats.byMistake')}>
          {mistakes.length ? (
            <HorizontalBars
              data={mistakes.map((m) => ({
                name: m.label,
                value: m.count
              }))}
              label={t('stats.count')}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{t('stats.noData')}</p>
          )}
        </ChartCard>

        <ChartCard
          title={t(skill === 'reading' ? 'stats.byPassage' : 'stats.byPart')}
        >
          {stats.parts.length ? (
            <ChartContainer config={partConfig} className="h-48 w-full">
              <BarChart
                data={stats.parts.map((p) => ({
                  name: t(partLabel, { n: p.part }),
                  value: p.count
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
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="value"
                  fill="var(--color-value)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          ) : (
            <p className="text-sm text-muted-foreground">{t('stats.noData')}</p>
          )}
        </ChartCard>
      </div>
    </div>
  )
}
