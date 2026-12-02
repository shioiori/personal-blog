'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/src/components/ui/Button'
import { Input } from '@/src/components/ui/Input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/src/components/ui/Dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/Tabs'
import type {
  Study4MistakeTypeDef,
  Study4Skill
} from '@/src/declaration/study4'
import { SKILLS } from './study4-sheets'

const API = '/api/english/study4/mistake-types'

const send = (url: string, method: string, body?: unknown) =>
  fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })

function NameInput({
  value,
  onSave
}: {
  value: string
  onSave: (name: string) => void
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <Input
      value={draft}
      className="h-8"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const name = draft.trim()
        if (!name) setDraft(value)
        else if (name !== value) onSave(name)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
    />
  )
}

function SkillList({
  skill,
  types,
  onChanged
}: {
  skill: Study4Skill
  types: Study4MistakeTypeDef[]
  onChanged: () => Promise<void>
}) {
  const t = useTranslations('English.Study4')
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<Response>) {
    setBusy(true)
    try {
      await action()
      await onChanged()
    } finally {
      setBusy(false)
    }
  }

  function move(index: number, delta: number) {
    const ids = types.map((m) => m.id)
    const [id] = ids.splice(index, 1)
    ids.splice(index + delta, 0, id)
    void run(() => send(`${API}/order`, 'PUT', { skill, ids }))
  }

  function remove(type: Study4MistakeTypeDef) {
    const message = type.usage
      ? t('mistakeTypes.deleteUsed', { name: type.name, count: type.usage })
      : t('mistakeTypes.deleteConfirm', { name: type.name })
    if (!window.confirm(message)) return
    void run(() =>
      send(`${API}/${encodeURIComponent(type.id)}?skill=${skill}`, 'DELETE')
    )
  }

  function add() {
    const name = newName.trim()
    if (!name) return
    setNewName('')
    void run(() => send(API, 'POST', { skill, name }))
  }

  return (
    <div className="space-y-3">
      <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
        {types.map((type, i) => (
          <li key={type.id} className="flex items-center gap-1.5">
            <NameInput
              value={type.name}
              onSave={(name) =>
                void run(() =>
                  send(`${API}/${encodeURIComponent(type.id)}`, 'PATCH', {
                    skill,
                    name
                  })
                )
              }
            />
            <span
              className="w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground"
              title={t('mistakeTypes.usage')}
            >
              {type.usage}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              disabled={busy || i === 0}
              onClick={() => move(i, -1)}
              aria-label={t('mistakeTypes.up')}
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              disabled={busy || i === types.length - 1}
              onClick={() => move(i, 1)}
              aria-label={t('mistakeTypes.down')}
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              disabled={busy}
              onClick={() => remove(type)}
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
        <Button type="submit" disabled={busy || !newName.trim()}>
          <Plus className="mr-1 h-4 w-4" />
          {t('mistakeTypes.add')}
        </Button>
      </form>
    </div>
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
                skill={s}
                types={mistakeTypes.filter((m) => m.skill === s)}
                onChanged={onChanged}
              />
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
