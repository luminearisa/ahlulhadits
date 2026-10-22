import { useCallback } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useApp } from './store'
import type { Mode } from './types'

/**
 * Delegated click handling for all content rendered through
 * dangerouslySetInnerHTML (hadith markup + modal lists).
 */
export function useLinks() {
  const app = useApp()
  return useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      const t = e.target as HTMLElement

      const rawy = t.closest('.lnk.rawy') as HTMLElement | null
      if (rawy) {
        e.preventDefault()
        void app.openRawyLink(rawy.dataset.link || '', rawy.dataset.name)
        return
      }
      const gharib = t.closest('.lnk.gharib') as HTMLElement | null
      if (gharib) {
        e.preventDefault()
        void app.openGharib(gharib.dataset.link || '', gharib.dataset.sub)
        return
      }
      const ayah = t.closest('.lnk.ayah') as HTMLElement | null
      if (ayah) {
        e.preventDefault()
        void app.openAyah(ayah.dataset.link || '', ayah.textContent || '', ayah.dataset.sura, ayah.dataset.aya)
        return
      }
      const alam = t.closest('.lnk.alam') as HTMLElement | null
      if (alam) {
        e.preventDefault()
        void app.openAlam(alam.dataset.link || '', alam.dataset.name)
        return
      }

      const rawyId = t.closest('[data-rawy-id]') as HTMLElement | null
      if (rawyId) {
        e.preventDefault()
        app.setModal({ type: 'none' })
        void app.openRawyById(Number(rawyId.dataset.rawyId))
        return
      }

      const subj = t.closest('[data-subject-id]') as HTMLElement | null
      if (subj) {
        e.preventDefault()
        void app.openSubject(Number(subj.dataset.subjectId))
        return
      }

      const chapterItem = t.closest('[data-chapter-item]') as HTMLElement | null
      if (chapterItem) {
        e.preventDefault()
        void app.showItem(Number(chapterItem.dataset.chapterItem), app.mode)
        return
      }

      const pageId = t.closest('[data-page-id]') as HTMLElement | null
      if (pageId) {
        e.preventDefault()
        const id = Number(pageId.dataset.pageId)
        app.setModal({ type: 'none' })
        void app.go(id, 'hadith')
        return
      }

      const nav = t.closest('[data-nav-id]') as HTMLElement | null
      if (nav) {
        e.preventDefault()
        const id = Number(nav.dataset.navId)
        const kind = (nav.dataset.navKind === 'service' ? 'service' : 'hadith') as Mode
        app.setModal({ type: 'none' })
        void app.go(id, kind)
      }
    },
    [app],
  )
}
