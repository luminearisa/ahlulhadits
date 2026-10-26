import React, { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { apiDelete, apiGet, apiPost } from '../api'
import { useApp } from '../store'
import { useAuth } from '../auth'
import { MarkupText, plainText } from '../render'
import type { Bookmark, HistoryRow, Mode, Note, Rawy, RawyRow, SearchRow, ShamelaSearchRow } from '../types'
import { colors, font, radius } from '../theme'
import { Btn, Empty, ModalCard, ModalHead, Press } from '../ui'

export default function Modals() {
  const app = useApp()
  if (app.modal.type === 'none') return null
  const close = () => app.setModal({ type: 'none' })

  switch (app.modal.type) {
    case 'search':
      return <SearchModal onClose={close} />
    case 'rawysearch':
      return <RawySearchModal onClose={close} />
    case 'compare':
      return <CompareModal onClose={close} />
    case 'library':
      return <LibraryModal onClose={close} initial={app.modal.tab} />
    case 'settings':
      return <SettingsModal onClose={close} />
    case 'info':
      return (
        <SimpleModal title={app.modal.title} onClose={close}>
          <Text style={styles.infoText}>{app.modal.text}</Text>
        </SimpleModal>
      )
    case 'rawy':
      return <RawyModal onClose={close} rawy={app.modal.rawy} />
    case 'gharib':
      return <GharibModal onClose={close} title={app.modal.title} />
    case 'ayah':
      return <AyahModal onClose={close} />
    case 'alam':
      return <AlamModal onClose={close} />
    case 'subject':
      return <SubjectModal onClose={close} />
    case 'page':
      return <PageModal onClose={close} />
    case 'edition':
      return <EditionModal onClose={close} />
    case 'stats':
      return <StatsModal onClose={close} />
    case 'definitions':
      return <DefinitionsModal onClose={close} />
    case 'shamela-search':
      return <ShamelaSearchModal onClose={close} />
    default:
      return null
  }
}

/* ---------------- shared ---------------- */

function SimpleModal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <ModalCard onClose={onClose}>
      <ModalHead title={title} onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 14 }}>{children}</ScrollView>
    </ModalCard>
  )
}

function NavRow({ meta, title, onPress }: { meta?: string; title: string; onPress?: () => void }) {
  return (
    <Press onPress={onPress} style={styles.navRow}>
      <Text style={styles.navTitle}>{title}</Text>
      {meta ? <Text style={styles.navMeta}>{meta}</Text> : null}
    </Press>
  )
}

/* ---------------- search ---------------- */

function SearchModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<SearchRow[] | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (q: string) => {
    const t = q.trim()
    if (t.length < 2) return
    setBusy(true)
    try {
      const res = await apiGet<{ results: SearchRow[] }>(`/api/corpus/search?q=${encodeURIComponent(t)}`)
      setResults(res.results || [])
    } catch {
      setResults([])
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalCard onClose={onClose}>
      <ModalHead title="بحث في النصوص" onClose={onClose} />
      <View style={styles.searchBox}>
        <TextInput
          style={styles.searchInput}
          placeholder="اكتب كلمة أو عبارة…"
          placeholderTextColor={colors.inkFaint}
          value={term}
          onChangeText={setTerm}
          onSubmitEditing={() => void run(term)}
          returnKeyType="search"
          textAlign="right"
        />
        <Btn title="بحث" onPress={() => void run(term)} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 0 }}>
        {busy ? <Text style={styles.busyText}>جارٍ البحث…</Text> : null}
        {results && !results.length && !busy ? <Empty text="لا توجد نتائج" /> : null}
        {(results || []).map((r) => {
          const snip = plainText((r.snip || '').replace(/\[\[\[|\]\]\]/g, ''))
          const type = r.isLeaf ? (r.kind === 'service' ? 'شرح' : 'حديث') : r.kind === 'service' ? 'باب شرح' : 'باب'
          const second = r.isLeaf ? r.page : r.number
          const meta = [type, r.bookName, second ? 'رقم ' + second : '', r.section, r.chapter].filter(Boolean).join(' · ')
          return (
            <Press
              key={r.kind + '-' + r.id}
              style={styles.navRow}
              onPress={() => {
                onClose()
                app.go(r.id, (r.kind === 'service' ? 'service' : 'hadith') as Mode)
              }}
            >
              <Text style={styles.navMeta}>{meta}</Text>
              <Text style={styles.snippet} numberOfLines={3}>
                {snip}
              </Text>
            </Press>
          )
        })}
      </ScrollView>
    </ModalCard>
  )
}

