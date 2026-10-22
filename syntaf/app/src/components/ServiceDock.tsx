import { useMemo, useState } from 'react'
import type { MouseEvent } from 'react'
import { useApp } from '../store'
import { useLinks } from '../links'
import { renderMarkup } from '../render'
import type { HadithServices, ServiceRowLite } from '../types'

export default function ServiceDock() {
  const app = useApp()
  const links = useLinks()
  const [filter, setFilter] = useState<number | null>(null)
  const d = app.services

  const cats = useMemo(() => {
    if (!d) return []
    return buildCategories(d, app.mode, app.showDiac, app.bookTitleOf, app.serviceTab, filter, setFilter)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, app.mode, app.showDiac, app.serviceTab, filter])

  if (!d || app.mode !== 'hadith') return null

  const active = cats.find((c) => c.key === app.serviceTab) || cats[0]

  const onBodyClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    const bf = t.closest('[data-book-filter]') as HTMLElement | null
    if (bf) {
      setFilter(Number(bf.dataset.bookFilter))
      return
    }
    if (t.closest('[data-clear-filter]')) {
      setFilter(null)
      return
    }
    links(e)
  }

  return (
    <div className={`service-dock${app.dockOpen ? '' : ' collapsed'}`}>
      <div className="sd-head">
        <button className="sd-toggle" onClick={() => app.setDockOpen(!app.dockOpen)} title="طيّ الخدمات">
          {app.dockOpen ? '▾' : '▴'}
        </button>
        {cats.map((c) => (
          <button
            key={c.key}
            className={`sd-tab${c.key === active?.key ? ' active' : ''}`}
            onClick={() => app.setServiceTab(c.key)}
          >
            {c.label} <span className="n">{c.count}</span>
          </button>
        ))}
        {!cats.length && <span className="sd-tab active">لا توجد خدمات</span>}
      </div>
      {app.dockOpen && (
        <div className="sd-body" onClick={onBodyClick}>
          {active ? (
            <div
              dangerouslySetInnerHTML={{
                __html: active.html,
              }}
            />
          ) : (
            <div className="sd-empty">لا توجد خدمات مسجلة لهذا الحديث.</div>
          )}
        </div>
      )}
    </div>
  )
}

interface Cat {
  key: string
  label: string
  count: number
  html: string
}

const rowHtml = (r: ServiceRowLite, bookTitleOf: (id: number) => string): string => {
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

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  )

function parallelSection(title: string, list: ServiceRowLite[], bookTitleOf: (id: number) => string): string {
  const rows = (list || []).slice(0, 60)
  if (!rows.length) return '<div class="sd-empty">لا توجد نتائج.</div>'
  return `<div class="sd-section"><h4>${esc(title)} (${rows.length})</h4>${rows
    .map((r) => rowHtml(r, bookTitleOf))
    .join('')}</div>`
}

