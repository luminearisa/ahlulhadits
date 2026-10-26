import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { useAuth } from '../auth'
import { apiDelete, apiGet, apiPost, apiPut } from '../api'
import type { Bookmark, HistoryRow, Kind, Mode, Note } from '../types'

function Overlay({ children, wide, onClose }: { children: React.ReactNode; wide?: boolean; onClose: () => void }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`}>{children}</div>
    </div>
  )
}

export default function Modals() {
  const app = useApp()
  if (app.modal.type === 'none') return null
  const close = () => app.setModal({ type: 'none' })

  switch (app.modal.type) {
    case 'info':
      return (
        <Overlay onClose={close}>
          <div className="modal-head">
            <h3>{app.modal.title}</h3>
            <button onClick={close}>✕</button>
          </div>
          <div className="modal-body rtl" dangerouslySetInnerHTML={{ __html: app.modal.html }} />
        </Overlay>
      )
    case 'page':
      return (
        <Overlay onClose={close} wide>
          <div className="modal-head">
            <h3>{app.modal.title}</h3>
            <button onClick={close}>✕</button>
          </div>
          <div className="modal-body rtl" dangerouslySetInnerHTML={{ __html: app.modal.html }} />
        </Overlay>
      )
    case 'search':
      return <SearchModal onClose={close} initial={app.modal.initial} />
    case 'compare':
      return <CompareModal onClose={close} />
    case 'rawysearch':
      return <RawySearchModal onClose={close} />
    case 'library':
      return <LibraryModal onClose={close} initial={app.modal.tab} />
    case 'auth':
      return <AuthModal onClose={close} />
    case 'settings':
      return <SettingsModal onClose={close} />
    default:
      return null
  }
}

/* ------------------------------------------------------------------ */

function SearchModal({ onClose, initial }: { onClose: () => void; initial?: string }) {
  const app = useApp()
  const [term, setTerm] = useState(initial || '')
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

  useEffect(() => {
    if (initial && initial.trim().length >= 2) void run(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Overlay onClose={onClose} wide>
      <div className="modal-head">
        <h3>بحث في النصوص</h3>
        <button onClick={onClose}>✕</button>
      </div>
      <div className="modal-body rtl">
        <div className="search-box">
          <input
            autoFocus
            placeholder="اكتب كلمة أو عبارة…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void run(term)}
          />
          <button className="btn" onClick={() => void run(term)}>
            بحث
          </button>
        </div>
        {busy && <div className="empty">جارٍ البحث…</div>}
        {results && !results.length && !busy && <div className="empty">لا توجد نتائج</div>}
        {results?.map((r) => {
          const snip = (r.snip || '')
            .replace(/\[\[\[/g, '<mark>')
            .replace(/\]\]\]/g, '</mark>')
          const type = r.isLeaf ? (r.kind === 'service' ? 'شرح' : 'حديث') : r.kind === 'service' ? 'باب شرح' : 'باب'
          const second = r.isLeaf ? r.page : r.number
          const meta = [type, r.bookName, second ? 'رقم ' + second : '', r.section, r.chapter].filter(Boolean).join(' · ')
          return (
            <div
              key={r.kind + '-' + r.id}
              className="r"
              onClick={() => {
                onClose()
                const kind: Mode = r.kind === 'service' ? 'service' : 'hadith'
                void app.go(r.id, kind)
              }}
            >
              <div className="s">{meta}</div>
              <div className="snip" dangerouslySetInnerHTML={{ __html: snip }} />
            </div>
          )
        })}
      </div>
    </Overlay>
  )
}

interface SearchRow {
  kind: Mode
  id: number
  snip?: string
  book?: number
  bookName?: string
  section?: string
  chapter?: string
  number?: string
  page?: number
  isLeaf?: number
}

/* ------------------------------------------------------------------ */

function CompareModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  const [book, setBook] = useState<number>(Number(app.current?.book) || app.books[0]?.id || 0)
  const [others, setOthers] = useState<number[]>([])
  const [mode, setMode] = useState<'common' | 'unique'>('common')
  const [out, setOut] = useState<string>('<div class="empty">اختر الكتب ثم اضغط مقارنة.</div>')
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (!others.length) {
      setOut('<div class="empty">اختر كتابًا واحدًا على الأقل.</div>')
      return
    }
    setBusy(true)
    setOut('<div class="empty">جارٍ المقارنة…</div>')
    try {
      const d = await apiGet<{ groups: { key: string; rows: CompareRow[] }[] }>(
        `/api/corpus/compare?book=${book}&others=${others.join(',')}&mode=${mode}`,
      )
      if (!d.groups?.length) {
        setOut('<div class="empty">لا توجد نتائج مطابقة.</div>')
        return
      }
      setOut(
        d.groups
          .map(
            (g) => `<div class="compare-group">
        <div class="cg-key">${esc(g.key.slice(0, 90))}</div>
        ${g.rows
          .map(
            (r) =>
              `<div class="cg-row" data-nav-id="${r.id}" data-nav-kind="hadith">${esc(
                app.bookTitleOf(r.bookId),
              )} · ${r.number ? '#' + r.number : ''} · ${esc(r.tarf || '')}</div>`,
          )
          .join('')}
      </div>`,
          )
          .join(''),
      )
    } catch {
      setOut('<div class="empty">تعذّرت المقارنة.</div>')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Overlay onClose={onClose} wide>
      <div className="modal-head">
        <h3>مقارنة الكتب</h3>
        <button onClick={onClose}>✕</button>
      </div>
      <div className="modal-body rtl">
        <div className="compare-row">
          <b>الكتاب الأساس:</b>
          <select value={book} onChange={(e) => setBook(Number(e.target.value))}>
            {app.books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
          <b>النمط:</b>
          <select value={mode} onChange={(e) => setMode(e.target.value as 'common' | 'unique')}>
            <option value="common">المتفق / المشترك</option>
            <option value="unique">الزوائد</option>
          </select>
          <button className="btn" disabled={busy} onClick={() => void run()}>
            مقارنة
          </button>
        </div>
        <div>
          <b>الكتب الأخرى:</b>
        </div>
        <div className="compare-books">
          {app.books
            .filter((b) => b.id !== book)
            .map((b) => (
              <label key={b.id}>
                <input
                  type="checkbox"
                  checked={others.includes(b.id)}
                  onChange={(e) =>
                    setOthers((s) => (e.target.checked ? [...s, b.id] : s.filter((x) => x !== b.id)))
                  }
                />{' '}
                {b.title}
              </label>
            ))}
        </div>
        <div className="compare-out" onClick={(e) => e.stopPropagation()} dangerouslySetInnerHTML={{ __html: out }} />
      </div>
    </Overlay>
  )
}

interface CompareRow {
  id: number
  bookId: number
  tarf: string
  number: string
}

/* ------------------------------------------------------------------ */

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
    <Overlay onClose={onClose}>
      <div className="modal-head">
        <h3>بحث في الرواة</h3>
        <button onClick={onClose}>✕</button>
      </div>
      <div className="modal-body rtl">
        <div className="search-box">
          <input
            autoFocus
            placeholder="اسم الراوي…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void run(term)}
          />
          <button className="btn" onClick={() => void run(term)}>
            بحث
          </button>
        </div>
        {busy && <div className="empty">جارٍ البحث…</div>}
        {rows?.map((r) => (
          <div
            key={r.id}
            className="r"
            onClick={() => {
              onClose()
              void app.openRawyById(r.id)
            }}
          >
            <div className="s">
              {[r.kunia, r.death ? 'ت ' + r.death : '', r.count ? r.count + ' حديث' : ''].filter(Boolean).join(' · ')}
            </div>
            <div className="snip">{r.name}</div>
          </div>
        ))}
        {rows && !rows.length && !busy && <div className="empty">لا توجد نتائج</div>}
      </div>
    </Overlay>
  )
}

interface RawyRow {
  id: number
  name: string
  kunia: string
  death: string
  tabaqa: string
  count: number
}

/* ------------------------------------------------------------------ */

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

  // Open a saved row: Shamela rows carry a `book-page` compound id, while
  // the hadith/service rows navigate through the regular store.
  const openSaved = (kind: Kind, itemId: number, bookId: number | null) => {
    onClose()
    if (kind === 'shamela') {
      void app.openShamelaPage(bookId ? `${bookId}-${itemId}` : null)
    } else {
      void app.go(itemId, kind)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, auth.user])

  if (!auth.user) {
    return (
      <Overlay onClose={onClose}>
        <div className="modal-head">
          <h3>مكتبتي</h3>
          <button onClick={onClose}>✕</button>
        </div>
        <div className="modal-body rtl">
          <div className="empty">
            سجّل الدخول لعرض المفضلة والملاحظات وسجل القراءة.
            <div style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => app.setModal({ type: 'auth' })}>
                تسجيل الدخول
              </button>
            </div>
          </div>
        </div>
      </Overlay>
    )
  }

  return (
    <Overlay onClose={onClose} wide>
      <div className="modal-head">
        <h3>مكتبتي</h3>
        <button onClick={onClose}>✕</button>
      </div>
      <div className="modal-body rtl">
        <div className="tabs">
          <button className={tab === 'bookmarks' ? 'active' : ''} onClick={() => setTab('bookmarks')}>
            المفضلة ({bookmarks.length})
          </button>
          <button className={tab === 'notes' ? 'active' : ''} onClick={() => setTab('notes')}>
            الملاحظات ({notes.length})
          </button>
          <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
            سجل القراءة ({history.length})
          </button>
        </div>

        {tab === 'bookmarks' && (
          <div className="list">
            {bookmarks.map((b) => (
              <div
                className="ri"
                key={b.id}
                onClick={() => openSaved(b.kind, b.item_id, b.book_id)}
              >
                <div className="m">{b.kind === 'shamela' ? 'شاملة' : b.kind === 'service' ? 'خدمة' : 'حديث'}</div>
                <div className="t">{b.title || `#${b.item_id}`}</div>
                <button
                  className="btn ghost"
                  style={{ float: 'inline-end' }}
                  onClick={async (e) => {
                    e.stopPropagation()
                    await apiDelete(`/api/me/bookmarks/${b.id}`)
                    void app.loadBookmarks()
                    void load()
                  }}
                >
                  إزالة
                </button>
              </div>
            ))}
            {!bookmarks.length && <div className="empty">لا توجد مفضلات.</div>}
          </div>
        )}

        {tab === 'notes' && (
          <div className="list">
            {app.current && (
              <div className="ri note-item">
                <div className="m">إضافة ملاحظة على: {app.head}</div>
                <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="اكتب ملاحظتك…" />
                <div className="row-actions">
                  <button
                    className="btn"
                    onClick={async () => {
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
                  >
                    حفظ
                  </button>
                </div>
              </div>
            )}
            {notes.map((n) => (
              <div className="ri note-item" key={n.id}>
                <div className="m">{n.title || `#${n.item_id}`}</div>
                <textarea
                  defaultValue={n.body}
                  onBlur={async (e) => {
                    if (e.target.value !== n.body) {
                      await apiPut('/api/me/notes', { id: n.id, item_id: n.item_id, body: e.target.value, title: n.title })
                      void load()
                    }
                  }}
                />
                <div className="row-actions">
                  <button
                    className="btn"
                    onClick={() => {
                      openSaved(n.kind, n.item_id, n.book_id)
                    }}
                  >
                    فتح
                  </button>
                  <button
                    className="btn ghost"
                    onClick={async () => {
                      await apiDelete(`/api/me/notes/${n.id}`)
                      void load()
                    }}
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
            {!notes.length && <div className="empty">لا توجد ملاحظات.</div>}
          </div>
        )}

        {tab === 'history' && (
          <div className="list">
            {history.map((h) => (
              <div
                className="ri"
                key={h.id}
                onClick={() => openSaved(h.kind, h.item_id, null)}
              >
                <div className="m">{h.kind === 'shamela' ? 'شاملة' : h.kind === 'service' ? 'خدمة' : 'حديث'}</div>
                <div className="t">{h.title || `#${h.item_id}`}</div>
              </div>
            ))}
            {!history.length && <div className="empty">لا يوجد سجل.</div>}
          </div>
        )}
      </div>
    </Overlay>
  )
}

/* ------------------------------------------------------------------ */

function AuthModal({ onClose }: { onClose: () => void }) {
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError('')
    setBusy(true)
    try {
      await auth.login(email, password)
      onClose()
    } catch (e) {
      setError((e as Error).message || 'تعذّر إكمال العملية')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Overlay onClose={onClose}>
      <div className="modal-head">
        <h3>تسجيل الدخول</h3>
        <button onClick={onClose}>✕</button>
      </div>
      <div className="modal-body rtl">
        <div className="form">
          <input placeholder="البريد الإلكتروني" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input
            type="password"
            placeholder="كلمة المرور"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void submit()}
          />
          {error && <div className="msg">{error}</div>}
          <button className="btn" disabled={busy} onClick={() => void submit()}>
            {busy ? 'جارٍ الدخول…' : 'دخول'}
          </button>
        </div>
      </div>
    </Overlay>
  )
}

/* ------------------------------------------------------------------ */

function SettingsModal({ onClose }: { onClose: () => void }) {
  const app = useApp()
  return (
    <Overlay onClose={onClose}>
      <div className="modal-head">
        <h3>إعدادات البرنامج</h3>
        <button onClick={onClose}>✕</button>
      </div>
      <div className="modal-body rtl">
        <label className="kv">
          <b>إظهار التشكيل</b>
          <input type="checkbox" checked={app.showDiac} onChange={(e) => app.setShowDiac(e.target.checked)} />
        </label>
        <label className="kv">
          <b>ترقيم الأحاديث</b>
          <input type="checkbox" checked={app.showNum} onChange={(e) => app.setShowNum(e.target.checked)} />
        </label>
        <label className="kv">
          <b>إظهار الجزء والصفحة</b>
          <input type="checkbox" checked={app.showPage} onChange={(e) => app.setShowPage(e.target.checked)} />
        </label>
        <label className="kv">
          <b>إظهار التعليقات والحواشي</b>
          <input type="checkbox" checked={app.showComments} onChange={(e) => app.setShowComments(e.target.checked)} />
        </label>
        <div className="kv">
          <b>حجم نص الصفحة</b>
          <input
            type="range"
            min={80}
            max={150}
            step={5}
            value={Math.round(app.zoom * 100)}
            onChange={(e) => app.setZoom(Number(e.target.value) / 100)}
          />
          <span>{Math.round(app.zoom * 100)}%</span>
        </div>
      </div>
    </Overlay>
  )
}

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  )
