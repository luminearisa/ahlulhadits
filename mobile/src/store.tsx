import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { apiGet, apiPost, getSetting, setSetting, qs } from './api'
import { plainText, stripDiacritics } from './render'
import type { MarkupCtx } from './render'
import { useAuth } from './auth'
import type {
  Bookmark,
  BookRow,
  Chapter,
  HadithServices,
  InfoItem,
  Item,
  Mode,
  PageView,
  Rawy,
  ShamelaBookInfo,
  ShamelaPage,
  ShamelaPageRow,
  Source,
  TreeRow,
} from './types'

/* ------------------------------------------------------------------ */
/* Modal model (structured data — rendered natively, not HTML)        */
/* ------------------------------------------------------------------ */

export interface BookDef {
  Title: string
  Print1Edition?: string
  Print2Edition?: string
  PartPageEdition?: string
  Summary?: string
  author?: { Name?: string; DeathDate?: string }
}

export interface DefRow {
  id: number
  title: string
  author: string
  death: string
}

export interface GharibData {
  item: { id?: number; text: string; lexiconId?: number; linkId?: number } | null
  path: { id: number; text: string }[]
  descr: { lid?: number; sid?: number; bookId?: number; bookName: string; tarf?: string; page?: number; part?: number; content: string }[]
}

export interface AyahData {
  sura: string
  aya: string
  text: string
  tafsir: InfoItem[]
  qeraat: InfoItem[]
}

export interface AlamData {
  item: { title: string; indexId: number } | null
  candidates: { title: string }[]
}

export interface SubjectData {
  title: string
  items: InfoItem[]
}

export type Modal =
  | { type: 'none' }
  | { type: 'search' }
  | { type: 'rawysearch' }
  | { type: 'compare' }
  | { type: 'library'; tab?: 'bookmarks' | 'notes' | 'history' }
  | { type: 'settings' }
  | { type: 'info'; title: string; text: string }
  | { type: 'rawy'; rawy: Rawy }
  | { type: 'gharib'; title: string; data: GharibData }
  | { type: 'ayah'; data: AyahData }
  | { type: 'alam'; title: string; data: AlamData }
  | { type: 'subject'; data: SubjectData }
  | { type: 'page'; data: PageView }
  | { type: 'edition'; data: BookDef }
  | { type: 'stats'; data: Record<string, number> }
  | { type: 'definitions'; data: DefRow[] }
  | { type: 'shamela-search' }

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

/* ------------------------------------------------------------------ */

export interface AppCtx {
  mode: Mode
  source: Source
  books: BookRow[]
  book: BookRow | null
  current: (Item & { kind: Mode; isChapter?: boolean }) | Chapter | null
  contentRaw: string
  chapterItems: TreeRow[]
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
  canGoBack: boolean
  mctx: MarkupCtx
  setModal: (m: Modal) => void
  setToast: (t: string) => void
  setShowDiac: (v: boolean) => void
  setShowNum: (v: boolean) => void
  setShowPage: (v: boolean) => void
  setShowComments: (v: boolean) => void
  setZoom: (v: number) => void
  switchMode: (m: Mode) => Promise<void>
  go: (id: number, mode?: Mode) => void
  back: () => void
  setSource: (s: Source) => void
  shamelaBook: ShamelaBookInfo | null
  shamelaPage: ShamelaPage | null
  openShamelaBook: (id: number) => Promise<void>
  openShamelaPage: (id: string, push?: boolean) => Promise<void>
  setServiceTab: (k: string) => void
  setDockOpen: (v: boolean) => void
  bookTitleOf: (id: number) => string
  openRawyById: (id: number) => Promise<void>
  openRawyLink: (link: string, name?: string) => Promise<void>
  openGharib: (link: string, sub?: string) => Promise<void>
  openAyah: (link: string, text?: string, sura?: string, aya?: string) => Promise<void>
  openAlam: (link: string, name?: string) => Promise<void>
  openSubject: (id: number) => Promise<void>
  openPageView: () => Promise<void>
  openEdition: () => Promise<void>
  openStats: () => Promise<void>
  openDefinitions: () => Promise<void>
  info: (title: string, text: string) => void
  bookmarks: Record<string, boolean>
  isBookmarked: (kind: Mode, id: number) => boolean
  loadBookmarks: () => Promise<void>
}