function buildCategories(
  d: HadithServices,
  mode: 'hadith' | 'service',
  diac: boolean,
  bookTitleOf: (id: number) => string,
  tab: string,
  filter: number | null,
  setFilter: (n: number | null) => void,
): Cat[] {
  void mode
  const cats: Cat[] = []
  const add = (key: string, label: string, count: number, html: string) => {
    if (count > 0) cats.push({ key, label, count, html })
  }

  // Takhrij
  {
    let out = ''
    const books = d.takhrijBooks || []
    if (books.length) {
      out += `<div class="sd-section"><h4>كتب التخريج (${books.length})</h4>`
      for (const b of books) {
        out += `<div class="sd-row" data-book-filter="${b.bookId}">
          <span class="bk">${esc(b.title)}</span>
          <span class="tx">${esc(b.author || '')}</span>
          <span class="sc">${b.n || 0}</span>
        </div>`
      }
      out += '</div>'
    }
    let list = d.parallels || []
    if (filter) list = list.filter((r) => Number(r.bookId) === Number(filter))
    out += parallelSection(filter ? `أطراف في: كتاب ${filter}` : 'أطراف الأحاديث المقارنة', list, bookTitleOf)
    if (filter) out += `<div class="sd-close-row"><button data-clear-filter="1">عرض جميع الكتب</button></div>`
    add('takhrij', 'التخريج', (books.length ? 1 : 0) + (d.parallels?.length || 0), out)
  }

  add(
    'ahkam',
    'الأحكام',
    d.judgments?.length || 0,
    `<div class="sd-section"><h4>أحكام العلماء (${d.judgments.length})</h4>${
      (d.judgments || [])
        .map(
          (j) =>
            `<div class="sd-row" ${j.sid ? `data-nav-id="${j.sid}" data-nav-kind="service"` : ''}>
        <span class="bk">${esc(j.scientist || 'حكم')}</span>
        <span class="tx" title="${esc(j.say || '')}">${esc(j.say || '')}</span>
      </div>`,
        )
        .join('') || '<div class="sd-empty">لا توجد أحكام.</div>'
    }</div>`,
  )

  add(
    'asanid',
    'الأسانيد',
    d.isnads?.length || 0,
    `<div class="sd-section"><h4>الأسانيد (${d.isnads.length})</h4>${
      (d.isnads || [])
        .map((s) => {
          const names = (s.chain || [])
            .map((r) => `<a data-rawy-id="${r.id}" title="${esc(r.name)}">${esc(r.name)}</a>`)
            .join(' ← ')
          return `<div class="sd-chain">
        <div class="names">${names || '—'}</div>
        <div class="meta">${esc((s.typeNames || []).join(' · ') || 'سند')}${
            s.hcount ? ` · ${Number(s.hcount).toLocaleString('en-US')} حديث` : ''
          }</div></div>`
        })
        .join('') || '<div class="sd-empty">لا توجد أسانيد.</div>'
    }</div>`,
  )

  add('matn', 'المتون', d.comparisons?.length || 0, parallelSection('المتون المقارنة', d.comparisons || [], bookTitleOf))
  add('shawahed', 'الشواهد', d.shawahedItems?.length || 0, parallelSection('الشواهد والمتابعات', d.shawahedItems || [], bookTitleOf))

  add(
    'subjects',
    'الموضوعات',
    d.subjects?.length || 0,
    `<div class="sd-section"><h4>الموضوعات (${d.subjects.length})</h4>${(d.subjects || [])
      .map((s) => `<div class="sd-row" data-subject-id="${s.id}"><span class="tx">${esc(s.title || '')}</span></div>`)
      .join('')}</div>`,
  )

  add(
    'compound',
    'المتون المجمعة',
    d.compound?.length || 0,
    (d.compound || [])
      .map(
        (x) =>
          `<div class="sd-section"><h4>متن مجمع ${x.id}</h4><div class="sd-snippet">${renderMarkup(x.matn || '', {
            diac,
          })}</div></div>`,
      )
      .join('') || '<div class="sd-empty">لا توجد متون مجمعة.</div>',
  )

  for (const g of d.groups || []) {
    if (!g.items?.length) continue
    const html = `<div class="sd-section"><h4>${esc(g.title)} (${g.items.length})</h4>${g.items
      .map(
        (x) =>
          `<div class="sd-row" data-nav-id="${x.sid}" data-nav-kind="service">
        <span class="bk">${esc(x.bookName || '')}${x.page ? ` · ص${x.page}` : ''}</span>
        <span class="tx" title="${esc(x.tarf || '')}">${esc(x.tarf || x.snippet || '')}</span>
      </div>`,
      )
      .join('')}</div>`
    cats.push({ key: 'g' + g.type, label: g.title || 'خدمة ' + g.type, count: g.items.length, html })
  }

  const total =
    (d.parallels?.length || 0) +
    (d.judgments?.length || 0) +
    (d.isnads?.length || 0) +
    (d.groups || []).reduce((n, g) => n + (g.items?.length || 0), 0)
  if (total > 0) {
    let all = parallelSection('التخريج والمقارنة', d.parallels || [], bookTitleOf)
    all += cats.find((c) => c.key === 'ahkam')?.html || ''
    all += cats.find((c) => c.key === 'asanid')?.html || ''
    for (const c of cats) if (c.key.startsWith('g')) all += c.html
    all += cats.find((c) => c.key === 'subjects')?.html || ''
    all += cats.find((c) => c.key === 'compound')?.html || ''
    cats.push({ key: 'all', label: 'الكل', count: total, html: all })
  }

  // active tab computed by caller; remove unused warn
  void tab
  void setFilter
  return cats
}
