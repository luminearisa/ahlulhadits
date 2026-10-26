import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { apiGet, apiPost, apiPut, qs } from './api'
import { plainText, renderMarkup, stripDiacritics } from './render'
import { useAuth } from './auth'
import type {
  Bookmark, BookRow, Chapter, HadithServices, Item, Kind, Mode, Rawy, ServiceRowLite, Source, TreeRow,
} from './types'

/** True when a `/hadith/:id/services` payload actually carries service rows.
 *  Used so the bottom takhrij dock only appears when there is something to
 *  show, even for chapter (non-leaf) nodes that hold the hadith themselves. */
function hasServiceData(d: HadithServices | null | undefined): boolean {
  if (!d) return false
  return Boolean(
    d.parallels?.length ||
      d.judgments?.length ||
      d.isnads?.length ||
      d.subjects?.length ||
      d.comparisons?.length ||
      d.shawahedItems?.length ||
      d.compound?.length ||
      d.takhrijBooks?.length ||
      (d.groups || []).some((g) => g.items?.length),
  )
}

export type Modal =
  | { type: 'none' }
  | { type: 'info'; title: string; html: string }
  | { type: 'page'; title: string; html: string; raw: unknown }
  | { type: 'search'; initial?: string }
  | { type: 'compare' }
  | { type: 'rawysearch' }
  | { type: 'library'; tab?: 'bookmarks' | 'notes' | 'history' }
  | { type: 'auth' }
  | { type: 'settings' }

export interface ChapterItem {
  id: number
  html: string
}

interface AppCtx {
  mode: Mode
  source: Source
  setSource: (s: Source) => void
  /** Page id the Shamela corpus should open (set when navigating from a
   *  saved bookmark); `null` when there is nothing pending. */
  shamelaPage: string | null
  openShamelaPage: (id: string | null) => void
  books: BookRow[]
  book: BookRow | null
  current: (Item & { kind: Mode; isChapter?: boolean }) | Chapter | null
  pageHtml: string
  chapterHtml: string
  chapterCount: number
  head: string
  status: string
  pageIndicator: string
  loading: boolean
  showDiac: boolean
  showNum: boolean
  showPage: boolean
  showComments: boolean
  zoom: number
  services: HadithServices | null
  serviceTab: string
  dockOpen: boolean
  modal: Modal
  toast: string
  setModal: (m: Modal) => void
  setToast: (t: string) => void
  setShowDiac: (v: boolean) => void
  setShowNum: (v: boolean) => void
  setShowPage: (v: boolean) => void
  setShowComments: (v: boolean) => void
  setZoom: (v: number) => void
  switchMode: (m: Mode) => Promise<void>
  showItem: (id: number, mode?: Mode) => Promise<void>
  showChapter: (id: number, mode?: Mode) => Promise<void>
  go: (id: number, mode?: Mode) => Promise<void>
  setServiceTab: (k: string) => void
  setDockOpen: (v: boolean) => void
  loadServices: (id: number) => Promise<void>
  renderContent: (raw: string) => string
  bookTitleOf: (id: number) => string
  openRawyById: (id: number) => Promise<void>
  openRawyLink: (link: string, name?: string) => Promise<void>
  openGharib: (link: string, sub?: string) => Promise<void>
  openAyah: (id: string, text?: string, sura?: string, aya?: string) => Promise<void>
  openAlam: (id: string, name?: string) => Promise<void>
  openSubject: (id: number) => Promise<void>
  openPageView: () => Promise<void>
  openEdition: () => Promise<void>
  openStats: () => Promise<void>
  openDefinitions: () => Promise<void>
  info: (title: string, html: string) => void
  /** Set of bookmarked items keyed `${kind}:${item_id}`. */
  bookmarks: Record<string, boolean>
  isBookmarked: (kind: Kind, id: number) => boolean
  loadBookmarks: () => Promise<void>
}