/* ---------------- shamela search ---------------- */

function ShamelaSearchModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<ShamelaSearchRow[] | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (q: string) => {
    const t = q.trim()
    if (t.length < 2) return
    setBusy(true)
    try {
      const res = await apiGet<{ results: ShamelaSearchRow[] }>(
        `/api/shamela/search?q=${encodeURIComponent(t)}&limit=50`,
      )
      setResults(res.results || [])
    } catch {
      setResults([])
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalCard onClose={onClose}>
      <ModalHead title="بحث في المكتبة الشاملة" onClose={onClose} />
      <View style={styles.searchBox}>
        <TextInput
          style={styles.searchInput}
          placeholder="اكتب كلمة أو عبارة…"
          placeholderTextColor={colors.inkFaint}
          value={term}
          onChangeText={setTerm}
          onSubmitEditing={() => void run(term)}
          returnKeyType="search"
          textAlign="right"
        />
        <Btn title="بحث" onPress={() => void run(term)} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 0 }}>
        {busy ? <Text style={styles.busyText}>جارٍ البحث…</Text> : null}
        {results && !results.length && !busy ? <Empty text="لا توجد نتائج" /> : null}
        {(results || []).map((r) => {
          const snip = plainText((r.snip || '').replace(/\[\[\[|\]\]\]/g, ''))
          const meta = [r.bookName, r.page ? 'صفحة ' + r.page : ''].filter(Boolean).join(' · ')
          return (
            <Press
              key={String(r.id)}
              style={styles.navRow}
              onPress={() => {
                onClose()
                app.setSource('shamela')
                void app.openShamelaPage(String(r.id))
              }}
            >
              <Text style={styles.navMeta}>{meta}</Text>
              <Text style={styles.snippet} numberOfLines={3}>
                {snip}
              </Text>
            </Press>
          )
        })}
      </ScrollView>
    </ModalCard>
  )
}

/* ---------------- rawy search ---------------- */

function RawySearchModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  const [term, setTerm] = useState('')
  const [rows, setRows] = useState<RawyRow[] | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (q: string) => {
    const t = q.trim()
    if (t.length < 2) return
    setBusy(true)
    try {
      const d = await apiGet<{ results: RawyRow[] }>(`/api/corpus/rawysearch?q=${encodeURIComponent(t)}`)
      setRows(d.results || [])
    } catch {
      setRows([])
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalCard onClose={onClose}>
      <ModalHead title="بحث في الرواة" onClose={onClose} />
      <View style={styles.searchBox}>
        <TextInput
          style={styles.searchInput}
          placeholder="اسم الراوي…"
          placeholderTextColor={colors.inkFaint}
          value={term}
          onChangeText={setTerm}
          onSubmitEditing={() => void run(term)}
          returnKeyType="search"
          textAlign="right"
        />
        <Btn title="بحث" onPress={() => void run(term)} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 0 }}>
        {busy ? <Text style={styles.busyText}>جارٍ البحث…</Text> : null}
        {(rows || []).map((r) => (
          <NavRow
            key={r.id}
            meta={[r.kunia, r.death ? 'ت ' + r.death : '', r.count ? r.count + ' حديث' : ''].filter(Boolean).join(' · ')}
            title={r.name}
            onPress={() => {
              onClose()
              void app.openRawyById(r.id)
            }}
          />
        ))}
        {rows && !rows.length && !busy ? <Empty text="لا توجد نتائج" /> : null}
      </ScrollView>
    </ModalCard>
  )
}

/* ---------------- compare ---------------- */

function CompareModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  const [book, setBook] = useState<number>(Number(app.current?.book) || app.books[0]?.id || 0)
  const [others, setOthers] = useState<number[]>([])
  const [mode, setMode] = useState<'common' | 'unique'>('common')
  const [out, setOut] = useState<{ key: string; rows: { id: number; bookId: number; tarf: string; number: string }[] }[] | null>(null)
  const [msg, setMsg] = useState('اختر الكتب ثم اضغط مقارنة.')
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (!others.length) return setMsg('اختر كتابًا واحدًا على الأقل.')
    setBusy(true)
    setMsg('جارٍ المقارنة…')
    try {
      const d = await apiGet<{ groups: { key: string; rows: { id: number; bookId: number; tarf: string; number: string }[] }[] }>(
        `/api/corpus/compare?book=${book}&others=${others.join(',')}&mode=${mode}`,
      )
      setOut(d.groups || [])
      setMsg(d.groups?.length ? '' : 'لا توجد نتائج مطابقة.')
    } catch {
      setOut(null)
      setMsg('تعذّرت المقارنة.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalCard onClose={onClose}>
      <ModalHead title="مقارنة الكتب" onClose={onClose} />
      <View style={{ padding: 12, gap: 8 }}>
        <Text style={styles.fieldLabel}>الكتاب الأساس</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {app.books.map((b) => (
            <Press
              key={b.id}
              onPress={() => setBook(b.id)}
              style={[styles.pick, book === b.id ? styles.pickActive : null]}
            >
              <Text style={[styles.pickText, book === b.id ? styles.pickTextActive : null]}>{b.title}</Text>
            </Press>
          ))}
        </ScrollView>
        <View style={{ flexDirection: 'row-reverse', gap: 6 }}>
          <Press
            onPress={() => setMode('common')}
            style={[styles.pick, mode === 'common' ? styles.pickActive : null]}
          >
            <Text style={[styles.pickText, mode === 'common' ? styles.pickTextActive : null]}>المتفق / المشترك</Text>
          </Press>
          <Press
            onPress={() => setMode('unique')}
            style={[styles.pick, mode === 'unique' ? styles.pickActive : null]}
          >
            <Text style={[styles.pickText, mode === 'unique' ? styles.pickTextActive : null]}>الزوائد</Text>
          </Press>
        </View>
        <Text style={styles.fieldLabel}>الكتب الأخرى</Text>
        <ScrollView style={{ maxHeight: 120 }}>
          {app.books
            .filter((b) => b.id !== book)
            .map((b) => (
              <Press
                key={b.id}
                onPress={() => setOthers((s) => (s.includes(b.id) ? s.filter((x) => x !== b.id) : [...s, b.id]))}
                style={styles.checkRow}
              >
                <Ionicons
                  name={others.includes(b.id) ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={others.includes(b.id) ? colors.accent : colors.inkFaint}
                />
                <Text style={styles.checkText} numberOfLines={1}>
                  {b.title}
                </Text>
              </Press>
            ))}
        </ScrollView>
        <Btn title="مقارنة" onPress={() => void run()} busy={busy} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 0 }}>
        {msg ? <Text style={styles.busyText}>{msg}</Text> : null}
        {(out || []).map((g, i) => (
          <View key={i} style={styles.group}>
            <Text style={styles.groupKey} numberOfLines={2}>
              {g.key.slice(0, 90)}
            </Text>
            {g.rows.map((r) => (
              <NavRow
                key={r.id}
                meta={`${app.bookTitleOf(r.bookId)} · ${r.number ? '#' + r.number : ''}`}
                title={r.tarf || ''}
                onPress={() => {
                  onClose()
                  app.go(r.id, 'hadith')
                }}
              />
            ))}
          </View>
        ))}
      </ScrollView>
    </ModalCard>
  )
}

/* ---------------- library ---------------- */

