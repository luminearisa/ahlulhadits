import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { apiDelete, apiGet, apiPost, qs } from './api'
import { useApp } from './store'
import { useAuth } from './auth'
import type {
  Bookmark, Kind, ShamelaBook, ShamelaBookDetail, ShamelaCategory, ShamelaPage, ShamelaPageLite,
  ShamelaSearchResult, ShamelaStats, ShamelaTitle,
} from './types'

const BOOK_LIMIT = 60
const PAGE_LIMIT = 100

interface ShamelaCtx {
  stats: ShamelaStats | null
  categories: ShamelaCategory[]
  category: number | null
  selectCategory: (id: number | null) => void
  term: string
  setTerm: (t: string) => void
  results: ShamelaSearchResult[] | null
  searching: boolean
  runSearch: (q: string) => void
  clearSearch: () => void
  books: ShamelaBook[]
  booksTotal: number
  booksLoading: boolean
  query: string
  filterBooks: (q: string) => void
  loadMoreBooks: () => void
  book: ShamelaBookDetail | null
  bookLoading: boolean
  openBook: (id: number) => void
  closeBook: () => void
  titles: ShamelaTitle[]
  pages: ShamelaPageLite[]
  pagesLoading: boolean
  loadMorePages: () => void
  page: ShamelaPage | null
  pageLoading: boolean
  openPage: (id: string) => void
  openPageByNumber: (n: number) => void
  goPrev: () => void
  goNext: () => void
  openAuthor: (id: number) => void
  bookmarked: boolean
  toggleBookmark: () => void
}

const Ctx = createContext<ShamelaCtx | null>(null)

