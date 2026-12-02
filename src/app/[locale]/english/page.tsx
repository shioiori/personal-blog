'use client'

import { WordList } from '@/src/components/english/study/WordList'
import { ImportTab } from '@/src/components/english/study/ImportTab'
import { ReviewTab } from '@/src/components/english/review/ReviewTab'
import { RefreshDataButton } from '@/src/components/english/shared/RefreshDataButton'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@/src/components/ui/Tabs'
import { GapFillTab } from '@/src/components/english/gapfill/GapFillTab'
import { WritingTab } from '@/src/components/english/writing/WritingTab'
import { EssayTab } from '@/src/components/english/essay/EssayTab'
import { ListenTab } from '@/src/components/english/listen/ListenTab'
import { Study4Tab } from '@/src/components/english/study4/Study4Tab'
import { FloatingLookupBox } from '@/src/components/english/lookup/FloatingLookupBox'
import { BookOpen, RotateCcw, Upload, PenLine, NotebookPen, GraduationCap, Headphones, ClipboardCheck } from 'lucide-react'
import { EnglishProvider } from '@/src/context/english'
import { EnglishLookupProvider } from '@/src/context/englishLookup'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { useListenPlayer } from '@/src/context/listenPlayer'

const TABS = ['study', 'listen', 'review', 'writing', 'essay', 'import', 'gacha', 'gapfill', 'results']

export default function Page() {
  const t = useTranslations('English.Tabs')
  const [tab, setTab] = useState('study')

  const { openSignal } = useListenPlayer()
  const seenOpenSignal = useRef(openSignal)

  useEffect(() => {
    const fromHash = window.location.hash.slice(1)
    if (TABS.includes(fromHash)) setTab(fromHash)
  }, [])

  useEffect(() => {
    if (openSignal === seenOpenSignal.current) return
    seenOpenSignal.current = openSignal
    changeTab('listen')
  }, [openSignal])

  function changeTab(value: string) {
    setTab(value)
    window.history.replaceState(null, '', `#${value}`)
  }

  return (
    <EnglishProvider>
      <EnglishLookupProvider>
        <Tabs value={tab} onValueChange={changeTab} className="space-y-6">
          <div className="flex items-center justify-between gap-2 -mx-4 px-4 sm:mx-0 sm:px-0">
            <div className="overflow-x-auto no-scrollbar">
            <TabsList className="w-max sm:w-fit">
              <TabsTrigger value="study" className="flex items-center gap-2 whitespace-nowrap">
                <BookOpen className="h-4 w-4" />
                {t('study')}
              </TabsTrigger>
              <TabsTrigger value="listen" className="flex items-center gap-2 whitespace-nowrap">
                <Headphones className="h-4 w-4" />
                {t('listen')}
              </TabsTrigger>
              <TabsTrigger value="review" className="flex items-center gap-2 whitespace-nowrap">
                <RotateCcw className="h-4 w-4" />
                {t('review')}
              </TabsTrigger>
              <TabsTrigger value="writing" className="flex items-center gap-2 whitespace-nowrap">
                <NotebookPen className="h-4 w-4" />
                {t('writing')}
              </TabsTrigger>
              <TabsTrigger value="essay" className="flex items-center gap-2 whitespace-nowrap">
                <GraduationCap className="h-4 w-4" />
                {t('essay')}
              </TabsTrigger>
              <TabsTrigger value="import" className="flex items-center gap-2 whitespace-nowrap">
                <Upload className="h-4 w-4" />
                {t('import')}
              </TabsTrigger>
              <TabsTrigger value="gapfill" className="flex items-center gap-2 whitespace-nowrap">
                <PenLine className="h-4 w-4" />
                {t('gapfill')}
              </TabsTrigger>
              <TabsTrigger value="results" className="flex items-center gap-2 whitespace-nowrap">
                <ClipboardCheck className="h-4 w-4" />
                {t('results')}
              </TabsTrigger>
            </TabsList>
            </div>
            <RefreshDataButton />
          </div>

          <TabsContent value="study">
            <WordList />
          </TabsContent>

          <TabsContent value="listen">
            <ListenTab />
          </TabsContent>

          <TabsContent value="review">
            <ReviewTab />
          </TabsContent>

          <TabsContent value="writing">
            <WritingTab />
          </TabsContent>

          <TabsContent value="essay">
            <EssayTab />
          </TabsContent>

          <TabsContent value="import">
            <ImportTab />
          </TabsContent>

          <TabsContent value="gapfill">
            <GapFillTab />
          </TabsContent>

          <TabsContent value="results">
            <Study4Tab />
          </TabsContent>
        </Tabs>
        <FloatingLookupBox />
      </EnglishLookupProvider>
    </EnglishProvider>
  )
}