function LibraryModal({ onClose, initial }: { onClose: () => void; initial?: 'bookmarks' | 'notes' | 'history' }) {
  const app = useApp()
  const auth = useAuth()
  const [tab, setTab] = useState<'bookmarks' | 'notes' | 'history'>(initial || 'bookmarks')
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [noteText, setNoteText] = useState('')

  const load = async () => {
    if (!auth.user) return
    try {
      if (tab === 'bookmarks') setBookmarks((await apiGet<{ bookmarks: Bookmark[] }>('/api/me/bookmarks')).bookmarks)
      if (tab === 'notes') setNotes((await apiGet<{ notes: Note[] }>('/api/me/notes')).notes)
      if (tab === 'history') setHistory((await apiGet<{ history: HistoryRow[] }>('/api/me/history')).history)
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, auth.user])

  if (!auth.user) {
    return (
      <SimpleModal title="مكتبتي" onClose={onClose}>
        <Empty text="سجّل الدخول لعرض المفضلة والملاحظات وسجل القراءة." />
      </SimpleModal>
    )
  }

  const tabBtn = (key: typeof tab, label: string) => (
    <Press onPress={() => setTab(key)} style={[styles.tab2, tab === key ? styles.tab2Active : null]}>
      <Text style={[styles.tab2Text, tab === key ? styles.tab2TextActive : null]}>{label}</Text>
    </Press>
  )

  return (
    <ModalCard onClose={onClose}>
      <ModalHead title="مكتبتي" onClose={onClose} />
      <View style={styles.tabsRow}>
        {tabBtn('bookmarks', `المفضلة (${bookmarks.length})`)}
        {tabBtn('notes', `الملاحظات (${notes.length})`)}
        {tabBtn('history', `السجل (${history.length})`)}
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 8 }}>
        {tab === 'bookmarks' &&
          (bookmarks.length ? (
            bookmarks.map((b) => (
              <View key={b.id} style={styles.libRow}>
                <Press
                  style={{ flex: 1 }}
                  onPress={() => {
                    onClose()
                    app.go(b.item_id, b.kind)
                  }}
                >
                  <Text style={styles.navMeta}>{b.kind === 'service' ? 'خدمة' : 'حديث'}</Text>
                  <Text style={styles.navTitle}>{b.title || `#${b.item_id}`}</Text>
                </Press>
                <Press
                  onPress={async () => {
                    await apiDelete(`/api/me/bookmarks/${b.id}`)
                    await app.loadBookmarks()
                    void load()
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Press>
              </View>
            ))
          ) : (
            <Empty text="لا توجد مفضلات." />
          ))}

        {tab === 'notes' && (
          <>
            {app.current ? (
              <View style={styles.noteAdd}>
                <Text style={styles.navMeta}>إضافة ملاحظة على: {app.head}</Text>
                <TextInput
                  style={styles.noteInput}
                  multiline
                  placeholder="اكتب ملاحظتك…"
                  placeholderTextColor={colors.inkFaint}
                  value={noteText}
                  onChangeText={setNoteText}
                  textAlign="right"
                />
                <Btn
                  title="حفظ"
                  style={{ alignSelf: 'flex-start' }}
                  onPress={async () => {
                    if (!noteText.trim()) return
                    await apiPost('/api/me/notes', {
                      kind: app.mode,
                      item_id: app.current!.id,
                      book_id: (app.current as { book?: number }).book ?? null,
                      title: app.head,
                      body: noteText,
                    })
                    setNoteText('')
                    void load()
                  }}
                />
              </View>
            ) : null}
            {notes.map((n) => (
              <View key={n.id} style={styles.noteAdd}>
                <Text style={styles.navMeta}>{n.title || `#${n.item_id}`}</Text>
                <TextInput
                  style={styles.noteInput}
                  multiline
                  defaultValue={n.body}
                  onEndEditing={async (e) => {
                    const v = e.nativeEvent.text
                    if (v !== n.body) {
                      await apiPost('/api/me/notes', {
                        id: n.id,
                        kind: n.kind,
                        item_id: n.item_id,
                        body: v,
                        title: n.title,
                      })
                      void load()
                    }
                  }}
                  textAlign="right"
                />
                <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                  <Btn
                    kind="ghost"
                    title="فتح"
                    onPress={() => {
                      onClose()
                      app.go(n.item_id, n.kind)
                    }}
                  />
                  <Btn
                    kind="ghost"
                    title="حذف"
                    onPress={async () => {
                      await apiDelete(`/api/me/notes/${n.id}`)
                      void load()
                    }}
                  />
                </View>
              </View>
            ))}
            {!notes.length && !app.current ? <Empty text="لا توجد ملاحظات." /> : null}
          </>
        )}

        {tab === 'history' &&
          (history.length ? (
            history.map((h) => (
              <View key={h.id} style={styles.libRow}>
                <Press
                  style={{ flex: 1 }}
                  onPress={() => {
                    onClose()
                    app.go(h.item_id, h.kind)
                  }}
                >
                  <Text style={styles.navMeta}>{h.kind === 'service' ? 'خدمة' : 'حديث'}</Text>
                  <Text style={styles.navTitle}>{h.title || `#${h.item_id}`}</Text>
                </Press>
              </View>
            ))
          ) : (
            <Empty text="لا يوجد سجل." />
          ))}
      </ScrollView>
    </ModalCard>
  )
}