const Ctx = createContext<AppCtx | null>(null)

const SETTINGS_KEY = 'settings'

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const [mode, setMode] = useState<Mode>('hadith')
  const [source, setSourceState] = useState<Source>('hadith')
  const [shamelaBook, setShamelaBook] = useState<ShamelaBookInfo | null>(null)
  const [shamelaPage, setShamelaPage] = useState<ShamelaPage | null>(null)
  const [shamelaCanBack, setShamelaCanBack] = useState(false)
  const [cache, setCache] = useState<{ hadith: BookRow[] | null; service: BookRow[] | null }>({
    hadith: null,
    service: null,
  })
  const [book, setBook] = useState<BookRow | null>(null)
  const [current, setCurrent] = useState<AppCtx['current']>(null)
  const [contentRaw, setContentRaw] = useState('')
  const [chapterItems, setChapterItems] = useState<TreeRow[]>([])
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
  const [canGoBack, setCanGoBack] = useState(false)

  /* ---------------- persisted settings ---------------- */
  useEffect(() => {
    ;(async () => {
      const raw = await getSetting(SETTINGS_KEY)
      if (!raw) return
      try {
        const v = JSON.parse(raw) as Partial<{
          showDiac: boolean
          showNum: boolean
          showPage: boolean
          showComments: boolean
          zoom: number
        }>
        if (typeof v.showDiac === 'boolean') setShowDiac(v.showDiac)
        if (typeof v.showNum === 'boolean') setShowNum(v.showNum)
        if (typeof v.showPage === 'boolean') setShowPage(v.showPage)
        if (typeof v.showComments === 'boolean') setShowComments(v.showComments)
        if (typeof v.zoom === 'number') setZoom(v.zoom)
      } catch {
        /* ignore */
      }
    })()
  }, [])

  useEffect(() => {
    void setSetting(
      SETTINGS_KEY,
      JSON.stringify({ showDiac, showNum, showPage, showComments, zoom }),
    )
  }, [showDiac, showNum, showPage, showComments, zoom])

  /* ---------------- bookmarks ---------------- */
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

  const isBookmarked = useCallback((kind: Mode, id: number) => !!bookmarks[`${kind}:${id}`], [bookmarks])

  useEffect(() => {
    void loadBookmarks()
  }, [loadBookmarks])

  /* ---------------- books ---------------- */
  const books = mode === 'service' ? cache.service : cache.hadith
  const booksRef = useRef<BookRow[] | null>(null)
  booksRef.current = books

  const navKey = useRef('')
  const navToken = useRef(0)
  const stackRef = useRef<{ id: number; mode: Mode }[]>([])
  const shamelaStack = useRef<string[]>([])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(t)
  }, [toast])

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

  const fetchServices = useCallback(async (id: number): Promise<HadithServices | null> => {
    try {
      const d = await apiGet<HadithServices>(`/api/corpus/hadith/${id}/services`)
      if (!d || (d as unknown as { error?: string }).error) return null
      return d
    } catch {
      return null
    }
  }, [])

  const applyItem = useCallback(
    async (it: Item, useMode: Mode) => {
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
      setStatus(
        useMode === 'service'
          ? (it.tarf || '').trim() || 'خدمة'
          : it.number
            ? `الحديث رقم ${it.number}`
            : 'حديث',
      )
      setContentRaw(it.content || '')
      setChapterItems([])
      setChapterCount(0)
      setServices(null)
      setServiceTabState('')
      setDockOpen(false)
      if (useMode === 'hadith') void fetchServices(it.id).then((d) => d && setServices(d))
    },
    [loadBooks, fetchServices],
  )

  const applyChapter = useCallback(
    async (ch: Chapter, useMode: Mode, token: number) => {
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
      setContentRaw(
        ownPlain && ownPlain !== heading && ownPlain !== (ch.chapter || '').trim() ? own : '',
      )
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
      setChapterItems(items)
      setChapterCount(items.length)
      setServices(null)
      setDockOpen(false)
      if (useMode === 'hadith') {
        void fetchServices(ch.id).then((d) => {
          if (token !== navToken.current) return
          if (hasServiceData(d)) {
            setServices(d)
            setServiceTabState('')
          }
        })
      }
    },
    [loadBooks, fetchServices],
  )

  const showChapter = useCallback(
    async (id: number, useMode: Mode, force = false) => {
      const key = `${useMode}:${id}:chapter`
      if (!force && navKey.current === key) return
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
        await applyChapter(ch, useMode, token)
      } catch {
        if (token === navToken.current) {
          navKey.current = ''
          setStatus('تعذّر التحميل')
        }
      } finally {
        if (token === navToken.current) setLoading(false)
      }
    },
    [mode, switchMode, applyChapter],
  )

  /** Internal router: loads an item (or its chapter when the node is not a leaf). */
  const route = useCallback(
    async (id: number, useMode: Mode, force = false) => {
      const key = `${useMode}:${id}:item`
      if (!force && navKey.current === key) return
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
          await showChapter(id, useMode, force)
          return
        }
        if (useMode !== mode) await switchMode(useMode)
        await applyItem(it, useMode)
      } catch {
        if (token === navToken.current) {
          navKey.current = ''
          setStatus('تعذّر التحميل')
        }
      } finally {
        if (token === navToken.current) setLoading(false)
      }
    },
    [mode, switchMode, applyItem, showChapter],
  )

  const go = useCallback(
    (id: number, m?: Mode) => {
      const useMode = m || mode
      const top = stackRef.current[stackRef.current.length - 1]
      if (!(top && top.id === id && top.mode === useMode)) {
        stackRef.current.push({ id, mode: useMode })
        setCanGoBack(stackRef.current.length > 1)
      }
      void route(id, useMode)
    },
    [mode, route],
  )

  const openShamelaPage = useCallback(
    async (id: string, push = true) => {
      setLoading(true)
      setStatus('جارٍ التحميل…')
      try {
        const p = await apiGet<ShamelaPage>(`/api/shamela/page/${encodeURIComponent(id)}`)
        if (!p || (p as unknown as { error?: string }).error) {
          setStatus('تعذّر العثور على الصفحة')
          return
        }
        setShamelaPage(p)
        setSourceState('shamela')
        setShamelaBook((b) => (b && Number(b.id) === Number(p.book) ? b : null))
        setPageIndicator(p.part || p.page ? `${p.part || '—'} / ${p.page || '—'}` : '—')
        if (push) {
          shamelaStack.current.push(String(p.id ?? id))
          setShamelaCanBack(shamelaStack.current.length > 1)
        }
        setHead(p.bookName || 'المكتبة الشاملة')
        setStatus('المكتبة الشاملة')
      } catch {
        setStatus('تعذّر التحميل')
      } finally {
        setLoading(false)
      }
    },
    [],
  )

  const openShamelaBook = useCallback(
    async (id: number) => {
      setLoading(true)
      setStatus('جارٍ التحميل…')
      try {
        const info = await apiGet<ShamelaBookInfo>(`/api/shamela/book/${id}`)
        if (!info || (info as unknown as { error?: string }).error) {
          setStatus('تعذّر العثور على الكتاب')
          return
        }
        setShamelaBook(info)
        setSourceState('shamela')
        setHead(info.title || 'المكتبة الشاملة')
        setStatus('المكتبة الشاملة')
        shamelaStack.current = []
        setShamelaCanBack(false)
        setShamelaPage(null)
        const d = await apiGet<{ pages: ShamelaPageRow[] }>(
          `/api/shamela/book/${id}/pages${qs({ limit: 1, offset: 0 })}`,
        )
        const first = (d.pages || [])[0]
        if (first) await openShamelaPage(String(first.id), true)
      } catch {
        setStatus('تعذّر التحميل')
      } finally {
        setLoading(false)
      }
    },
    [openShamelaPage],
  )

  const setSource = useCallback(
    (s: Source) => {
      setSourceState(s)
      if (s === 'shamela') {
        setHead(shamelaBook ? shamelaBook.title : 'المكتبة الشاملة')
        if (!shamelaPage) setStatus('المكتبة الشاملة')
      } else {
        if (!current) setHead('جامع السنة النبوية')
        setStatus('جاهز')
      }
    },
    [shamelaBook, shamelaPage, current],
  )

  const back = useCallback(() => {
    if (source === 'shamela') {
      if (shamelaStack.current.length <= 1) return
      shamelaStack.current.pop()
      setShamelaCanBack(shamelaStack.current.length > 1)
      const prevId = shamelaStack.current[shamelaStack.current.length - 1]
      if (prevId) void openShamelaPage(prevId, false)
      return
    }
    if (stackRef.current.length <= 1) return
    stackRef.current.pop()
    const t = stackRef.current[stackRef.current.length - 1]
    setCanGoBack(stackRef.current.length > 1)
    void route(t.id, t.mode, true)
  }, [source, openShamelaPage, route])

  const setServiceTab = useCallback((k: string) => {
    setServiceTabState(k)
    setDockOpen(true)
  }, [])

  const info = useCallback((title: string, text: string) => setModal({ type: 'info', title, text }), [])

  /* ---------------- link handlers ---------------- */
  const openRawyById = useCallback(
    async (id: number) => {
      try {
        const n = await apiGet<Rawy>('/api/corpus/rawy/' + id)
        setModal({ type: 'rawy', rawy: n })
      } catch {
        info('ترجمة الراوي', 'تعذّر تحميل الترجمة.')
      }
    },
    [info],
  )

  const openRawyLink = useCallback(
    async (link: string, name?: string) => {
      try {
        const n = await apiGet<Rawy>(`/api/corpus/rawy/link/${encodeURIComponent(link)}${qs({ name })}`)
        setModal({ type: 'rawy', rawy: n })
      } catch {
        info('ترجمة الراوي', 'تعذّر تحميل الترجمة.')
      }
    },
    [info],
  )

  const openGharib = useCallback(
    async (link: string, sub?: string) => {
      try {
        const d = await apiGet<GharibData>('/api/corpus/gharib/' + encodeURIComponent(link))
        setModal({ type: 'gharib', title: sub === 'place' ? 'الموضع' : 'شرح الغريب', data: d })
      } catch {
        info('شرح الغريب', 'تعذّر تحميل المادة.')
      }
    },
    [info],
  )

  const openAyah = useCallback(
    async (id: string, text?: string, sura?: string, aya?: string) => {
      try {
        const a = await apiGet<AyahData>('/api/corpus/ayah/' + id)
        if (!a || (a as unknown as { error?: string }).error) {
          info('الآية', 'لم يتم العثور على الآية.')
          return
        }
        if (sura) a.sura = sura
        if (aya) a.aya = aya
        if (text) a.text = text
        setModal({ type: 'ayah', data: a })
      } catch {
        info('الآية', 'تعذّر تحميل الآية.')
      }
    },
    [info],
  )

  const openAlam = useCallback(
    async (id: string, name?: string) => {
      try {
        const d = await apiGet<AlamData>(`/api/corpus/alam/${encodeURIComponent(id)}${qs({ name })}`)
        setModal({ type: 'alam', title: 'العلم', data: d })
      } catch {
        info('العلم', 'تعذّر تحميل المادة.')
      }
    },
    [info],
  )

  const openSubject = useCallback(
    async (id: number) => {
      try {
        const s = await apiGet<SubjectData>('/api/corpus/subject/' + id)
        if (!s || (s as unknown as { error?: string }).error) {
          info('الموضوع', 'لم يتم العثور على الموضوع.')
          return
        }
        setModal({ type: 'subject', data: s })
      } catch {
        info('الموضوع', 'تعذّر تحميل الموضوع.')
      }
    },
    [info],
  )

  const openPageView = useCallback(async () => {
    if (!current) return setToast('اختر حديثًا أولًا')
    try {
      const d = await apiGet<PageView>('/api/corpus/page/' + current.id)
      if (!d || (d as unknown as { error?: string }).error) throw new Error('page')
      setModal({ type: 'page', data: d })
    } catch {
      setToast('تعذّر عرض الصفحة')
    }
  }, [current])

  const openEdition = useCallback(async () => {
    const bookId = (current as Item | null)?.book || book?.id
    if (!bookId) return setToast('اختر كتابًا أولًا')
    try {
      const b = await apiGet<BookDef>('/api/corpus/books/' + bookId + '/definitions')
      if (!b) return
      setModal({ type: 'edition', data: b })
    } catch {
      setToast('تعذّر تحميل معلومات الطبعة')
    }
  }, [current, book])

  const openStats = useCallback(async () => {
    try {
      const s = await apiGet<Record<string, number>>('/api/corpus/statsfull')
      setModal({ type: 'stats', data: s })
    } catch {
      setToast('تعذّر تحميل الإحصائيات')
    }
  }, [])

  const openDefinitions = useCallback(async () => {
    try {
      const rows = await apiGet<DefRow[]>('/api/corpus/definitions')
      setModal({ type: 'definitions', data: rows || [] })
    } catch {
      setToast('تعذّر تحميل التعريفات')
    }
  }, [])

  /* ---------------- history ---------------- */
  useEffect(() => {
    if (!user || !current) return
    const t = setTimeout(() => {
      apiPost('/api/me/history', {
        kind: (current as { kind?: Mode }).kind || mode,
        item_id: current.id,
        title: head,
      }).catch(() => {})
    }, 1200)
    return () => clearTimeout(t)
  }, [user, current, head, mode])

  const mctx: MarkupCtx = useMemo(
    () => ({
      diac: showDiac,
      showNum,
      showPage,
      showComments,
      onRawy: (link, name) => void openRawyLink(link, name),
      onGharib: (link, sub) => void openGharib(link, sub),
      onAyah: (link, text, sura, aya) => void openAyah(link, text, sura, aya),
      onAlam: (link, name) => void openAlam(link, name),
    }),
    [showDiac, showNum, showPage, showComments, openRawyLink, openGharib, openAyah, openAlam],
  )

  const value: AppCtx = {
    mode,
    source,
    books: books || [],
    book,
    current,
    contentRaw,
    chapterItems,
    chapterCount,
    head,
    status,
    pageIndicator,
    loading,
    showDiac,
    showNum,
    showPage,
    showComments,
    zoom,
    services,
    serviceTab,
    dockOpen,
    modal,
    toast,
    canGoBack: source === 'shamela' ? shamelaCanBack : canGoBack,
    mctx,
    setModal,
    setToast,
    setShowDiac,
    setShowNum,
    setShowPage,
    setShowComments,
    setZoom,
    switchMode,
    go,
    back,
    setSource,
    shamelaBook,
    shamelaPage,
    openShamelaBook,
    openShamelaPage,
    setServiceTab,
    setDockOpen,
    bookTitleOf,
    openRawyById,
    openRawyLink,
    openGharib,
    openAyah,
    openAlam,
    openSubject,
    openPageView,
    openEdition,
    openStats,
    openDefinitions,
    info,
    bookmarks,
    isBookmarked,
    loadBookmarks,
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp(): AppCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside provider')
  return v
}

export { plainText }
