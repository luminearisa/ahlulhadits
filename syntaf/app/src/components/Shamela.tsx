import { useMemo, useState } from 'react'
import { useApp } from '../store'
import { useShamela } from '../shamela'
import type { ShamelaTitle } from '../types'

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  )

/** Split a plain-text page body into escaped paragraph HTML. */
const bodyHtml = (s: unknown): string =>
  String(s ?? '')
    .split(/\n\s*\n/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('')

interface Tree {
  roots: ShamelaTitle[]
  kids: Map<string, ShamelaTitle[]>
}

/** Nest titles by `parent` (0/absent = root). Matches the raw id as well as
 *  its numeric suffix, so both id and suffix parent links resolve. */
function buildTree(titles: ShamelaTitle[]): Tree {
  const byKey = new Map<string, ShamelaTitle>()
  for (const t of titles) {
    byKey.set(String(t.id), t)
    const suffix = String(t.id).split('-').pop()
    if (suffix) byKey.set(suffix, t)
  }
  const roots: ShamelaTitle[] = []
  const kids = new Map<string, ShamelaTitle[]>()
  for (const t of titles) {
    const pk = String(t.parent ?? '0')
    const parent = pk && pk !== '0' ? byKey.get(pk) : undefined
    if (parent && String(parent.id) !== String(t.id)) {
      const arr = kids.get(String(parent.id)) || []
      arr.push(t)
      kids.set(String(parent.id), arr)
    } else {
      roots.push(t)
    }
  }
  return { roots, kids }
}

function TitleNode({
  title,
  tree,
  level,
  activePage,
  onOpen,
}: {
  title: ShamelaTitle
  tree: Tree
  level: number
  activePage: number | null | undefined
  onOpen: (n: number) => void
}) {
  const [open, setOpen] = useState(false)
  const children = tree.kids.get(String(title.id)) || []
  const hasKids = children.length > 0
  const active = activePage != null && Number(title.page) === Number(activePage)
  return (
    <div>
      <div
        className={`tnode sh-title lvl${Math.min(level, 3)}${active ? ' sel' : ''}`}
        onClick={() => (hasKids ? setOpen((v) => !v) : onOpen(Number(title.page)))}
      >
        <span
          className="tw"
          onClick={(e) => {
            e.stopPropagation()
            if (hasKids) setOpen((v) => !v)
          }}
        >
          {hasKids ? (open ? '−' : '+') : ''}
        </span>
        <span className="t" title={title.body}>
          {title.body || '(بدون عنوان)'}
        </span>
        {title.page ? (
          <span
            className="c"
            title="عرض الصفحة"
            onClick={(e) => {
              e.stopPropagation()
              onOpen(Number(title.page))
            }}
          >
            ص{title.page}
          </span>
        ) : null}
      </div>
      {open && hasKids
        ? children.map((k) => (
            <TitleNode key={k.id} title={k} tree={tree} level={level + 1} activePage={activePage} onOpen={onOpen} />
          ))
        : null}
    </div>
  )
}

export default function Shamela() {
  const app = useApp()
  const sh = useShamela()
  const [termInput, setTermInput] = useState('')

  const tree = useMemo(() => buildTree(sh.titles), [sh.titles])
  const activePage = sh.page?.page

  const submitSearch = () => {
    const t = termInput.trim()
    if (t.length >= 2) void sh.runSearch(t)
  }

  const bookMeta = sh.book
    ? [
        sh.book.categoryName,
        sh.book.pageCount ? `${sh.book.pageCount.toLocaleString('en-US')} صفحة` : '',
        sh.book.titleCount ? `${sh.book.titleCount.toLocaleString('en-US')} عنوان` : '',
        sh.book.printed ? `الطبعة: ${sh.book.printed}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  return (
    <>
      <aside className="hw-sidebar sh-sidebar">
        <div className="side-head">
          <div className="sh-cats">
            <button className={sh.category == null ? 'on' : ''} onClick={() => sh.selectCategory(null)}>
              الكل
            </button>
            {sh.categories.map((c) => (
              <button
                key={c.id}
                className={sh.category === c.id ? 'on' : ''}
                onClick={() => sh.selectCategory(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
          <input
            className="side-search"
            placeholder="تصفية الكتب…"
            value={sh.query}
            onChange={(e) => sh.filterBooks(e.target.value)}
          />
        </div>
        <div className="side-scroll">
          {sh.book ? (
            <>
              <div className="sh-block-head">
                <button className="tb-btn" onClick={() => sh.closeBook()}>
                  › كل الكتب
                </button>
                <b title={sh.book.title}>{sh.book.title}</b>
              </div>
              <div className="sh-sub">
                عناوين الكتاب ({sh.titles.length})
              </div>
              {tree.roots.map((t) => (
                <TitleNode
                  key={t.id}
                  title={t}
                  tree={tree}
                  level={1}
                  activePage={activePage}
                  onOpen={(n) => void sh.openPageByNumber(n)}
                />
              ))}
              {!sh.titles.length && <div className="empty-state">لا توجد عناوين.</div>}
              <div className="sh-sub">
                الصفحات ({sh.pages.length}
                {sh.book.pageCount ? ` من ${sh.book.pageCount.toLocaleString('en-US')}` : ''})
              </div>
              {sh.pages.map((p) => (
                <div
                  key={p.id}
                  className={`tnode sh-page${sh.page?.id === p.id ? ' sel' : ''}`}
                  onClick={() => void sh.openPage(p.id)}
                >
                  <span className="t">{p.part ? `ج${p.part} · ` : ''}ص{p.page}</span>
                </div>
              ))}
              {sh.pages.length < (sh.book.pageCount || 0) && (
                <div className="sh-more">
                  <button className="btn ghost" disabled={sh.pagesLoading} onClick={() => void sh.loadMorePages()}>
                    {sh.pagesLoading ? 'جارٍ التحميل…' : 'تحميل صفحات أكثر'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="sh-sub">
                الكتب {sh.booksTotal ? `(${sh.booksTotal.toLocaleString('en-US')})` : ''}
              </div>
              {sh.books.map((b) => (
                <div key={b.id} className="tnode sh-book" onClick={() => void sh.openBook(b.id)}>
                  <span className="t" title={b.title}>
                    {b.title}
                  </span>
                  {b.author ? <span className="c" title={b.author}>{b.author}</span> : null}
                </div>
              ))}
              {!sh.books.length && !sh.booksLoading && <div className="empty-state">لا توجد كتب.</div>}
              {sh.booksLoading && <div className="sh-sub">جارٍ التحميل…</div>}
              {sh.books.length < sh.booksTotal && (
                <div className="sh-more">
                  <button className="btn ghost" disabled={sh.booksLoading} onClick={() => void sh.loadMoreBooks()}>
                    تحميل كتب أكثر
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      <div className="hw-main">
        <div className="reader-head">
          <button className="tb-btn" disabled={!sh.page?.prev} onClick={() => sh.goPrev()}>
            ‹ السابق
          </button>
          <h1>{sh.page ? `${sh.page.bookName} · ص${sh.page.page}` : 'المكتبة الشاملة'}</h1>
          {sh.page && <span className="pill">{sh.page.part ? `ج${sh.page.part} / ` : ''}ص{sh.page.page}</span>}
          <button className="tb-btn" disabled={!sh.page?.next} onClick={() => sh.goNext()}>
            التالي ›
          </button>
          <button
            className="tb-btn"
            disabled={!sh.page}
            title="أضف/أزل من المفضلة"
            style={sh.bookmarked ? { color: 'var(--accent)' } : undefined}
            onClick={() => void sh.toggleBookmark()}
          >
            <span className="ic">{sh.bookmarked ? '★' : '☆'}</span>
          </button>
        </div>

        <div className="hw-toolbar sh-searchbar">
          <input
            className="side-search"
            placeholder="ابحث في المكتبة الشاملة…"
            value={termInput}
            onChange={(e) => setTermInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitSearch()}
          />
          <button className="btn" onClick={submitSearch}>
            بحث
          </button>
          {sh.results !== null && (
            <button className="btn ghost" onClick={() => sh.clearSearch()}>
              مسح
            </button>
          )}
        </div>

        {sh.pageLoading && <div className="loadbar" role="progressbar" aria-label="جارٍ التحميل" />}

        <div className="reader-scroll">
          {sh.searching ? (
            <div className="empty-state">جارٍ البحث…</div>
          ) : sh.results !== null ? (
            <div className="sh-results">
              <div className="sh-sub">نتائج البحث ({sh.results.length})</div>
              {!sh.results.length && <div className="empty-state">لا توجد نتائج.</div>}
              {sh.results.map((r) => {
                const snip = esc(r.snip || '')
                  .replace(/\[\[\[/g, '<mark>')
                  .replace(/\]\]\]/g, '</mark>')
                return (
                  <div key={r.id} className="r" onClick={() => void sh.openPage(r.id)}>
                    <div className="s">
                      {[r.bookName, r.page ? 'ص' + r.page : ''].filter(Boolean).join(' · ')}
                    </div>
                    <div className="snip" dangerouslySetInnerHTML={{ __html: snip }} />
                  </div>
                )
              })}
            </div>
          ) : sh.page ? (
            <article className="paper">
              <div className="doc">
                <div dangerouslySetInnerHTML={{ __html: bodyHtml(sh.page.body) }} />
                {sh.page.foot ? (
                  <div className="sh-foot">
                    <h4>الحواشي</h4>
                    <div dangerouslySetInnerHTML={{ __html: bodyHtml(sh.page.foot) }} />
                  </div>
                ) : null}
              </div>
            </article>
          ) : sh.book ? (
            <div className="sh-book-info">
              <h2>{sh.book.title}</h2>
              {sh.book.author ? (
                <div className="sh-author">
                  {sh.book.authorList?.length ? (
                    <button
                      className="lnk rawy"
                      onClick={() => void sh.openAuthor(sh.book!.authorList[0].id)}
                    >
                      {sh.book.author}
                    </button>
                  ) : (
                    sh.book.author
                  )}
                </div>
              ) : null}
              <div className="bio-meta">{bookMeta}</div>
            </div>
          ) : (
            <div className="empty-state">
              {app.loading ? (
                <span className="spinner big" />
              ) : (
                <>
                  <div className="logo">المكتبة الشاملة</div>
                  <div>اختر فئة ثم كتابًا من القائمة، أو ابحث في النصوص.</div>
                  {sh.stats && (
                    <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                      {sh.stats.books.toLocaleString('en-US')} كتاب ·{' '}
                      {sh.stats.authors.toLocaleString('en-US')} مؤلف ·{' '}
                      {sh.stats.pages.toLocaleString('en-US')} صفحة
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