/* ---------------- settings ---------------- */

function SettingsModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  const row = (label: string, value: boolean, set: (v: boolean) => void) => (
    <View style={styles.setRow}>
      <Text style={styles.setLabel}>{label}</Text>
      <Switch value={value} onValueChange={set} trackColor={{ true: colors.accent, false: colors.lineStrong }} />
    </View>
  )
  return (
    <SimpleModal title="إعدادات البرنامج" onClose={onClose}>
      <View style={{ gap: 4 }}>
        {row('إظهار التشكيل', app.showDiac, app.setShowDiac)}
        {row('ترقيم الأحاديث', app.showNum, app.setShowNum)}
        {row('إظهار الجزء والصفحة', app.showPage, app.setShowPage)}
        {row('إظهار التعليقات والحواشي', app.showComments, app.setShowComments)}
        <Text style={[styles.setLabel, { marginTop: 12 }]}>حجم نص الصفحة: {Math.round(app.zoom * 100)}%</Text>
        <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 6 }}>
          <Btn kind="ghost" title="−" onPress={() => app.setZoom(Math.max(0.8, app.zoom - 0.05))} />
          <Btn kind="ghost" title="+" onPress={() => app.setZoom(Math.min(1.5, app.zoom + 0.05))} />
        </View>
      </View>
    </SimpleModal>
  )
}

/* ---------------- rawy ---------------- */

