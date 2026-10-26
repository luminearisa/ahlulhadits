import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { useLinks } from '../links'
import AiPanel from './AiPanel'

export default function Reader() {
  const app = useApp()
  const links = useLinks()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [aiOpen, setAiOpen] = useState(false)

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [app.current?.id, app.current?.isChapter])

  // Add/remove the ★ marker on chapter-list items that are bookmarked.
  useEffect(() => {
    const root = scrollRef.current
    if (!root) return
    root.querySelectorAll<HTMLElement>('.hitem[data-chapter-item]').forEach((el) => {
      const id = Number(el.dataset.chapterItem)
      const on = app.isBookmarked(app.mode, id)
      let mk = el.querySelector<HTMLElement>(':scope > .bmk')
      if (on && !mk) {
        mk = document.createElement('span')
        mk.className = 'bmk'
        mk.textContent = '★'
        mk.title = 'في المفضلة'
        el.insertBefore(mk, el.firstChild)
      } else if (!on && mk) {
        mk.remove()
      }
    })
  }, [app.chapterHtml, app.bookmarks, app.mode, app.isBookmarked])

  const cur = app.current
  const next = cur?.next as { id: number } | null | undefined
  const prev = cur?.prev as { id: number } | null | undefined
  const canExplain = Boolean(cur && app.mode === 'hadith' && !(cur as { isChapter?: boolean }).isChapter && cur.id)

  return (
    <div className="hw-main">
      <div className="reader-head">
        <button className="tb-btn" disabled={!prev} onClick={() => prev && void app.go(prev.id, app.mode)}>
          ‹ السابق
        </button>
        <h1>{app.head}</h1>
        <span className="pill">{app.pageIndicator}</span>
        <button className="tb-btn" disabled={!next} onClick={() => next && void app.go(next.id, app.mode)}>
          التالي ›
        </button>
        {canExplain && (
          <button
            className="tb-btn ai-launch"
            onClick={() => setAiOpen(true)}
            title="شرح هذا الحديث بالذكاء الاصطناعي"
          >
            <span className="ai-spark">✦</span> شرح بالذكاء
          </button>
        )}
      </div>

      {app.loading && <div className="loadbar" role="progressbar" aria-label="جارٍ التحميل" />}

      <div className="reader-scroll" ref={scrollRef} onClick={links}>
        {app.loading && (
          <div className="loadchip">
            <span className="spinner" />
            <span>جارٍ التحميل…</span>
          </div>
        )}
        {!cur ? (
          <div className="empty-state">
            {app.loading ? (
              <span className="spinner big" />
            ) : (
              <>
                <div className="logo">جامع السنة النبوية</div>
                <div>اختر كتابًا من الشجرة ثم اختر بابًا أو حديثًا للقراءة.</div>
                <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                  ٣٣٩٬٦٠٧ حديث · ٦٠٠٬٥٧٥ نص خدمة · ٢٧٦٬٣٥٥ ورقة
                </div>
              </>
            )}
          </div>
        ) : (
          <article className="paper">
            <div className={`doc${app.showComments ? '' : ' no-comments'}`}>
              <div dangerouslySetInnerHTML={{ __html: app.pageHtml || '<p class="placeholder">لا يوجد نص لهذا الموضع.</p>' }} />
              {app.chapterCount > 0 && (
                <div
                  className="chapter-items"
                  dangerouslySetInnerHTML={{ __html: app.chapterHtml }}
                />
              )}
            </div>
          </article>
        )}
      </div>
      <AiPanel
        id={canExplain ? Number(cur?.id) : null}
        open={aiOpen}
        onClose={() => setAiOpen(false)}
      />
    </div>
  )
}
