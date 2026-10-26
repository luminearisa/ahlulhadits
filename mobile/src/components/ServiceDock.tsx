import React, { useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useApp } from '../store'
import { MarkupText } from '../render'
import type { HadithServices, ServiceRowLite } from '../types'
import { colors, font, radius } from '../theme'
import { Press } from '../ui'

interface Cat {
  key: string
  label: string
  count: number
  render: () => React.ReactNode
}

export default function ServiceDock() {
  const app = useApp()
  const d = app.services
  const [filter, setFilter] = useState<number | null>(null)

  const cats = useMemo<Cat[]>(
    () => (d ? buildCategories(d, app, filter, setFilter) : []),
    [d, app, filter],
  )

  if (!d || app.mode !== 'hadith' || app.source !== 'hadith') return null

  const active = cats.find((c) => c.key === app.serviceTab) || cats[0]

  return (
    <View style={styles.wrap}>
      {app.dockOpen ? (
        <View style={styles.body}>
          <ScrollView contentContainerStyle={{ padding: 12 }}>
            {active ? active.render() : <Text style={styles.empty}>لا توجد خدمات مسجلة لهذا الحديث.</Text>}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.head}>
        <Press onPress={() => app.setDockOpen(!app.dockOpen)} style={styles.toggle}>
          <Ionicons name={app.dockOpen ? 'chevron-down' : 'chevron-up'} size={18} color={colors.inkSoft} />
        </Press>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {cats.map((c) => (
            <Press
              key={c.key}
              onPress={() => app.setServiceTab(c.key)}
              style={[styles.tab, c.key === active?.key ? styles.tabActive : null]}
            >
              <Text style={[styles.tabText, c.key === active?.key ? styles.tabTextActive : null]}>
                {c.label} ({c.count})
              </Text>
            </Press>
          ))}
          {!cats.length ? <Text style={styles.tabText}>لا توجد خدمات</Text> : null}
        </ScrollView>
      </View>
    </View>
  )
}

/* ------------------------------------------------------------------ */

function Row({ r, onPress }: { r: ServiceRowLite; onPress: () => void }) {
  const app = useApp()
  const tarf = String(r.tarf || '').trim() || '(بدون طرف)'
  const bk = [app.bookTitleOf(r.bookId), r.number ? '#' + r.number : '', r.part ? `ج${r.part}` : '', r.page ? `ص${r.page}` : '']
    .filter(Boolean)
    .join(' · ')
  return (
    <Press onPress={onPress} style={styles.row}>
      <Text style={styles.rowTarf} numberOfLines={2}>
        {tarf}
      </Text>
      <View style={styles.rowMeta}>
        <Text style={styles.rowBook} numberOfLines={1}>
          {bk}
        </Text>
        {r.label ? <Text style={styles.rowLabel}>{r.label}</Text> : null}
        {r.score != null ? <Text style={styles.rowScore}>{Math.round(Number(r.score) * 100)}%</Text> : null}
      </View>
    </Press>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  )
}

function buildCategories(
  d: HadithServices,
  app: ReturnType<typeof useApp>,
  filter: number | null,
  setFilter: (n: number | null) => void,
): Cat[] {
  const cats: Cat[] = []
  const add = (key: string, label: string, count: number, render: () => React.ReactNode) => {
    if (count > 0) cats.push({ key, label, count, render })
  }
  const parallelRows = (list: ServiceRowLite[]) => (
    <View style={{ gap: 6 }}>
      {(list || []).slice(0, 80).map((r) => (
        <Row key={`${r.kind || 'h'}-${r.id}`} r={r} onPress={() => app.go(r.id, r.kind || 'hadith')} />
      ))}
    </View>
  )

  // Takhrij
  {
    const books = d.takhrijBooks || []
    let list = d.parallels || []
    if (filter) list = list.filter((r) => Number(r.bookId) === Number(filter))
    add(
      'takhrij',
      'التخريج',
      (books.length ? 1 : 0) + (d.parallels?.length || 0),
      () => (
        <View style={{ gap: 10 }}>
          {books.length ? (
            <Section title={`كتب التخريج (${books.length})`}>
              <View style={{ gap: 6 }}>
                {books.map((b) => (
                  <Press key={b.bookId} onPress={() => setFilter(b.bookId)} style={styles.row}>
                    <Text style={styles.rowTarf}>{b.title}</Text>
                    <View style={styles.rowMeta}>
                      <Text style={styles.rowBook}>{b.author || ''}</Text>
                      <Text style={styles.rowScore}>{b.n || 0}</Text>
                    </View>
                  </Press>
                ))}
              </View>
            </Section>
          ) : null}
          <Section title={filter ? `أطراف في: كتاب ${filter}` : 'أطراف الأحاديث المقارنة'}>
            {list.length ? parallelRows(list) : <Text style={styles.empty}>لا توجد نتائج.</Text>}
          </Section>
          {filter ? (
            <Press onPress={() => setFilter(null)} style={styles.clear}>
              <Text style={styles.clearText}>عرض جميع الكتب</Text>
            </Press>
          ) : null}
        </View>
      ),
    )
  }

  add('ahkam', 'الأحكام', d.judgments?.length || 0, () => (
    <Section title={`أحكام العلماء (${d.judgments.length})`}>
      <View style={{ gap: 6 }}>
        {d.judgments.map((j, i) => (
          <Press
            key={i}
            onPress={() => j.sid && app.go(j.sid, 'service')}
            style={styles.row}
          >
            <Text style={styles.rowTarf}>{j.say || ''}</Text>
            <View style={styles.rowMeta}>
              <Text style={styles.rowBook}>{j.scientist || 'حكم'}</Text>
            </View>
          </Press>
        ))}
      </View>
    </Section>
  ))

  add('asanid', 'الأسانيد', d.isnads?.length || 0, () => (
    <Section title={`الأسانيد (${d.isnads.length})`}>
      <View style={{ gap: 10 }}>
        {d.isnads.map((s) => (
          <View key={s.id} style={styles.chain}>
            <Text style={styles.chainNames}>
              {(s.chain || []).map((r, i) => (
                <Text key={r.id}>
                  {i ? ' ← ' : ''}
                  <Text style={styles.chainLink} onPress={() => void app.openRawyById(r.id)}>
                    {r.name}
                  </Text>
                </Text>
              ))}
            </Text>
            <Text style={styles.chainMeta}>
              {(s.typeNames || []).join(' · ') || 'سند'}
              {s.hcount ? ` · ${Number(s.hcount).toLocaleString('en-US')} حديث` : ''}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  ))

  add('matn', 'المتون', d.comparisons?.length || 0, () => (
    <Section title="المتون المقارنة">{parallelRows(d.comparisons || [])}</Section>
  ))

  add('shawahed', 'الشواهد', d.shawahedItems?.length || 0, () => (
    <Section title="الشواهد والمتابعات">{parallelRows(d.shawahedItems || [])}</Section>
  ))

  add('subjects', 'الموضوعات', d.subjects?.length || 0, () => (
    <Section title={`الموضوعات (${d.subjects.length})`}>
      <View style={{ gap: 6 }}>
        {d.subjects.map((s) => (
          <Press key={s.id} onPress={() => void app.openSubject(s.id)} style={styles.row}>
            <Text style={styles.rowTarf}>{s.title || ''}</Text>
          </Press>
        ))}
      </View>
    </Section>
  ))

  add('compound', 'المتون المجمعة', d.compound?.length || 0, () => (
    <View style={{ gap: 10 }}>
      {d.compound.map((x) => (
        <Section key={x.id} title={`متن مجمع ${x.id}`}>
          <MarkupText raw={x.matn || ''} ctx={app.mctx} style={{ fontFamily: font.arabic, fontSize: 16, lineHeight: 28, textAlign: 'right' }} />
        </Section>
      ))}
    </View>
  ))

  for (const g of d.groups || []) {
    if (!g.items?.length) continue
    cats.push({
      key: 'g' + g.type,
      label: g.title || 'خدمة ' + g.type,
      count: g.items.length,
      render: () => (
        <Section title={`${g.title} (${g.items.length})`}>
          <View style={{ gap: 6 }}>
            {g.items.map((x) => (
              <Press key={x.sid} onPress={() => app.go(x.sid, 'service')} style={styles.row}>
                <Text style={styles.rowTarf} numberOfLines={2}>
                  {x.tarf || x.snippet || ''}
                </Text>
                <View style={styles.rowMeta}>
                  <Text style={styles.rowBook}>{[x.bookName, x.page ? `ص${x.page}` : ''].filter(Boolean).join(' · ')}</Text>
                </View>
              </Press>
            ))}
          </View>
        </Section>
      ),
    })
  }

  const total =
    (d.parallels?.length || 0) +
    (d.judgments?.length || 0) +
    (d.isnads?.length || 0) +
    (d.groups || []).reduce((n, g) => n + (g.items?.length || 0), 0)
  if (total > 0) {
    cats.push({
      key: 'all',
      label: 'الكل',
      count: total,
      render: () => (
        <View style={{ gap: 12 }}>
          <Section title="التخريج والمقارنة">{parallelRows(d.parallels || [])}</Section>
          {d.judgments?.length ? (
            <Section title="الأحكام">
              <View style={{ gap: 6 }}>
                {d.judgments.map((j, i) => (
                  <Press key={i} onPress={() => j.sid && app.go(j.sid, 'service')} style={styles.row}>
                    <Text style={styles.rowTarf}>{j.say || ''}</Text>
                    <View style={styles.rowMeta}>
                      <Text style={styles.rowBook}>{j.scientist || ''}</Text>
                    </View>
                  </Press>
                ))}
              </View>
            </Section>
          ) : null}
          {d.subjects?.length ? (
            <Section title="الموضوعات">
              <View style={{ gap: 6 }}>
                {d.subjects.map((s) => (
                  <Press key={s.id} onPress={() => void app.openSubject(s.id)} style={styles.row}>
                    <Text style={styles.rowTarf}>{s.title || ''}</Text>
                  </Press>
                ))}
              </View>
            </Section>
          ) : null}
        </View>
      ),
    })
  }

  return cats
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 6 },
  toggle: { padding: 6 },
  tabs: { gap: 6, paddingHorizontal: 4, alignItems: 'center' },
  tab: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  tabActive: { backgroundColor: colors.accent },
  tabText: { fontSize: 12, color: colors.inkSoft, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
  body: {
    maxHeight: 280,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    backgroundColor: colors.surfaceAlt,
  },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: colors.accent, textAlign: 'right' },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 10,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  rowTarf: { fontSize: 14, color: colors.ink, textAlign: 'right', fontFamily: font.arabic, lineHeight: 24 },
  rowMeta: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  rowBook: { fontSize: 11, color: colors.inkSoft, flex: 1, textAlign: 'right' },
  rowLabel: { fontSize: 11, color: colors.accent },
  rowScore: { fontSize: 11, color: colors.inkSoft },
  empty: { color: colors.inkSoft, textAlign: 'center', padding: 16, fontSize: 13 },
  clear: { alignSelf: 'center', paddingVertical: 8 },
  clearText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  chain: { gap: 3, backgroundColor: colors.surface, borderRadius: radius.md, padding: 10 },
  chainNames: { fontSize: 14, lineHeight: 26, textAlign: 'right', fontFamily: font.arabic, color: colors.ink },
  chainLink: { color: colors.rawy, textDecorationLine: 'underline' },
  chainMeta: { fontSize: 11, color: colors.inkSoft, textAlign: 'right' },
})
