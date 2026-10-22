import { useState } from 'react'
import { useApp } from '../store'
import { useAuth } from '../auth'
import { apiDelete, apiGet, apiPost } from '../api'
import type { Bookmark } from '../types'

export default function Toolbar() {
  const app = useApp()
  const auth = useAuth()
  const [busy, setBusy] = useState(false)

  const canUse = !!app.current
  const kind = app.mode
  // Star state comes from the shared bookmark set, so it stays correct after
  // navigation/reload (previously it was local-only).
  const saved = !!app.current && app.isBookmarked(kind, app.current.id)

  const toggleBookmark = async () => {
    if (!auth.user) {
      app.setModal({ type: 'auth' })
      return
    }
    if (!app.current || busy) return
    setBusy(true)
    try {
      if (saved) {
        const d = await apiGet<{ bookmarks: Bookmark[] }>('/api/me/bookmarks')
        const found = d.bookmarks.find((b) => b.item_id === app.current!.id && b.kind === kind)
        if (found) await apiDelete(`/api/me/bookmarks/${found.id}`)
        app.setToast('أُزيل من المفضلة')
      } else {
        await apiPost('/api/me/bookmarks', {
          kind,
          item_id: app.current.id,
          book_id: (app.current as { book?: number }).book ?? null,
          title: app.head,
        })
        app.setToast('أُضيف إلى المفضلة')
      }
      await app.loadBookmarks()
    } catch {
      app.setToast('تعذّر حفظ المفضلة')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hw-toolbar">
      <button className="tb-btn" disabled={!canUse} onClick={() => app.current && void app.go(app.current.id, app.mode)}>
        <span className="ic">▤</span> عرض الحديث
      </button>
      <button className="tb-btn" disabled={!canUse} onClick={() => void app.openPageView()}>
        <span className="ic">🗎</span> الصفحة
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" disabled={!canUse || app.mode !== 'hadith'} onClick={() => app.setServiceTab('takhrij')}>
        <span className="ic">⌸</span> التخريج
      </button>
      <button className="tb-btn" disabled={!canUse || app.mode !== 'hadith'} onClick={() => app.setServiceTab('asanid')}>
        <span className="ic">⛓</span> السند
      </button>
      <button className="tb-btn" disabled={!canUse || app.mode !== 'hadith'} onClick={() => app.setServiceTab('matn')}>
        <span className="ic">❏</span> المتون
      </button>
      <button className="tb-btn" disabled={!canUse || app.mode !== 'hadith'} onClick={() => app.setServiceTab('all')}>
        <span className="ic">☰</span> كل الخدمات
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" onClick={() => app.setModal({ type: 'compare' })}>
        <span className="ic">⇄</span> النطاق
      </button>
      <button className="tb-btn" onClick={() => app.setModal({ type: 'rawysearch' })}>
        <span className="ic">☺</span> بحث الرواة
      </button>
      <button className="tb-btn" onClick={() => void app.openEdition()}>
        <span className="ic">ℹ</span> الطبعة
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" onClick={() => app.setShowDiac(!app.showDiac)} title="إظهار/إخفاء التشكيل">
        <span className="ic">{app.showDiac ? '◉' : '○'}</span> تشكيل
      </button>
      <button className="tb-btn" onClick={() => app.setShowNum(!app.showNum)}>
        <span className="ic">{app.showNum ? '◉' : '○'}</span> ترقيم
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" disabled={!canUse} onClick={() => void toggleBookmark()} title="أضف/أزل من المفضلة" style={saved ? { color: 'var(--accent)' } : undefined}>
        <span className="ic">{saved ? '★' : '☆'}</span> مفضلة
      </button>
      <button className="tb-btn" disabled={!canUse} onClick={() => app.setModal({ type: 'library', tab: 'notes' })} title="أضف ملاحظة على العنصر الحالي">
        <span className="ic">✎</span> ملاحظة
      </button>
      <button className="tb-btn" onClick={() => app.setModal({ type: 'library' })}>
        <span className="ic">▦</span> مكتبتي
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" onClick={() => window.print()}>
        <span className="ic">⎙</span> طباعة
      </button>
      <div style={{ marginInlineStart: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
        <label style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
          حجم النص
          <input
            type="range"
            min={80}
            max={150}
            step={5}
            value={Math.round(app.zoom * 100)}
            onChange={(e) => app.setZoom(Number(e.target.value) / 100)}
            style={{ marginInlineStart: 6, verticalAlign: 'middle' }}
          />
        </label>
      </div>
    </div>
  )
}
