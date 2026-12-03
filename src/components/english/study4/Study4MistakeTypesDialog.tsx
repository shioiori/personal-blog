'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/src/components/ui/Button'
import { Input } from '@/src/components/ui/Input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/src/components/ui/Dialog'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@/src/components/ui/Tabs'
import type {
  Study4MistakeTypeDef,
  Study4Skill
} from '@/src/declaration/study4'
import { SKILLS } from './study4-sheets'

type DraftItem = { key: string; id?: string; name: string; usage: number }
type Drafts = Record<Study4Skill, DraftItem[]>

const toDrafts = (types: Study4MistakeTypeDef[]): Drafts =>
  Object.fromEntries(
    SKILLS.map((s) => [
      s,
      types
        .filter((m) => m.skill === s)
        .map((m) => ({ key: m.id, id: m.id, name: m.name, usage: m.usage }))
    ])
  ) as Drafts

const payload = (items: DraftItem[]) =>
  items.map((i) => ({ id: i.id, name: i.name.trim() }))

function SkillList({
  items,
  onChange
}: {
  items: DraftItem[]
  onChange: (items: DraftItem[]) => void
}) {
  const t = useTranslations('English.Study4')
  const [newName, setNewName] = useState('')
  const nextKey = useRef(0)

  function update(index: number, name: string) {
    onChange(items.map((item, i) => (i === index ? { ...item, name } : item)))
  }

  function move(index: number, delta: number) {
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(index + delta, 0, item)
    onChange(next)
  }

  function remove(item: DraftItem) {
    if (
      item.usage &&
      !window.confirm(
        t('mistakeTypes.deleteUsed', { name: item.name, count: item.usage })
      )
    )
      return
    onChange(items.filter((i) => i !== item))
  }

  function add() {
    const name = newName.trim()
    if (!name) return
    setNewName('')
    onChange([...items, { key: `new-${nextKey.current++}`, name, usage: 0 }])
  }

  return (
    <div className="space-y-3">
      <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
        {items.map((item, i) => (
          <li key={item.key} className="flex items-center gap-1.5">
            <Input
              value={item.name}
              className="h-8"
              onChange={(e) => update(i, e.target.value)}
            />
            <span
              className="w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground"
              title={t('mistakeTypes.usage')}
            >
              {item.usage}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              aria-label={t('mistakeTypes.up')}
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              disabled={i === items.length - 1}
              onClick={() => move(i, 1)}
              aria-label={t('mistakeTypes.down')}
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={() => remove(item)}
              aria-label={t('mistakeTypes.delete')}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={t('mistakeTypes.newPlaceholder')}
          className="h-9"
        />
        <Button type="submit" variant="outline" disabled={!newName.trim()}>
          <Plus className="mr-1 h-4 w-4" />
          {t('mistakeTypes.add')}
        </Button>
      </form>
    </div>
  )
}

function MistakeTypesEditor({
  mistakeTypes,
  initialSkill,
  onSaved
}: {
  mistakeTypes: Study4MistakeTypeDef[]
  initialSkill: Study4Skill
  onSaved: () => Promise<void>
}) {
  const t = useTranslations('English.Study4')
  const [drafts, setDrafts] = useState<Drafts>(() => toDrafts(mistakeTypes))
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const original = toDrafts(mistakeTypes)
  const changed = SKILLS.filter(
    (s) =>
      JSON.stringify(payload(drafts[s])) !==
      JSON.stringify(payload(original[s]))
  )
  const valid = SKILLS.every((s) => drafts[s].every((i) => i.name.trim()))

  async function save() {
    setSaving(true)
    setFailed(false)
    try {
      const res = await fetch('/api/english/study4/mistake-types', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          Object.fromEntries(changed.map((s) => [s, payload(drafts[s])]))
        )
      })
      if (!res.ok) throw new Error()
      await onSaved()
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Tabs defaultValue={initialSkill} className="space-y-3">
        <TabsList>
          {SKILLS.map((s) => (
            <TabsTrigger key={s} value={s}>
              {t(s)}
            </TabsTrigger>
          ))}
        </TabsList>
        {SKILLS.map((s) => (
          <TabsContent key={s} value={s}>
            <SkillList
              items={drafts[s]}
              onChange={(items) => setDrafts((d) => ({ ...d, [s]: items }))}
            />
          </TabsContent>
        ))}
      </Tabs>
      <DialogFooter className="items-center gap-2">
        {failed && (
          <p className="text-sm text-red-600 dark:text-red-400">
            {t('errors.serverError')}
          </p>
        )}
        <Button
          onClick={() => void save()}
          disabled={saving || !valid || changed.length === 0}
        >
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('mistakeTypes.save')}
        </Button>
      </DialogFooter>
    </>
  )
}

export function Study4MistakeTypesDialog({
  open,
  onOpenChange,
  mistakeTypes,
  initialSkill,
  onChanged
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mistakeTypes: Study4MistakeTypeDef[]
  initialSkill: Study4Skill
  onChanged: () => Promise<void>
}) {
  const t = useTranslations('English.Study4')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('mistakeTypes.title')}</DialogTitle>
          <DialogDescription>{t('mistakeTypes.description')}</DialogDescription>
        </DialogHeader>
        <MistakeTypesEditor
          mistakeTypes={mistakeTypes}
          initialSkill={initialSkill}
          onSaved={async () => {
            await onChanged()
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
