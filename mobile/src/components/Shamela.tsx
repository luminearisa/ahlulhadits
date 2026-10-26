import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { apiGet, qs } from '../api'
import { useApp } from '../store'
import { plainText } from '../render'
import type { ShamelaBook, ShamelaCategory, ShamelaPageRow, ShamelaTitleNode } from '../types'
import { colors, font, radius } from '../theme'
import { Empty, IconBtn, Press, Spinner } from '../ui'

const PAGE_LIMIT = 50

/* ------------------------------------------------------------------ */
/* Browse (drawer side): categories + searchable / paginated books     */
/* ------------------------------------------------------------------ */

export function ShamelaBrowse() {
  const app = useApp()
  const [cats, setCats] = useState<ShamelaCategory[]>([])
  const [cat, setCat] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [books, setBooks] = useState<ShamelaBook[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const offsetRef = useRef(0)

  useEffect(() => {
    apiGet<{ categories: ShamelaCategory[] }>('/api/shamela/categories')
      .then((d) => setCats(d.categories || []))
      .catch(() => setCats([]))
  }, [])

  const load = useCallback(
    async (reset: boolean) => {
      const offset = reset ? 0 : offsetRef.current
      if (reset) setLoading(true)
      else setLoadingMore(true)
      try {
        const d = await apiGet<{ total: number; books: ShamelaBook[] }>(
          `/api/shamela/books${qs({
            category: cat ?? undefined,
            q: q.trim() || undefined,
            limit: 30,
            offset,
          })}`,
        )
        const list = d.books || []
        offsetRef.current = offset + list.length
        setTotal(d.total || 0)
        setBooks((prev) => (reset ? list : [...prev, ...list]))
      } catch {
        if (reset) {
          setBooks([])
          setTotal(0)
        }
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [cat, q],
  )

  useEffect(() => {
    const h = setTimeout(() => void load(true), q.trim() ? 350 : 0)
    return () => clearTimeout(h)
  }, [load, q])

  return (
    <View style={styles.browseWrap}>
      <View style={styles.browseHead}>
        <View style={styles.search}>
          <Ionicons name="search" size={15} color={colors.inkFaint} />
          <TextInput
            style={styles.searchInput}
            placeholder="ابحث في الكتب…"
            placeholderTextColor={colors.inkFaint}
            value={q}
            onChangeText={setQ}
            textAlign="right"
          />
        </View>
        <IconBtn
          name="text-outline"
          size={18}
          label="في النصوص"
          onPress={() => app.setModal({ type: 'shamela-search' })}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cats}
      >
        <Press onPress={() => setCat(null)} style={[styles.cat, cat === null ? styles.catActive : null]}>
          <Text style={[styles.catText, cat === null ? styles.catTextActive : null]}>الكل</Text>
        </Press>
        {cats.map((c) => (
          <Press
            key={c.id}
            onPress={() => setCat(c.id)}
            style={[styles.cat, cat === c.id ? styles.catActive : null]}
          >
            <Text style={[styles.catText, cat === c.id ? styles.catTextActive : null]} numberOfLines={1}>
              {c.name}
            </Text>
          </Press>
        ))}
      </ScrollView>

      <FlatList
        data={books}
        keyExtractor={(b) => String(b.id)}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={
          total ? <Text style={styles.count}>{total.toLocaleString('en-US')} كتاب</Text> : undefined
        }
        ListEmptyComponent={loading ? <Spinner /> : <Empty text="لا توجد كتب." />}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!loading && !loadingMore && books.length < total) void load(false)
        }}
        ListFooterComponent={loadingMore ? <Spinner /> : undefined}
        renderItem={({ item }) => (
          <Press
            onPress={() => void app.openShamelaBook(item.id)}
            style={[styles.bookRow, app.shamelaBook?.id === item.id ? styles.bookRowActive : null]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.bookTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.bookMeta} numberOfLines={1}>
                {[item.author, item.authorDeath ? 'ت ' + item.authorDeath : '', item.categoryName]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Ionicons name="chevron-back" size={15} color={colors.inkSoft} />
          </Press>
        )}
      />
    </View>
  )
}

/* ------------------------------------------------------------------ */
/* Reader (main area): book header, chapters / pages, page body + foot */
/* ------------------------------------------------------------------ */

type Tab = 'content' | 'titles' | 'pages'