const Ctx = createContext<AppCtx | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [mode, setMode] = useState<Mode>('hadith')
  const [source, setSource] = useState<Source>('sunan')
  const [shamelaPage, setShamelaPage] = useState<string | null>(null)
  const [cache, setCache] = useState<{ hadith: BookRow[] | null; service: BookRow[] | null }>({
    hadith: null,
    service: null,
  })
  const [book, setBook] = useState<BookRow | null>(null)
  const [current, setCurrent] = useState<AppCtx['current']>(null)
  const [pageHtml, setPageHtml] = useState('')
  const [chapterHtml, setChapterHtml] = useState('')
  const [chapterCount, setChapterCount] = useState(0)
  const [head, setHead] = useState('جامع السنة النبوية')
  const [status, setStatus] = useState('جاهز')
  const [pageIndicator, setPageIndicator] = useState('—')
  const [loading, setLoading] = useState(false)
  const [showDiac, setShowDiac] = useState(true)
  const [showNum, setShowNum] = useState(true)
  const [showPage, setShowPage] = useState(true)
  const [showComments, setShowComments] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [services, setServices] = useState<HadithServices | null>(null)
  const [serviceTab, setServiceTabState] = useState('')
  const [dockOpen, setDockOpen] = useState(false)
  const [modal, setModal] = useState<Modal>({ type: 'none' })
  const [toast, setToast] = useState('')
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({})

  // Load the user's bookmark set (used by the toolbar star and the ★ markers
  // in the chapter list / tree).
  const loadBookmarks = useCallback(async () => {
    if (!user) {
      setBookmarks({})
      return
    }
    try {
      const d = await apiGet<{ bookmarks: Bookmark[] }>('/api/me/bookmarks')
      const m: Record<string, boolean> = {}
      for (const b of d.bookmarks || []) m[`${b.kind}:${b.item_id}`] = true
      setBookmarks(m)
    } catch {
      /* ignore */
    }
  }, [user])

  const isBookmarked = useCallback(
    (kind: Kind, id: number) => !!bookmarks[`${kind}:${id}`],
    [bookmarks],
  )

  useEffect(() => {
    void loadBookmarks()
  }, [loadBookmarks])

  // Open a Shamela page from elsewhere (e.g. a saved bookmark): switch the
  // active source and hand the page id to the Shamela pane to consume.
  const openShamelaPage = useCallback((id: string | null) => {
    setShamelaPage(id)
    if (id) setSource('shamela')
  }, [])

  const books = mode === 'service' ? cache.service : cache.hadith
  const booksRef = useRef<BookRow[] | null>(null)
  booksRef.current = books

  // Navigation guards:
  // - navKey dedupes a navigation that targets the item already shown/loading.
  // - navToken makes only the latest in-flight request win, so a slow response
  //   from an earlier click can never overwrite the current one.
  const navKey = useRef('')
  const navToken = useRef(0)

  // Update the address bar WITHOUT dispatching a hashchange/popstate event.
  // Assigning `window.location.hash` used to re-trigger navigation (the page
  // would open, jump back, open again...); pushState avoids that loop and
  // still keeps history for the Back/Forward buttons.
  const syncUrl = useCallback((hash: string) => {
    if (window.location.hash === hash) return
    try {
      window.history.pushState(null, '', hash)
    } catch {
      window.location.hash = hash
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(t)
  }, [toast])

  const renderContent = useCallback((raw: string) => renderMarkup(raw || '', { diac: showDiac }), [showDiac])

  const loadBooks = useCallback(
    async (m: Mode): Promise<BookRow[]> => {
      const existing = m === 'service' ? cache.service : cache.hadith
      if (existing) return existing
      const list = await apiGet<BookRow[]>(m === 'service' ? '/api/corpus/services' : '/api/corpus/books')
      setCache((c) => ({ ...c, [m]: list }))
      return list
    },
    [cache],
  )

  const switchMode = useCallback(
    async (m: Mode) => {
      setMode(m)
      await loadBooks(m)
    },
    [loadBooks],
  )

  const bookTitleOf = useCallback((id: number) => {
    const list = booksRef.current || []
    return list.find((x) => Number(x.id) === Number(id))?.title || `كتاب ${id}`
  }, [])

  const showItem = useCallback(
    async (id: number, m?: Mode) => {
      const useMode = m || mode
      const key = `${useMode}:${id}:item`
      if (navKey.current === key) return
      navKey.current = key
      const token = ++navToken.current
      setLoading(true)
      setStatus('جارٍ التحميل…')
      try {
        const url = useMode === 'service' ? `/api/corpus/service/item/${id}` : `/api/corpus/item/${id}`
        const it = await apiGet<Item>(url)
        if (token !== navToken.current) return
        if (!it || (it as unknown as { error?: string }).error) {
          navKey.current = ''
          setStatus('تعذّر العثور على الحديث')
          return
        }
        if (it.isLeaf === 0) {
          navKey.current = ''
          await showChapter(id, useMode)
          return
        }
        if (useMode !== mode) await switchMode(useMode)
        setCurrent({ ...it, kind: useMode })
        const list = await loadBooks(useMode)
        setBook(list.find((b) => b.id === it.book) || null)
        const bk = list.find((b) => b.id === it.book)?.title || it.bookName
        const sec = (it.section || '').trim()
        const ch = (it.chapter || '').trim()
        const bits = [bk]
        if (sec && sec !== ch) bits.push(sec)
        if (ch) bits.push(ch)
        if (!sec && !ch && it.tarf) bits.push(String(it.tarf).trim())
        setHead(bits.filter(Boolean).join(' - '))
        setPageIndicator(it.part || it.page ? `${it.part || '—'} / ${it.page || '—'}` : '—')
        setStatus(useMode === 'service' ? (it.tarf || '').trim() || 'خدمة' : it.number ? `الحديث رقم ${it.number}` : 'حديث')
        setPageHtml(renderMarkup(it.content || '', { diac: showDiac }))
        setChapterHtml('')
        setChapterCount(0)
        setServices(null)
        setServiceTabState('')
        setDockOpen(false)
        syncUrl((useMode === 'service' ? '#service=' : '#hadith=') + it.id)
        if (useMode === 'hadith') loadServices(it.id)
      } catch {
        if (token === navToken.current) {
          navKey.current = ''
          setStatus('تعذّر التحميل')
        }
      } finally {
        if (token === navToken.current) setLoading(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, showDiac, switchMode, loadBooks, syncUrl],
  )

  const showChapter = useCallback(
    async (id: number, m?: Mode) => {
      const useMode = m || mode
      const key = `${useMode}:${id}:chapter`
      if (navKey.current === key) return
      navKey.current = key
      const token = ++navToken.current
      setLoading(true)
      setStatus('جارٍ التحميل…')
      try {
        const ch = await apiGet<Chapter>(`/api/corpus/chapter/${id}${qs({ kind: useMode })}`)
        if (token !== navToken.current) return
        if (!ch || (ch as unknown as { error?: string }).error) {
          navKey.current = ''
          setStatus('تعذّر العثور على الباب')
          return
        }
        if (useMode !== mode) await switchMode(useMode)
        setCurrent({ ...ch, kind: useMode, isChapter: true })
        const list = await loadBooks(useMode)
        setBook(list.find((b) => b.id === ch.book) || null)
        const bk = list.find((b) => b.id === ch.book)?.title || ch.bookName
        const sec = (ch.section || '').trim()
        const cha = (ch.tarf || '').trim() || (ch.chapter || '').trim()
        const bits = [bk]
        if (sec && sec !== cha) bits.push(sec)
        if (cha) bits.push(cha)
        if (!sec && !cha && ch.tarf) bits.push(String(ch.tarf).trim())
        setHead(bits.filter(Boolean).join(' - '))
        setPageIndicator(ch.part || ch.page ? `${ch.part || '—'} / ${ch.page || '—'}` : '—')
        const own = (ch.content || '').trim()
        const ownPlain = own.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
        const heading = (ch.tarf || '').trim()
        let html =
          ownPlain && ownPlain !== heading && ownPlain !== (ch.chapter || '').trim()
            ? renderMarkup(own, { diac: showDiac })
            : ''
        const norm = (x: unknown) =>
          stripDiacritics(String(x || '').replace(/<[^>]*>/g, ' '))
            .replace(/[\s\u00a0]+/g, ' ')
            .replace(/[.،:؛!؟\-]+/g, '')
            .trim()
        const items = (ch.items || []).filter((it) => {
          const txt = norm(it.content)
          const tarf = norm(it.tarf)
          return txt && txt !== tarf
        })
        setStatus(useMode === 'service' ? `شرح · ${items.length} نص` : `باب · ${items.length} حديث`)
        if (!(ch.part || ch.page)) {
          const f = items.find((x) => x.part || x.page)
          if (f) setPageIndicator(`${f.part || '—'} / ${f.page || '—'}`)
        }
        setChapterHtml(
          items
            .map(
              (it) =>
                `<div class="hitem" data-chapter-item="${it.id}">${renderMarkup(it.content || '', {
                  diac: showDiac,
                }).replace(/(?:<br\s*\/?>\s*)+$/i, '')}</div>`,
            )
            .join(''),
        )
        setChapterCount(items.length)
        setPageHtml(html)
        setServices(null)
        setDockOpen(false)
        syncUrl((useMode === 'service' ? '#service=' : '#hadith=') + ch.id)
        // A chapter node can itself carry the hadith + its takhrij (in some
        // books the hadith is stored on a non-leaf node). Load its services
        // and show the dock when there is actually data.
        if (useMode === 'hadith') {
          void fetchServices(ch.id).then((d) => {
            if (token !== navToken.current) return
            if (hasServiceData(d)) {
              setServices(d)
              setServiceTabState('')
            }
          })
        }
      } catch {
        if (token === navToken.current) {
          navKey.current = ''
          setStatus('تعذّر التحميل')
        }
      } finally {
        if (token === navToken.current) setLoading(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, showDiac, switchMode, loadBooks, syncUrl],
  )

  const go = useCallback((id: number, m?: Mode) => showItem(id, m || mode), [showItem, mode])

  const fetchServices = useCallback(async (id: number): Promise<HadithServices | null> => {
    try {
      const d = await apiGet<HadithServices>(`/api/corpus/hadith/${id}/services`)
      if (!d || (d as unknown as { error?: string }).error) return null
      return d
    } catch (e) {
      console.warn('services', e)
      return null
    }
  }, [])

  const loadServices = useCallback(
    async (id: number) => {
      const d = await fetchServices(id)
      if (!d) return
      setServices(d)
      setServiceTabState('')
    },
    [fetchServices],
  )

  const setServiceTab = useCallback(
    (k: string) => {
      setServiceTabState(k)
      setDockOpen(true)
    },
    [],
  )

  const info = useCallback((title: string, html: string) => setModal({ type: 'info', title, html }), [])

  const openRawyById = useCallback(
    async (id: number) => {
      try {
        const n = await apiGet<Rawy>('/api/corpus/rawy/' + id)
        info('ترجمة الراوي', renderRawy(n, bookTitleOf))
      } catch {
        info('ترجمة الراوي', '<div class="empty">تعذّر تحميل الترجمة.</div>')
      }
    },
    [info, bookTitleOf],
  )

  const openRawyLink = useCallback(
    async (link: string, name?: string) => {
      try {
        const n = await apiGet<Rawy>(`/api/corpus/rawy/link/${encodeURIComponent(link)}${qs({ name })}`)
        info('ترجمة الراوي', renderRawy(n, bookTitleOf))
      } catch {
        info('ترجمة الراوي', '<div class="empty">تعذّر تحميل الترجمة.</div>')
      }
    },
    [info, bookTitleOf],
  )

  const openGharib = useCallback(
    async (link: string, sub?: string) => {
      try {
        const d = await apiGet<{
          item: { text: string } | null
          path: { id: number; text: string }[]
          descr: { bookName: string; content: string }[]
        }>('/api/corpus/gharib/' + encodeURIComponent(link))
        if (!d || !d.item) return info('شرح الغريب', '<div class="empty">لا توجد مادة لهذا الموضع.</div>')
        let out = `<div class="bio-head"><div><h3>${esc(d.item.text || '')}</h3><div class="bio-meta">${
          sub === 'place' ? 'موضع / مكان' : 'لفظة غريبة'
        }${d.path?.length ? ' · ' + d.path.map((p) => esc(p.text)).join(' ← ') : ''}</div></div></div>`
        if (!d.descr?.length) out += '<div class="empty">لا يوجد شرح محرر لهذه اللفظة.</div>'
        for (const r of d.descr || []) {
          out += `<div class="sd-section"><h4>${esc(r.bookName || '')}</h4><div class="txt">${renderMarkup(
            r.content || '',
            { diac: showDiac },
          )}</div></div>`
        }
        info(sub === 'place' ? 'الموضع' : 'شرح الغريب', out)
      } catch {
        info('شرح الغريب', '<div class="empty">تعذّر تحميل المادة.</div>')
      }
    },
    [info, showDiac],
  )

  const openAyah = useCallback(
    async (id: string, text?: string, sura?: string, aya?: string) => {
      try {
        const a = await apiGet<{
          sura: string
          aya: string
          text: string
          tafsir: InfoLike[]
          qeraat: InfoLike[]
        }>('/api/corpus/ayah/' + id)
        if (!a || (a as unknown as { error?: string }).error) return info('الآية', '<div class="empty">لم يتم العثور على الآية.</div>')
        if (sura) a.sura = sura
        if (aya) a.aya = aya
        if (text) a.text = text
        let out = `<div class="bio-meta">${esc(a.sura || '')} · الآية ${esc(a.aya || '')}</div><div class="ayah">${esc(
          a.text || '',
        )}</div>`
        if (a.tafsir?.length) out += `<h4>التفسير (${a.tafsir.length})</h4><div class="list">${a.tafsir.map(infoItem).join('')}</div>`
        if (a.qeraat?.length) out += `<h4>القراءات (${a.qeraat.length})</h4><div class="list">${a.qeraat.map(infoItem).join('')}</div>`
        info('الآية', out)
      } catch {
        info('الآية', '<div class="empty">تعذّر تحميل الآية.</div>')
      }
    },
    [info],
  )

  const openAlam = useCallback(
    async (id: string, name?: string) => {
      try {
        const d = await apiGet<{ item: { title: string; indexId: number } | null; candidates: { title: string }[] }>(
          `/api/corpus/alam/${encodeURIComponent(id)}${qs({ name })}`,
        )
        let out = ''
        if (d.item)
          out += `<div class="bio-head"><div><h3>${esc(d.item.title || name || '')}</h3><div class="bio-meta">علم · فهرس ${esc(
            d.item.indexId || '',
          )}</div></div></div>`
        if (d.candidates?.length > 1) {
          out += `<h4>احتمالات أخرى</h4><div class="list">${d.candidates
            .map((c) => `<div class="ri"><div class="t">${esc(c.title || '')}</div></div>`)
            .join('')}</div>`
        }
        if (!out) out = '<div class="empty">لا توجد مادة لهذا العلم.</div>'
        info('العلم', out)
      } catch {
        info('العلم', '<div class="empty">تعذّر تحميل المادة.</div>')
      }
    },
    [info],
  )

  const openSubject = useCallback(
    async (id: number) => {
      try {
        const s = await apiGet<{ title: string; items: InfoLike[] }>('/api/corpus/subject/' + id)
        if (!s || (s as unknown as { error?: string }).error) return info('الموضوع', '<div class="empty">لم يتم العثور على الموضوع.</div>')
        const rows = (s.items || []).map(infoItem).join('')
        info(
          s.title || 'الموضوع',
          `<h4>${esc(s.title || '')} (${s.items?.length || 0})</h4><div class="list">${
            rows || '<div class="empty">لا توجد أحاديث.</div>'
          }</div>`,
        )
      } catch {
        info('الموضوع', '<div class="empty">تعذّر تحميل الموضوع.</div>')
      }
    },
    [info],
  )

  const openPageView = useCallback(async () => {
    if (!current) return setToast('اختر حديثًا أولًا')
    try {
      const d = await apiGet<PageView>('/api/corpus/page/' + current.id)
      if (!d || (d as unknown as { error?: string }).error) throw new Error('page')
      const rows = (d.items || [])
        .map((x) =>
          serviceRow({ ...x, bookId: d.book, number: x.number ?? '' } as ServiceRowLite, bookTitleOf),
        )
        .join('')
      const nav = `<div class="sd-close-row">
        ${d.prevPage?.firstId ? `<button data-page-id="${d.prevPage.firstId}">الصفحة السابقة</button>` : ''}
        ${d.nextPage?.firstId ? `<button data-page-id="${d.nextPage.firstId}">الصفحة التالية</button>` : ''}
      </div>`
      setModal({
        type: 'page',
        title: `عرض الصفحة ${d.part || ''} / ${d.page || ''}`,
        html: `<div class="bio-meta">${esc(d.bookName || '')}</div>${
          rows || '<div class="empty">لا توجد مواد لهذه الصفحة.</div>'
        }${nav}`,
        raw: d,
      })
    } catch {
      setToast('تعذّر عرض الصفحة')
    }
  }, [current, bookTitleOf])

  const openEdition = useCallback(async () => {
    const bookId = (current as Item | null)?.book || book?.id
    if (!bookId) return setToast('اختر كتابًا أولًا')
    try {
      const b = await apiGet<BookDef>('/api/corpus/books/' + bookId + '/definitions')
      if (!b) return
      const a = b.author || {}
      const rows = [
        ['الكتاب', b.Title],
        ['المؤلف', a.Name],
        ['الوفاة', a.DeathDate],
        ['الطبعة الأولى', b.Print1Edition],
        ['الطبعة الثانية', b.Print2Edition],
        ['عدد الأجزاء / الصفحات', b.PartPageEdition],
        ['الملخص', b.Summary],
      ]
        .filter((x) => x[1])
        .map((x) => `<div class="kv"><b>${esc(x[0])}</b><span>${esc(plainText(String(x[1])))}</span></div>`)
        .join('')
      info('معلومات الطبعة', rows || '<div class="empty">لا توجد معلومات.</div>')
    } catch {
      setToast('تعذّر تحميل معلومات الطبعة')
    }
  }, [current, book, info])

  const openStats = useCallback(async () => {
    try {
      const s = await apiGet<Record<string, number>>('/api/corpus/statsfull')
      const rows = [
        ['الكتب', s.books],
        ['المؤلفون', s.authors],
        ['الأحاديث', s.hadiths],
        ['الأحاديث المسندة', s.leaves],
        ['نصوص الخدمات', s.services],
        ['الرواة', s.narrators],
        ['الموضوعات', s.subjects],
        ['أحكام العلماء', s.judgments],
        ['مواضع التخريج', s.takhrij],
        ['الأسانيد', s.sanads],
      ]
        .map((x) => `<div class="kv"><b>${x[0]}</b><span>${Number(x[1] || 0).toLocaleString('en-US')}</span></div>`)
        .join('')
      info('إحصائيات البرنامج', rows)
    } catch {
      setToast('تعذّر تحميل الإحصائيات')
    }
  }, [info])

  const openDefinitions = useCallback(async () => {
    try {
      const rows = await apiGet<DefRow[]>('/api/corpus/definitions')
      const html = (rows || [])
        .map(
          (b) => `<div class="ri" data-book-def="${b.id}">
        <div class="m">${esc(b.author || '')}${b.death ? ' · ت ' + esc(b.death) : ''}</div>
        <div class="t">${esc(b.title || '')}</div></div>`,
        )
        .join('')
      info('تعريفات الكتب', `<div class="list">${html || '<div class="empty">لا توجد تعريفات.</div>'}</div>`)
    } catch {
      setToast('تعذّر تحميل التعريفات')
    }
  }, [info])

  // Persist reader history for signed-in users.
  useEffect(() => {
    if (!user || !current) return
    const t = setTimeout(() => {
      apiPost('/api/me/history', { kind: (current as { kind?: Mode }).kind || mode, item_id: current.id, title: head }).catch(() => {})
    }, 1200)
    return () => clearTimeout(t)
  }, [user, current, head])

  const value: AppCtx = {
    mode, books: books || [], book, current, pageHtml, chapterHtml, chapterCount, head, status, pageIndicator, loading,
    showDiac, showNum, showPage, showComments, zoom,
    services, serviceTab, dockOpen, modal, toast,
    setModal, setToast, setShowDiac, setShowNum, setShowPage, setShowComments, setZoom,
    switchMode, showItem, showChapter, go, setServiceTab, setDockOpen, loadServices, renderContent,
    bookTitleOf, openRawyById, openRawyLink, openGharib, openAyah, openAlam, openSubject,
    openPageView, openEdition, openStats, openDefinitions, info,
    bookmarks, isBookmarked, loadBookmarks,
    source, setSource, shamelaPage, openShamelaPage,
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp(): AppCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside provider')
  return v
}

/* ------------------------------------------------------------------ */
/* Shared HTML builders (used by modals)                              */
/* ------------------------------------------------------------------ */
export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  )

interface InfoLike {
  id?: number
  sid?: number
  bookId?: number
  bookName?: string
  tarf?: string
  title?: string
  page?: number
  part?: number
}

export const infoItem = (it: InfoLike): string => {
  if (!it) return ''
  return `<div class="ri" data-nav-id="${it.sid || it.id}" data-nav-kind="${it.sid ? 'service' : 'hadith'}">
    <div class="m">${esc([it.bookName, it.page ? 'ص' + it.page : '', it.part ? 'ج' + it.part : ''].filter(Boolean).join(' · '))}</div>
    <div class="t">${esc(it.tarf || '')}</div>
  </div>`
}

export const serviceRow = (r: ServiceRowLite, bookTitleOf: (id: number) => string): string => {
  const tarf = String(r.tarf || '').trim() || '(بدون طرف)'
  const bk = [bookTitleOf(r.bookId), r.number ? '#' + r.number : '', r.part ? `ج${r.part}` : '', r.page ? `ص${r.page}` : '']
    .filter(Boolean)
    .join(' · ')
  return `<div class="sd-row" data-nav-id="${r.id}" data-nav-kind="${r.kind || 'hadith'}">
    <span class="bk">${esc(bk)}</span>
    <span class="tx" title="${esc(tarf)}">${esc(tarf)}</span>
    ${r.label ? `<span class="lb">${esc(r.label)}</span>` : ''}
    ${r.score != null ? `<span class="sc">${Math.round(Number(r.score) * 100)}%</span>` : ''}
  </div>`
}

export function renderRawy(n: Rawy | null, bookTitleOf: (id: number) => string): string {
  if (!n) return '<div class="empty">لم يتم العثور على الراوي.</div>'
  const meta = [
    n.Kunia ? `الكنية: ${esc(n.Kunia)}` : '',
    n.DeathYear ? `الوفاة: ${esc(n.DeathYear)}` : '',
    n.Tabaqa ? `الطبقة: ${esc(n.Tabaqa)}` : '',
    n.HadithsCount ? `عدد الأحاديث: ${Number(n.HadithsCount).toLocaleString('en-US')}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  let out = `<div class="bio-head"><div><h3>${esc(n.Name || '')}</h3><div class="bio-meta">${meta}</div></div></div>`
  if (n.Information) out += `<div class="txt">${esc(plainText(n.Information)).slice(0, 3000)}</div>`
  if (n.translations?.length)
    out += `<h4>ترجمته في الكتب (${n.translations.length})</h4><div class="list">${n.translations.map(infoItem).join('')}</div>`
  if (n.says?.length)
    out += `<h4>أقوال العلماء (${n.says.length})</h4><div class="list">${n.says
      .map(
        (s) =>
          `<div class="ri" ${s.sid ? `data-nav-id="${s.sid}" data-nav-kind="service"` : ''}><div class="m">${esc(
            s.scientist || '',
          )}</div><div class="t">${esc(s.say || '')}</div></div>`,
      )
      .join('')}</div>`
  if (n.garh?.length)
    out += `<h4>الجرح والتعديل (${n.garh.length})</h4><div class="list">${n.garh
      .map((g) => `<div class="ri"><div class="t">${esc(g.text || '')}</div></div>`)
      .join('')}</div>`
  const people = (list: { id: number; name: string; death: string; count: number }[] | undefined, title: string) =>
    list?.length
      ? `<h4>${title} (${list.length})</h4><div class="list">${list
          .map(
            (p) =>
              `<div class="ri" data-rawy-id="${p.id}"><div class="m">${p.death ? 'ت ' + esc(p.death) : ''}${
                p.count ? ' · ' + p.count + ' حديث' : ''
              }</div><div class="t">${esc(p.name || '')}</div></div>`,
          )
          .join('')}</div>`
      : ''
  out += people(n.shuyukh, 'شيوخه')
  out += people(n.talamiz, 'تلاميذه')
  if (n.books?.length)
    out += `<h4>الكتب</h4><div class="list">${n.books
      .map((b) => `<div class="ri"><div class="t">${esc(b.title || bookTitleOf(b.bookId))}</div></div>`)
      .join('')}</div>`
  return out
}

export interface PageView {
  id: number
  book: number
  bookName: string
  page: number
  part: number
  items: { id: number; tarf: string; number?: string; isLeaf: number; content: string }[]
  nextPage: { firstId: number } | null
  prevPage: { firstId: number } | null
}

interface BookDef {
  Title: string
  Print1Edition?: string
  Print2Edition?: string
  PartPageEdition?: string
  Summary?: string
  author?: { Name?: string; DeathDate?: string }
}

interface DefRow {
  id: number
  title: string
  author: string
  death: string
}