export function ShamelaProvider({ children }: { children: ReactNode }) {
  const app = useApp()
  const { user } = useAuth()

  const [stats, setStats] = useState<ShamelaStats | null>(null)
  const [categories, setCategories] = useState<ShamelaCategory[]>([])
  const [category, setCategory] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [books, setBooks] = useState<ShamelaBook[]>([])
  const [booksTotal, setBooksTotal] = useState(0)
  const [booksLoading, setBooksLoading] = useState(false)
  const [book, setBook] = useState<ShamelaBookDetail | null>(null)
  const [bookLoading, setBookLoading] = useState(false)
  const [titles, setTitles] = useState<ShamelaTitle[]>([])
  const [pages, setPages] = useState<ShamelaPageLite[]>([])
  const [pagesOffset, setPagesOffset] = useState(0)
  const [pagesLoading, setPagesLoading] = useState(false)
  const [page, setPage] = useState<ShamelaPage | null>(null)
  const [pageLoading, setPageLoading] = useState(false)
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<ShamelaSearchResult[] | null>(null)
  const [searching, setSearching] = useState(false)

  // Latest-value refs so the navigation callbacks can stay stable.
  const booksOffsetRef = useRef(0)
  const booksQueryRef = useRef({ category: null as number | null, query: '' })
  booksQueryRef.current = { category, query }
  const bookIdRef = useRef<number | null>(null)
  const pagesRef = useRef<ShamelaPageLite[]>([])
  pagesRef.current = pages
  const bookToken = useRef(0)
  const pageToken = useRef(0)
  const searchToken = useRef(0)

  /* ---- categories + stats ---- */
  useEffect(() => {
    apiGet<{ categories: ShamelaCategory[] }>('/api/shamela/categories')
      .then((d) => setCategories(d.categories || []))
      .catch(() => setCategories([]))
    apiGet<ShamelaStats>('/api/shamela/stats')
      .then((d) => setStats(d))
      .catch(() => setStats(null))
  }, [])

  /* ---- books (paginated + filterable) ---- */
  const fetchBooks = useCallback(async (reset: boolean, cat: number | null, q: string) => {
    const offset = reset ? 0 : booksOffsetRef.current
    setBooksLoading(true)
    try {
      const d = await apiGet<{ total: number; books: ShamelaBook[] }>(
        `/api/shamela/books${qs({ category: cat ?? undefined, q: q || undefined, limit: BOOK_LIMIT, offset })}`,
      )
      const list = d.books || []
      setBooksTotal(d.total || 0)
      booksOffsetRef.current = offset + list.length
      setBooks((prev) => (reset ? list : [...prev, ...list]))
    } catch {
      if (reset) {
        setBooks([])
        setBooksTotal(0)
      }
    } finally {
      setBooksLoading(false)
    }
  }, [])

  const selectCategory = useCallback(
    (id: number | null) => {
      setCategory(id)
      booksOffsetRef.current = 0
      void fetchBooks(true, id, booksQueryRef.current.query)
    },
    [fetchBooks],
  )

  const filterBooks = useCallback(
    (q: string) => {
      setQuery(q)
      booksOffsetRef.current = 0
      void fetchBooks(true, booksQueryRef.current.category, q)
    },
    [fetchBooks],
  )

  const loadMoreBooks = useCallback(() => {
    void fetchBooks(false, booksQueryRef.current.category, booksQueryRef.current.query)
  }, [fetchBooks])

  useEffect(() => {
    void fetchBooks(true, null, '')
  }, [fetchBooks])

  /* ---- book meta + titles + first pages ---- */
  const loadBookLists = useCallback(async (id: number): Promise<ShamelaPageLite[]> => {
    bookIdRef.current = id
    const [detail, t] = await Promise.all([
      apiGet<ShamelaBookDetail>(`/api/shamela/book/${id}`),
      apiGet<{ titles: ShamelaTitle[] }>(`/api/shamela/book/${id}/titles`),
    ])
    setBook(detail)
    setTitles(t.titles || [])
    const pg = await apiGet<{ pages: ShamelaPageLite[] }>(
      `/api/shamela/book/${id}/pages${qs({ limit: PAGE_LIMIT, offset: 0 })}`,
    )
    const list = pg.pages || []
    setPages(list)
    setPagesOffset(list.length)
    return list
  }, [])
  const loadBookListsRef = useRef(loadBookLists)
  loadBookListsRef.current = loadBookLists

  const openPage = useCallback(
    async (id: string) => {
      const bookId = Number(String(id).split('-')[0]) || 0
      const token = ++pageToken.current
      setPageLoading(true)
      setResults(null)
      try {
        const p = await apiGet<ShamelaPage>(`/api/shamela/page/${encodeURIComponent(id)}`)
        if (token !== pageToken.current) return
        setPage(p)
        if (bookId && bookId !== bookIdRef.current) void loadBookListsRef.current(bookId)
      } catch {
        if (token === pageToken.current) app.setToast('تعذّر تحميل الصفحة')
      } finally {
        if (token === pageToken.current) setPageLoading(false)
      }
    },
    [app],
  )
  const openPageRef = useRef(openPage)
  openPageRef.current = openPage

  const openBook = useCallback(
    async (id: number) => {
      const token = ++bookToken.current
      setBookLoading(true)
      setResults(null)
      setPage(null)
      try {
        const list = await loadBookListsRef.current(id)
        if (token !== bookToken.current) return
        if (list.length) void openPageRef.current(list[0].id)
      } catch {
        if (token === bookToken.current) app.setToast('تعذّر فتح الكتاب')
      } finally {
        if (token === bookToken.current) setBookLoading(false)
      }
    },
    [app],
  )

  const closeBook = useCallback(() => {
    bookIdRef.current = null
    setBook(null)
    setTitles([])
    setPages([])
    setPagesOffset(0)
    setPage(null)
    setResults(null)
  }, [])

  const loadMorePages = useCallback(async () => {
    const id = bookIdRef.current
    if (!id || pagesLoading) return
    const offset = pagesOffset
    setPagesLoading(true)
    try {
      const pg = await apiGet<{ pages: ShamelaPageLite[] }>(
        `/api/shamela/book/${id}/pages${qs({ limit: PAGE_LIMIT, offset })}`,
      )
      const list = pg.pages || []
      setPages((prev) => [...prev, ...list])
      setPagesOffset(offset + list.length)
    } catch {
      /* ignore */
    } finally {
      setPagesLoading(false)
    }
  }, [pagesOffset, pagesLoading])

  // Title → page: use the loaded list when possible, otherwise walk forward.
  const openPageByNumber = useCallback(
    async (n: number) => {
      const hit = pagesRef.current.find((p) => Number(p.page) === Number(n))
      if (hit) return openPageRef.current(hit.id)
      const id = bookIdRef.current
      if (!id) return
      let offset = 0
      for (let i = 0; i < 40; i++) {
        const d = await apiGet<{ pages: ShamelaPageLite[] }>(
          `/api/shamela/book/${id}/pages${qs({ limit: 500, offset })}`,
        )
        const list = d.pages || []
        if (!list.length) break
        const found = list.find((p) => Number(p.page) === Number(n))
        if (found) return openPageRef.current(found.id)
        if (Number(list[list.length - 1].page) > Number(n)) break
        offset += list.length
        if (list.length < 500) break
      }
      const near = [...pagesRef.current].reverse().find((p) => Number(p.page) <= Number(n))
      if (near) void openPageRef.current(near.id)
      else app.setToast('تعذّر تحديد الصفحة')
    },
    [app],
  )

  const goPrev = useCallback(() => {
    if (page?.prev) void openPageRef.current(page.prev.id)
  }, [page])

  const goNext = useCallback(() => {
    if (page?.next) void openPageRef.current(page.next.id)
  }, [page])

  /* ---- full-text search ---- */
  const runSearch = useCallback(
    async (q: string) => {
      const t = q.trim()
      if (t.length < 2) return
      const token = ++searchToken.current
      setSearching(true)
      try {
        const d = await apiGet<{ results: ShamelaSearchResult[] }>(
          `/api/shamela/search${qs({ q: t, limit: 60 })}`,
        )
        if (token !== searchToken.current) return
        setResults(d.results || [])
      } catch {
        if (token === searchToken.current) setResults([])
      } finally {
        if (token === searchToken.current) setSearching(false)
      }
    },
    [],
  )

  const clearSearch = useCallback(() => setResults(null), [])

  /* ---- author ---- */
  const openAuthor = useCallback(
    async (id: number) => {
      try {
        const d = await apiGet<{
          author: { id: number; name: string; death_number: number; death_text: string }
          books: { id: number; title: string; categoryName: string }[]
        }>(`/api/shamela/author/${id}`)
        const a = d.author || { name: '', death_number: 0, death_text: '' }
        const meta = [a.death_text ? 'الوفاة: ' + esc(a.death_text) : a.death_number ? 'ت ' + a.death_number : '']
          .filter(Boolean)
          .join(' · ')
        const list = (d.books || [])
          .map(
            (b) =>
              `<div class="ri"><div class="m">${esc(b.categoryName || '')}</div><div class="t">${esc(b.title || '')}</div></div>`,
          )
          .join('')
        app.info(
          'ترجمة المؤلف',
          `<div class="bio-head"><div><h3>${esc(a.name || '')}</h3><div class="bio-meta">${meta}</div></div></div>` +
            `<h4>كتبه (${d.books?.length || 0})</h4><div class="list">${list || '<div class="empty">لا توجد كتب.</div>'}</div>`,
        )
      } catch {
        app.info('ترجمة المؤلف', '<div class="empty">تعذّر تحميل الترجمة.</div>')
      }
    },
    [app],
  )

  /* ---- bookmark the current page (kind 'shamela') ---- */
  const itemId = page ? Number(String(page.id).split('-')[1]) || 0 : 0
  const bookmarked = itemId > 0 && app.isBookmarked('shamela' as Kind, itemId)
  const toggleBookmark = useCallback(async () => {
    if (!user) {
      app.setModal({ type: 'auth' })
      return
    }
    if (!page) return
    const id = Number(String(page.id).split('-')[1]) || 0
    const kind: Kind = 'shamela'
    try {
      if (app.isBookmarked(kind, id)) {
        const d = await apiGet<{ bookmarks: Bookmark[] }>('/api/me/bookmarks')
        const found = d.bookmarks.find((b) => b.kind === kind && b.item_id === id)
        if (found) await apiDelete(`/api/me/bookmarks/${found.id}`)
        app.setToast('أُزيل من المفضلة')
      } else {
        await apiPost('/api/me/bookmarks', {
          kind,
          item_id: id,
          book_id: page.book,
          title: `${page.bookName} - ص${page.page}`,
        })
        app.setToast('أُضيف إلى المفضلة')
      }
      await app.loadBookmarks()
    } catch {
      app.setToast('تعذّر حفظ المفضلة')
    }
  }, [app, user, page])

  /* ---- consume a page id handed over from the library ---- */
  useEffect(() => {
    if (!app.shamelaPage) return
    const id = app.shamelaPage
    app.openShamelaPage(null)
    void openPageRef.current(id)
  }, [app.shamelaPage, app.openShamelaPage])

  const value = useMemo<ShamelaCtx>(
    () => ({
      stats, categories, category, selectCategory,
      term, setTerm, results, searching, runSearch, clearSearch,
      books, booksTotal, booksLoading, query, filterBooks, loadMoreBooks,
      book, bookLoading, openBook, closeBook, titles, pages, pagesLoading, loadMorePages,
      page, pageLoading, openPage, openPageByNumber, goPrev, goNext,
      openAuthor, bookmarked, toggleBookmark,
    }),
    [
      stats, categories, category, selectCategory, term, results, searching, runSearch, clearSearch,
      books, booksTotal, booksLoading, query, filterBooks, loadMoreBooks, book, bookLoading, openBook, closeBook,
      titles, pages, pagesLoading, loadMorePages, page, pageLoading, openPage, openPageByNumber,
      goPrev, goNext, openAuthor, bookmarked, toggleBookmark,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useShamela(): ShamelaCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useShamela outside ShamelaProvider')
  return v
}

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  )
