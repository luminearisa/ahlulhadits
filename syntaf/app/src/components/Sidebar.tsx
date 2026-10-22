import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { apiGet, qs } from '../api'
import type { Mode, TreeRow } from '../types'

const childrenUrl = (mode: Mode, bookId: number, parent: number) =>
  mode === 'service'
    ? `/api/corpus/service/${bookId}/children${qs({ parent })}`
    : `/api/corpus/book/${bookId}/children${qs({ parent })}`

function label(r: TreeRow): string {
  return (r.tarf || '').trim() || (r.chapter || '').trim() || (r.section || '').trim() || '(بدون عنوان)'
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
    if (row.isLeaf === 1) {
      void app.showItem(row.id, mode)
    } else {
      void app.showChapter(row.id, mode)
      await expand()
    }
  }

  return (
    <div>
      <div
        className={`tnode lvl${Math.min(level, 3)}${row.isLeaf === 1 ? ' leaf' : ''}${active ? ' sel' : ''}`}
        onClick={() => void onClick()}
      >
        <span
          className="tw"
          onClick={(e) => {
            e.stopPropagation()
            if (open) setOpen(false)
            else void expand()
          }}
        >
          {row.isLeaf === 1 ? '' : open ? '−' : '+'}
        </span>
        <span className="t" title={label(row)}>
          {label(row)}
        </span>
        {marked ? (
          <span className="bmk" title="في المفضلة">
            ★
          </span>
        ) : null}
        {row.number ? <span className="c">{row.number}</span> : null}
      </div>
      {open &&
        (kids || []).map((k) => <SubNode key={k.id} row={k} bookId={bookId} mode={mode} level={level + 1} />)}
    </div>
  )
}

function BookNode({ bookId, title, mode }: { bookId: number; title: string; mode: Mode }) {
  const app = useApp()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<TreeRow[] | null>(null)
  const [loading, setLoading] = useState(false)

  const load = async (navigate: boolean) => {
    setOpen(true)
    let list = rows
    if (list === null) {
      setLoading(true)
      app.setToast('جارٍ فتح الكتاب…')
      try {
        list = await apiGet<TreeRow[]>(childrenUrl(mode, bookId, 0))
        // Skip a single redundant root (the whole-book node) so the tree
        // starts at chapters.
        if (list.length === 1 && list[0].isLeaf === 0) {
          const deeper = await apiGet<TreeRow[]>(childrenUrl(mode, bookId, list[0].id))
          if (deeper.length) list = deeper
        }
        setRows(list)
      } finally {
        setLoading(false)
      }
    }
    if (navigate && list && list.length) {
      const first = list.find((r) => r.isLeaf === 0) || list[0]
      if (first.isLeaf === 0) void app.showChapter(first.id, mode)
      else void app.showItem(first.id, mode)
    }
  }

  const activeBook = app.book?.id === bookId

  return (
    <div>
      <div
        className={`tnode${activeBook ? ' sel' : ''}`}
        onClick={() => void load(true)}
        style={{ fontWeight: 600 }}
      >
        <span
          className="tw"
          onClick={(e) => {
            e.stopPropagation()
            if (open) setOpen(false)
            else void load(false)
          }}
        >
          {open ? '−' : '+'}
        </span>
        <span className="t" title={title}>
          {title}
        </span>
      </div>
      {open &&
        (loading && !rows ? (
          <div className="tnode lvl2" style={{ color: 'var(--ink-soft)' }}>
            جارٍ التحميل…
          </div>
        ) : (
          (rows || []).map((r) => <SubNode key={r.id} row={r} bookId={bookId} mode={mode} level={2} />)
        ))}
    </div>
  )
}

export default function Sidebar() {
  const app = useApp()
  const [filter, setFilter] = useState('')

  useEffect(() => {
    void app.switchMode(app.mode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const list = useMemo(() => {
    const f = filter.trim()
    if (!f) return app.books
    return app.books.filter((b) => (b.title || '').includes(f))
  }, [app.books, filter])

  return (
    <aside className="hw-sidebar">
      <div className="side-head">
        <div className="seg">
          <button className={app.mode === 'hadith' ? 'active' : ''} onClick={() => void app.switchMode('hadith')}>
            كتب المتون
          </button>
          <button className={app.mode === 'service' ? 'active' : ''} onClick={() => void app.switchMode('service')}>
            الكتب الخدمية
          </button>
        </div>
        <input
          className="side-search"
          placeholder="تصفية الكتب…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="side-scroll">
        {list.map((b) => (
          <BookNode key={b.id} bookId={b.id} title={b.title} mode={app.mode} />
        ))}
        {!list.length && <div className="empty-state">لا توجد كتب.</div>}
      </div>
    </aside>
  )
}
