import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { useAuth } from '../auth'
import { ShamelaProvider } from '../shamela'
import MenuBar from './MenuBar'
import Toolbar from './Toolbar'
import Sidebar from './Sidebar'
import Reader from './Reader'
import Shamela from './Shamela'
import ServiceDock from './ServiceDock'
import Modals from './Modals'
import type { Mode } from '../types'

export default function Window() {
  const app = useApp()
  const auth = useAuth()
  const [showSidebar, setShowSidebar] = useState(true)
  // Full-bleed by default: the app fills the whole viewport. The framed
  // (floating "macOS window") look is opt-in via the title-bar toggle.
  const [framed, setFramed] = useState(false)

  // Deep links: #hadith=ID / #service=ID. Also handles the Back/Forward
  // buttons (popstate). The store ignores a navigation that targets the item
  // already shown, so this can never cause a reload loop.
  const appRef = useRef(app)
  appRef.current = app
  useEffect(() => {
    const apply = () => {
      const h = window.location.hash.replace(/^#/, '')
      const m = /^(hadith|service)=(\d+)$/.exec(h)
      if (m) void appRef.current.go(Number(m[2]), m[1] as Mode)
    }
    apply()
    window.addEventListener('hashchange', apply)
    window.addEventListener('popstate', apply)
    return () => {
      window.removeEventListener('hashchange', apply)
      window.removeEventListener('popstate', apply)
    }
  }, [])

  const isShamela = app.source === 'shamela'

  return (
    <ShamelaProvider>
      <div className="tahoe-bg" />
      <div className={`hw-stage${framed ? ' framed' : ''}`}>
        <div className="hw-window">
          <div className="hw-titlebar">
            <div className="hw-title">
              أهل الحديث — {isShamela ? 'المكتبة الشاملة' : 'جامع السنة النبوية'}
            </div>
            <div className="hw-title-actions">
              <button className="tb-btn" onClick={() => setShowSidebar((v) => !v)} title="إظهار/إخفاء الشجرة">
                <span className="ic">◧</span> الشجرة
              </button>
              <button
                className="tb-btn"
                onClick={() => setFramed((v) => !v)}
                title={framed ? 'عرض بملء الصفحة' : 'عرض كنافذة'}
              >
                <span className="ic">{framed ? '⤢' : '⤡'}</span> {framed ? 'ملء الصفحة' : 'نافذة'}
              </button>
              {auth.user ? <span className="chip">{auth.user.display_name || auth.user.name}</span> : null}
            </div>
          </div>

          <MenuBar />
          {!isShamela && <Toolbar />}

          <div className="hw-body">
            {isShamela ? (
              <Shamela />
            ) : (
              <>
                {showSidebar && <Sidebar />}
                <Reader />
              </>
            )}
          </div>

          {!isShamela && <ServiceDock />}

          <div className="statusbar">
            {app.loading ? <span className="spinner" /> : <span>●</span>}
            <span>{app.status}</span>
            <span className="grow" />
            <span>{isShamela ? 'المكتبة الشاملة' : app.mode === 'service' ? 'كتب خدمية' : 'كتب المتون'}</span>
            <span>جزء/صفحة: {app.pageIndicator}</span>
          </div>
        </div>
      </div>
      <Modals />
      {app.toast && <div className="toast">{app.toast}</div>}
    </ShamelaProvider>
  )
}