export function ShamelaReader() {
  const app = useApp()
  const book = app.shamelaBook
  const page = app.shamelaPage
  const [tab, setTab] = useState<Tab>('content')
  const [titles, setTitles] = useState<ShamelaTitleNode[]>([])
  const [pages, setPages] = useState<ShamelaPageRow[]>([])
  const [more, setMore] = useState(false)
  const scrollRef = useRef<ScrollViewInstance | null>(null)

  const bookId = book?.id ?? null

  useEffect(() => {
    if (!bookId) {
      setTitles([])
      setPages([])
      return
    }
    let alive = true
    setTitles([])
    setPages([])
    void (async () => {
      try {
        const [t, p] = await Promise.all([
          apiGet<{ titles: ShamelaTitleNode[] }>(`/api/shamela/book/${bookId}/titles`),
          apiGet<{ pages: ShamelaPageRow[] }>(
            `/api/shamela/book/${bookId}/pages${qs({ limit: PAGE_LIMIT, offset: 0 })}`,
          ),
        ])
        if (!alive) return
        setTitles(t.titles || [])
        setPages(p.pages || [])
      } catch {
        /* ignore */
      }
    })()
    return () => {
      alive = false
    }
  }, [bookId])

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }, [page?.id])

  const loadMore = async () => {
    if (!bookId || more) return
    setMore(true)
    try {
      const d = await apiGet<{ pages: ShamelaPageRow[] }>(
        `/api/shamela/book/${bookId}/pages${qs({ limit: PAGE_LIMIT, offset: pages.length })}`,
      )
      setPages((prev) => [...prev, ...(d.pages || [])])
    } catch {
      /* ignore */
    } finally {
      setMore(false)
    }
  }

  const bodyStyle = { fontSize: 17.5 * app.zoom, lineHeight: 30 * app.zoom, fontFamily: font.arabic }
  const footStyle = { fontSize: 13 * app.zoom, lineHeight: 24 * app.zoom, fontFamily: font.arabic }

  const tabs = useMemo<[Tab, string][]>(
    () => [
      ['content', 'المحتوى'],
      ['titles', `الفهرس${titles.length ? ` (${titles.length})` : ''}`],
      ['pages', `الصفحات${pages.length ? ` (${pages.length})` : ''}`],
    ],
    [titles.length, pages.length],
  )

  return (
    <View style={styles.readerWrap}>
      <View style={styles.head}>
        <IconBtn
          name="chevron-forward"
          onPress={() => page?.prev && void app.openShamelaPage(page.prev.id)}
          disabled={!page?.prev}
        />
        <View style={styles.headMid}>
          <Text style={styles.title} numberOfLines={2}>
            {book?.title || app.head}
          </Text>
          <Text style={styles.pill}>{app.pageIndicator}</Text>
        </View>
        <IconBtn
          name="chevron-back"
          onPress={() => page?.next && void app.openShamelaPage(page.next.id)}
          disabled={!page?.next}
        />
      </View>

      <View style={styles.tabsRow}>
        {tabs.map(([key, label]) => (
          <Press key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key ? styles.tabActive : null]}>
            <Text style={[styles.tabText, tab === key ? styles.tabTextActive : null]}>{label}</Text>
          </Press>
        ))}
      </View>

      {app.loading ? <View style={styles.loadbar} /> : null}

      <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll} style={styles.scrollWrap}>
        {!book && !page ? (
          <View style={styles.center}>
            <Ionicons name="library-outline" size={44} color={colors.accent} />
            <Text style={styles.brand}>المكتبة الشاملة</Text>
            <Text style={styles.hint}>اختر كتابًا من القائمة لبدء القراءة.</Text>
          </View>
        ) : tab === 'content' ? (
          <View style={styles.paper}>
            {book ? <BookHead book={book} /> : null}
            {page ? (
              <>
                <View style={styles.metaRow}>
                  <Text style={styles.pageChip}>
                    {page.part ? `الجزء ${page.part}` : ''} {page.page ? `· صفحة ${page.page}` : ''}
                  </Text>
                </View>
                <Text style={bodyStyle} suppressHighlighting>
                  {plainText(page.body || '')}
                </Text>
                {page.foot ? (
                  <View style={styles.foot}>
                    <Text style={styles.footTitle}>الحواشي</Text>
                    <Text style={footStyle}>{plainText(page.foot)}</Text>
                  </View>
                ) : null}
              </>
            ) : (
              <Text style={styles.placeholder}>لا يوجد نص لهذه الصفحة.</Text>
            )}
          </View>
        ) : tab === 'titles' ? (
          titles.length ? (
            titles.map((t) => (
              <Press key={t.id} onPress={() => void app.openShamelaPage(String(t.id))} style={styles.listRow}>
                <Text style={styles.listMeta}>صفحة {t.page}</Text>
                <Text style={styles.listTitle}>{plainText(t.body || '') || '(بدون عنوان)'}</Text>
              </Press>
            ))
          ) : (
            <Empty text="لا يوجد فهرس." />
          )
        ) : pages.length ? (
          <>
            {pages.map((p) => (
              <Press
                key={p.id}
                onPress={() => void app.openShamelaPage(String(p.id))}
                style={[styles.listRow, page?.id === p.id ? styles.listRowActive : null]}
              >
                <Text style={styles.listMeta}>
                  {p.part ? `ج${p.part} · ` : ''}صفحة {p.page}
                </Text>
                <Text style={styles.listTitle} numberOfLines={2}>
                  {plainText(p.body || '').slice(0, 160) || '(بدون نص)'}
                </Text>
              </Press>
            ))}
            <Press onPress={() => void loadMore()} style={styles.moreBtn} disabled={more}>
              {more ? <Spinner /> : <Text style={styles.moreText}>تحميل المزيد</Text>}
            </Press>
          </>
        ) : (
          <Empty text="لا توجد صفحات." />
        )}
      </ScrollView>
    </View>
  )
}