function RawyModal({ onClose, rawy }: { onClose: () => void; rawy: Rawy }) {
  const app = useApp()
  const meta = [
    rawy.Kunia ? `الكنية: ${rawy.Kunia}` : '',
    rawy.DeathYear ? `الوفاة: ${rawy.DeathYear}` : '',
    rawy.Tabaqa ? `الطبقة: ${rawy.Tabaqa}` : '',
    rawy.HadithsCount ? `عدد الأحاديث: ${Number(rawy.HadithsCount).toLocaleString('en-US')}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const people = (
    list: { id: number; name: string; death: string; count: number }[] | undefined,
    title: string,
  ) =>
    list?.length ? (
      <View style={{ gap: 6 }}>
        <Text style={styles.sectionTitle}>
          {title} ({list.length})
        </Text>
        {list.map((p) => (
          <NavRow
            key={p.id}
            meta={[p.death ? 'ت ' + p.death : '', p.count ? p.count + ' حديث' : ''].filter(Boolean).join(' · ')}
            title={p.name || ''}
            onPress={() => void app.openRawyById(p.id)}
          />
        ))}
      </View>
    ) : null

  return (
    <SimpleModal title="ترجمة الراوي" onClose={onClose}>
      <View style={{ gap: 10 }}>
        <Text style={styles.bioName}>{rawy.Name || ''}</Text>
        {meta ? <Text style={styles.bioMeta}>{meta}</Text> : null}
        {rawy.Information ? (
          <Text style={styles.bioText}>{plainText(rawy.Information).slice(0, 3000)}</Text>
        ) : null}
        {rawy.translations?.length ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.sectionTitle}>ترجمته في الكتب ({rawy.translations.length})</Text>
            {rawy.translations.map((t, i) => (
              <NavRow
                key={i}
                meta={[t.bookName, t.page ? 'ص' + t.page : '', t.part ? 'ج' + t.part : ''].filter(Boolean).join(' · ')}
                title={t.tarf || ''}
                onPress={() => {
                  onClose()
                  app.go(t.sid || t.id || 0, t.sid ? 'service' : 'hadith')
                }}
              />
            ))}
          </View>
        ) : null}
        {rawy.says?.length ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.sectionTitle}>أقوال العلماء ({rawy.says.length})</Text>
            {rawy.says.map((s, i) => (
              <NavRow
                key={i}
                meta={s.scientist || ''}
                title={s.say || ''}
                onPress={() => s.sid && app.go(s.sid, 'service')}
              />
            ))}
          </View>
        ) : null}
        {rawy.garh?.length ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.sectionTitle}>الجرح والتعديل ({rawy.garh.length})</Text>
            {rawy.garh.map((g, i) => (
              <Text key={i} style={styles.bioText}>
                {g.text || ''}
              </Text>
            ))}
          </View>
        ) : null}
        {people(rawy.shuyukh, 'شيوخه')}
        {people(rawy.talamiz, 'تلاميذه')}
        {rawy.books?.length ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.sectionTitle}>الكتب</Text>
            {rawy.books.map((b) => (
              <Text key={b.bookId} style={styles.bioText}>
                {b.title || app.bookTitleOf(b.bookId)}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
    </SimpleModal>
  )
}

/* ---------------- gharib / ayah / alam / subject ---------------- */

function GharibModal({ onClose, title }: { onClose: () => void; title: string }) {
  const app = useApp()
  if (app.modal.type !== 'gharib') return null
  const d = app.modal.data
  return (
    <SimpleModal title={title} onClose={onClose}>
      {!d?.item ? (
        <Empty text="لا توجد مادة لهذا الموضع." />
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={styles.bioName}>{d.item.text}</Text>
          {d.path?.length ? <Text style={styles.bioMeta}>{d.path.map((p) => p.text).join(' ← ')}</Text> : null}
          {d.descr?.length ? (
            d.descr.map((r, i) => (
              <View key={i} style={{ gap: 4 }}>
                <Text style={styles.sectionTitle}>{r.bookName}</Text>
                <MarkupText
                  raw={r.content || ''}
                  ctx={app.mctx}
                  style={{ fontFamily: font.arabic, fontSize: 16, lineHeight: 28, textAlign: 'right', color: colors.ink }}
                />
              </View>
            ))
          ) : (
            <Empty text="لا يوجد شرح محرر لهذه اللفظة." />
          )}
        </View>
      )}
    </SimpleModal>
  )
}

function AyahModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  if (app.modal.type !== 'ayah') return null
  const a = app.modal.data
  return (
    <SimpleModal title="الآية" onClose={onClose}>
      <View style={{ gap: 10 }}>
        <Text style={styles.bioMeta}>
          {a.sura} · الآية {a.aya}
        </Text>
        <Text style={styles.ayah}>{a.text}</Text>
        {a.tafsir?.length ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.sectionTitle}>التفسير ({a.tafsir.length})</Text>
            {a.tafsir.map((t, i) => (
              <NavRow
                key={i}
                meta={[t.bookName, t.page ? 'ص' + t.page : '', t.part ? 'ج' + t.part : ''].filter(Boolean).join(' · ')}
                title={plainText(t.content || t.tarf || '').slice(0, 180) || 'تفسير'}
                onPress={() => {
                  onClose()
                  app.go(t.sid || t.id || 0, t.sid ? 'service' : 'hadith')
                }}
              />
            ))}
          </View>
        ) : null}
        {a.qeraat?.length ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.sectionTitle}>القراءات ({a.qeraat.length})</Text>
            {a.qeraat.map((t, i) => (
              <NavRow
                key={i}
                meta={t.bookName}
                title={plainText(t.content || t.tarf || '').slice(0, 180) || 'قراءة'}
                onPress={() => {
                  onClose()
                  app.go(t.sid || t.id || 0, t.sid ? 'service' : 'hadith')
                }}
              />
            ))}
          </View>
        ) : null}
      </View>
    </SimpleModal>
  )
}

function AlamModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  if (app.modal.type !== 'alam') return null
  const d = app.modal.data
  return (
    <SimpleModal title="العلم" onClose={onClose}>
      <View style={{ gap: 10 }}>
        {d.item ? (
          <>
            <Text style={styles.bioName}>{d.item.title}</Text>
            <Text style={styles.bioMeta}>علم · فهرس {d.item.indexId || ''}</Text>
          </>
        ) : null}
        {d.candidates?.length > 1 ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.sectionTitle}>احتمالات أخرى</Text>
            {d.candidates.map((c, i) => (
              <NavRow key={i} title={c.title || ''} />
            ))}
          </View>
        ) : null}
        {!d.item && !(d.candidates?.length > 1) ? <Empty text="لا توجد مادة لهذا العلم." /> : null}
      </View>
    </SimpleModal>
  )
}

function SubjectModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  if (app.modal.type !== 'subject') return null
  const s = app.modal.data
  return (
    <SimpleModal title={s.title || 'الموضوع'} onClose={onClose}>
      <View style={{ gap: 6 }}>
        <Text style={styles.sectionTitle}>
          {s.title || ''} ({s.items?.length || 0})
        </Text>
        {(s.items || []).length ? (
          s.items.map((it, i) => (
            <NavRow
              key={i}
              meta={[it.bookName, it.page ? 'ص' + it.page : '', it.part ? 'ج' + it.part : ''].filter(Boolean).join(' · ')}
              title={it.tarf || ''}
              onPress={() => {
                onClose()
                app.go(it.sid || it.id || 0, it.sid ? 'service' : 'hadith')
              }}
            />
          ))
        ) : (
          <Empty text="لا توجد أحاديث." />
        )}
      </View>
    </SimpleModal>
  )
}

/* ---------------- page / edition / stats / definitions ---------------- */

function PageModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  if (app.modal.type !== 'page') return null
  const d = app.modal.data
  return (
    <SimpleModal title={`عرض الصفحة ${d.part || ''} / ${d.page || ''}`} onClose={onClose}>
      <View style={{ gap: 8 }}>
        <Text style={styles.bioMeta}>{d.bookName}</Text>
        {(d.items || []).map((x) => (
          <NavRow
            key={x.id}
            meta={`${d.bookName} · ${x.number ? '#' + x.number : ''}`}
            title={x.tarf || ''}
            onPress={() => {
              onClose()
              app.go(x.id, 'hadith')
            }}
          />
        ))}
        {!(d.items || []).length ? <Empty text="لا توجد مواد لهذه الصفحة." /> : null}
        <View style={{ flexDirection: 'row-reverse', gap: 8, justifyContent: 'center', marginTop: 6 }}>
          {d.prevPage?.firstId ? (
            <Btn kind="ghost" title="الصفحة السابقة" onPress={() => app.go(d.prevPage!.firstId, 'hadith')} />
          ) : null}
          {d.nextPage?.firstId ? (
            <Btn kind="ghost" title="الصفحة التالية" onPress={() => app.go(d.nextPage!.firstId, 'hadith')} />
          ) : null}
        </View>
      </View>
    </SimpleModal>
  )
}

function EditionModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  if (app.modal.type !== 'edition') return null
  const b = app.modal.data
  if (!b) return null
  const a = b.author || {}
  const rows = [
    ['الكتاب', b.Title],
    ['المؤلف', a.Name],
    ['الوفاة', a.DeathDate],
    ['الطبعة الأولى', b.Print1Edition],
    ['الطبعة الثانية', b.Print2Edition],
    ['عدد الأجزاء / الصفحات', b.PartPageEdition],
    ['الملخص', b.Summary],
  ].filter((x) => x[1])
  return (
    <SimpleModal title="معلومات الطبعة" onClose={onClose}>
      <View style={{ gap: 8 }}>
        {rows.length ? (
          rows.map((x, i) => (
            <View key={i} style={styles.kv}>
              <Text style={styles.kvKey}>{x[0]}</Text>
              <Text style={styles.kvVal}>{plainText(String(x[1]))}</Text>
            </View>
          ))
        ) : (
          <Empty text="لا توجد معلومات." />
        )}
      </View>
    </SimpleModal>
  )
}

function StatsModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  if (app.modal.type !== 'stats') return null
  const s = app.modal.data
  const rows: [string, number][] = [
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
  return (
    <SimpleModal title="إحصائيات البرنامج" onClose={onClose}>
      <View style={{ gap: 8 }}>
        {rows.map(([k, v]) => (
          <View key={k} style={styles.kv}>
            <Text style={styles.kvKey}>{k}</Text>
            <Text style={styles.kvVal}>{Number(v || 0).toLocaleString('en-US')}</Text>
          </View>
        ))}
      </View>
    </SimpleModal>
  )
}

function DefinitionsModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  if (app.modal.type !== 'definitions') return null
  const rows = app.modal.data
  return (
    <SimpleModal title="تعريفات الكتب" onClose={onClose}>
      <View style={{ gap: 6 }}>
        {rows.length ? (
          rows.map((b) => (
            <NavRow
              key={b.id}
              meta={`${b.author || ''}${b.death ? ' · ت ' + b.death : ''}`}
              title={b.title || ''}
              onPress={() => void app.openEdition()}
            />
          ))
        ) : (
          <Empty text="لا توجد تعريفات." />
        )}
      </View>
    </SimpleModal>
  )
}

const styles = StyleSheet.create({
  infoText: { fontSize: 14, lineHeight: 24, color: colors.ink, textAlign: 'right' },
  navRow: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 11,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  navTitle: { fontSize: 14, color: colors.ink, textAlign: 'right', fontFamily: font.arabic, lineHeight: 24 },
  navMeta: { fontSize: 11, color: colors.inkSoft, textAlign: 'right' },
  snippet: { fontSize: 13.5, color: colors.ink, textAlign: 'right', fontFamily: font.arabic, lineHeight: 23 },
  searchBox: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, padding: 12 },
  searchInput: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
  },
  busyText: { textAlign: 'center', color: colors.inkSoft, padding: 14, fontSize: 13 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700', color: colors.inkSoft, textAlign: 'right' },
  pick: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  pickActive: { backgroundColor: colors.accent },
  pickText: { fontSize: 12, color: colors.inkSoft },
  pickTextActive: { color: '#fff', fontWeight: '700' },
  checkRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 6 },
  checkText: { fontSize: 13, color: colors.ink, flex: 1, textAlign: 'right' },
  group: { gap: 6, marginBottom: 12 },
  groupKey: { fontSize: 12.5, color: colors.accent, fontWeight: '700', textAlign: 'right' },
  tabsRow: { flexDirection: 'row-reverse', gap: 6, padding: 12, paddingBottom: 0 },
  tab2: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.05)' },
  tab2Active: { backgroundColor: colors.accent },
  tab2Text: { fontSize: 12, color: colors.inkSoft },
  tab2TextActive: { color: '#fff', fontWeight: '700' },
  libRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  noteAdd: {
    gap: 8,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  noteInput: {
    minHeight: 70,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    padding: 8,
    fontSize: 14,
    color: colors.ink,
    fontFamily: font.arabic,
    textAlignVertical: 'top',
  },
  setRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  setLabel: { fontSize: 14, color: colors.ink, textAlign: 'right', flex: 1 },
  bioName: { fontSize: 19, fontWeight: '800', color: colors.ink, textAlign: 'right', fontFamily: font.arabic },
  bioMeta: { fontSize: 12, color: colors.inkSoft, textAlign: 'right' },
  bioText: { fontSize: 14, lineHeight: 26, color: colors.ink, textAlign: 'right', fontFamily: font.arabic },
  sectionTitle: { fontSize: 13.5, fontWeight: '800', color: colors.accent, textAlign: 'right' },
  ayah: {
    fontSize: 20,
    lineHeight: 38,
    color: colors.ayah,
    textAlign: 'right',
    fontFamily: font.arabic,
  },
  kv: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 11,
  },
  kvKey: { fontSize: 12.5, fontWeight: '700', color: colors.inkSoft },
  kvVal: { fontSize: 13.5, color: colors.ink, flex: 1, textAlign: 'left' },
})
