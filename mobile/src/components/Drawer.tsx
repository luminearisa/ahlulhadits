import React, { useEffect, useMemo, useState } from 'react'
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { apiGet, qs } from '../api'
import { useApp } from '../store'
import type { BookRow, Mode, TreeRow } from '../types'
import { colors, radius } from '../theme'
import { Empty, Press, Spinner } from '../ui'
import { ShamelaBrowse } from './Shamela'

const childrenUrl = (mode: Mode, bookId: number, parent: number) =>
  mode === 'service'
    ? `/api/corpus/service/${bookId}/children${qs({ parent })}`
    : `/api/corpus/book/${bookId}/children${qs({ parent })}`

function label(r: TreeRow): string {
  return (r.tarf || '').trim() || (r.chapter || '').trim() || (r.section || '').trim() || '(بدون عنوان)'
}

export default function Drawer() {
  const app = useApp()
  const [filter, setFilter] = useState('')
  const [rows, setRows] = useState<TreeRow[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [openBook, setOpenBook] = useState<number | null>(null)

  const list = useMemo(() => {
    const f = filter.trim()
    if (!f) return app.books
    return app.books.filter((b) => (b.title || '').includes(f))
  }, [app.books, filter])

  const openBookNode = async (b: BookRow) => {
    if (openBook === b.id) {
      setOpenBook(null)
      return
    }
    setOpenBook(b.id)
    setLoading(true)
    setRows(null)
    try {
      let l = await apiGet<TreeRow[]>(childrenUrl(app.mode, b.id, 0))
      if (l.length === 1 && l[0].isLeaf === 0) {
        const deeper = await apiGet<TreeRow[]>(childrenUrl(app.mode, b.id, l[0].id))
        if (deeper.length) l = deeper
      }
      setRows(l)
    } catch {
      setRows([])
    } finally {
      setLoading(false)
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={styles.srcSeg}>
          <Press
            onPress={() => app.setSource('hadith')}
            style={[styles.segBtn, app.source === 'hadith' ? styles.segActive : null]}
          >
            <Text style={[styles.segText, app.source === 'hadith' ? styles.segTextActive : null]}>
              جامع السنة النبوية
            </Text>
          </Press>
          <Press
            onPress={() => app.setSource('shamela')}
            style={[styles.segBtn, app.source === 'shamela' ? styles.segActive : null]}
          >
            <Text style={[styles.segText, app.source === 'shamela' ? styles.segTextActive : null]}>
              المكتبة الشاملة
            </Text>
          </Press>
        </View>

        {app.source === 'hadith' ? (
          <>
            <View style={styles.seg}>
              <Press
                onPress={() => void app.switchMode('hadith')}
                style={[styles.segBtn, app.mode === 'hadith' ? styles.segActive : null]}
              >
                <Text style={[styles.segText, app.mode === 'hadith' ? styles.segTextActive : null]}>كتب المتون</Text>
              </Press>
              <Press
                onPress={() => void app.switchMode('service')}
                style={[styles.segBtn, app.mode === 'service' ? styles.segActive : null]}
              >
                <Text style={[styles.segText, app.mode === 'service' ? styles.segTextActive : null]}>الكتب الخدمية</Text>
              </Press>
            </View>
            <View style={styles.search}>
              <Ionicons name="search" size={15} color={colors.inkFaint} />
              <TextInput
                style={styles.searchInput}
                placeholder="تصفية الكتب…"
                placeholderTextColor={colors.inkFaint}
                value={filter}
                onChangeText={setFilter}
                textAlign="right"
              />
            </View>
          </>
        ) : null}
      </View>

      {app.source === 'shamela' ? (
        <ShamelaBrowse />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(b) => String(b.id)}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListEmptyComponent={<Empty text="لا توجد كتب." />}
          renderItem={({ item }) => (
            <View>
              <Press
                onPress={() => void openBookNode(item)}
                style={[styles.bookRow, app.book?.id === item.id ? styles.bookRowActive : null]}
              >
                <Ionicons
                  name={openBook === item.id ? 'chevron-down' : 'chevron-forward'}
                  size={15}
                  color={colors.inkSoft}
                />
                <Text style={styles.bookTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                {typeof item.leaves === 'number' ? <Text style={styles.bookCount}>{item.leaves}</Text> : null}
              </Press>
              {openBook === item.id ? (
                loading ? (
                  <View style={styles.loading}>
                    <Spinner />
                  </View>
                ) : (
                  (rows || []).map((r) => (
                    <SubNode key={r.id} row={r} bookId={item.id} mode={app.mode} level={1} />
                  ))
                )
              ) : null}
            </View>
          )}
        />
      )}
    </View>
  )
}

function SubNode({ row, bookId, mode, level }: { row: TreeRow; bookId: number; mode: Mode; level: number }) {
  const app = useApp()
  const [open, setOpen] = useState(false)
  const [kids, setKids] = useState<TreeRow[] | null>(null)
  const [loading, setLoading] = useState(false)
  const active = app.current?.id === row.id && !app.current?.isChapter
  const marked = app.isBookmarked(mode, row.id)

  const expand = async () => {
    setOpen(true)
    if (kids === null && !loading) {
      setLoading(true)
      try {
        setKids(await apiGet<TreeRow[]>(childrenUrl(mode, bookId, row.id)))
      } finally {
        setLoading(false)
      }
    }
  }

  const onClick = async () => {
    if (row.isLeaf === 1) app.go(row.id, mode)
    else {
      app.go(row.id, mode)
      if (!open) await expand()
    }
  }

  return (
    <View>
      <Press
        onPress={() => void onClick()}
        style={[styles.nodeRow, { marginStart: 10 + (level - 1) * 14 }, active ? styles.nodeActive : null]}
      >
        <Press
          onPress={() => (open ? setOpen(false) : void expand())}
          hitSlop={8}
          style={styles.twist}
        >
          {row.isLeaf === 1 ? null : (
            <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={13} color={colors.inkFaint} />
          )}
        </Press>
        <Text style={[styles.nodeText, active ? styles.nodeTextActive : null]} numberOfLines={1}>
          {label(row)}
        </Text>
        {marked ? <Ionicons name="star" size={12} color={colors.gold} style={{ marginStart: 4 }} /> : null}
        {row.number ? <Text style={styles.num}>{row.number}</Text> : null}
      </Press>
      {open ? (
        loading ? (
          <View style={styles.loading}>
            <Spinner />
          </View>
        ) : (
          (kids || []).map((k) => <SubNode key={k.id} row={k} bookId={bookId} mode={mode} level={level + 1} />)
        )
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surfaceAlt },
  head: {
    padding: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  seg: { flexDirection: 'row-reverse', backgroundColor: 'rgba(0,0,0,0.05)', borderRadius: radius.md, padding: 3 },
  srcSeg: {
    flexDirection: 'row-reverse',
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: 3,
  },
  segBtn: { flex: 1, paddingVertical: 7, borderRadius: radius.sm + 2, alignItems: 'center' },
  segActive: { backgroundColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3 },
  segText: { fontSize: 12.5, color: colors.inkSoft, fontWeight: '600' },
  segTextActive: { color: colors.accent },
  search: {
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
  bookRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  bookRowActive: { backgroundColor: colors.accentSoft },
  bookTitle: { flex: 1, fontSize: 13.5, fontWeight: '700', color: colors.ink, textAlign: 'right' },
  bookCount: { fontSize: 10.5, color: colors.inkSoft },
  nodeRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    gap: 5,
  },
  nodeActive: { backgroundColor: colors.accentSoft, borderRadius: radius.sm },
  twist: { width: 18, alignItems: 'center' },
  nodeText: { flex: 1, fontSize: 12.5, color: colors.ink, textAlign: 'right' },
  nodeTextActive: { color: colors.accent, fontWeight: '700' },
  num: { fontSize: 10, color: colors.inkSoft },
  loading: { paddingVertical: 14 },
})