function BookHead({ book }: { book: NonNullable<ReturnType<typeof useApp>['shamelaBook']> }) {
  const meta = [
    book.author,
    book.printed,
    book.date,
    book.authorList?.map((a) => `${a.name}${a.death ? ` (ت ${a.death})` : ''}`).join('، '),
    book.pageCount ? `${book.pageCount} صفحة` : '',
  ].filter(Boolean)
  return (
    <View style={styles.bookHead}>
      <Text style={styles.bookHeadTitle}>{book.title}</Text>
      {book.categoryName ? <Text style={styles.bookHeadCat}>{book.categoryName}</Text> : null}
      {meta.length ? <Text style={styles.bookHeadMeta}>{meta.join(' · ')}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  /* browse */
  browseWrap: { flex: 1, backgroundColor: colors.surfaceAlt },
  browseHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, padding: 10, paddingBottom: 6 },
  search: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    gap: 6,
  },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 13.5, color: colors.ink },
  cats: { gap: 6, paddingHorizontal: 10, paddingBottom: 8, alignItems: 'center' },
  cat: {
    maxWidth: 160,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  catActive: { backgroundColor: colors.accent },
  catText: { fontSize: 12, color: colors.inkSoft },
  catTextActive: { color: '#fff', fontWeight: '700' },
  count: { fontSize: 11, color: colors.inkSoft, textAlign: 'right', paddingHorizontal: 12, paddingVertical: 6 },
  bookRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  bookRowActive: { backgroundColor: colors.accentSoft },
  bookTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink, textAlign: 'right' },
  bookMeta: { fontSize: 11, color: colors.inkSoft, textAlign: 'right', marginTop: 2 },

  /* reader */
  readerWrap: { flex: 1, backgroundColor: colors.bg },
  head: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  headMid: { flex: 1, alignItems: 'center' },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  pill: { fontSize: 11, color: colors.inkSoft, marginTop: 2 },
  tabsRow: {
    flexDirection: 'row-reverse',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.05)' },
  tabActive: { backgroundColor: colors.accent },
  tabText: { fontSize: 12, color: colors.inkSoft, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
  loadbar: { height: 3, backgroundColor: colors.accent, opacity: 0.8 },
  scrollWrap: { flex: 1 },
  scroll: { padding: 14, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 10 },
  brand: { fontFamily: font.arabicBold, fontSize: 30, color: colors.accent, marginTop: 6 },
  hint: { color: colors.inkSoft, textAlign: 'center', fontSize: 14 },
  paper: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    shadowColor: colors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  bookHead: { gap: 4, paddingBottom: 12, marginBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  bookHeadTitle: { fontSize: 19, fontFamily: font.arabicBold, color: colors.ink, textAlign: 'right' },
  bookHeadCat: { fontSize: 12, color: colors.accent, textAlign: 'right', fontWeight: '700' },
  bookHeadMeta: { fontSize: 12, color: colors.inkSoft, textAlign: 'right', lineHeight: 20 },
  metaRow: { flexDirection: 'row-reverse', marginBottom: 8 },
  pageChip: { fontSize: 11.5, color: colors.accent, fontWeight: '700' },
  foot: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    gap: 6,
  },
  footTitle: { fontSize: 12.5, fontWeight: '800', color: colors.inkSoft, textAlign: 'right' },
  placeholder: { color: colors.inkSoft, textAlign: 'center', padding: 20 },
  listRow: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 11,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    marginBottom: 8,
  },
  listRowActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  listMeta: { fontSize: 11, color: colors.inkSoft, textAlign: 'right' },
  listTitle: { fontSize: 14, color: colors.ink, textAlign: 'right', fontFamily: font.arabic, lineHeight: 24 },
  moreBtn: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20 },
  moreText: { color: colors.accent, fontSize: 13, fontWeight: '700' },
})
