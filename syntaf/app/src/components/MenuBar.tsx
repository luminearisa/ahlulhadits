import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { useAuth } from '../auth'

type Item = { label: string; run?: () => void } | { sep: true }

export default function MenuBar() {
  const app = useApp()
  const auth = useAuth()
  const [open, setOpen] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const print = () => window.print()
  const copy = (text?: string) => {
    const sel = text || window.getSelection()?.toString() || ''
    if (sel) void navigator.clipboard?.writeText(sel)
    app.setToast(sel ? 'تم النسخ' : 'لا يوجد نص محدد')
  }

  const menus: Record<string, Item[]> = {
    ملف: [
      { label: 'طباعة', run: print },
      { label: 'نسخ النص المحدد', run: () => copy() },
      { sep: true },
      { label: 'معلومات الطبعة', run: () => void app.openEdition() },
      { label: 'تعريفات الكتب', run: () => void app.openDefinitions() },
    ],
    تحرير: [
      { label: 'نسخ', run: () => copy() },
      { label: 'تحديد الكل', run: () => document.execCommand('selectAll') },
      { sep: true },
      { label: 'إعدادات البرنامج', run: () => app.setModal({ type: 'settings' }) },
    ],
    عرض: [
      { label: 'عرض الصفحة المطبوعة', run: () => void app.openPageView() },
      { sep: true },
      { label: 'إظهار/إخفاء شجرة الكتب', run: () => app.setToast('استخدم زر الشجرة في شريط الأدوات') },
      { label: 'إظهار التشكيل', run: () => app.setShowDiac(!app.showDiac) },
      { label: 'ترقيم الأحاديث', run: () => app.setShowNum(!app.showNum) },
      { label: 'التعليقات والحواشي', run: () => app.setShowComments(!app.showComments) },
    ],
    بحث: [
      { label: 'بحث في النصوص', run: () => app.setModal({ type: 'search' }) },
      { label: 'بحث في الرواة', run: () => app.setModal({ type: 'rawysearch' }) },
      { sep: true },
      { label: 'مقارنة الكتب', run: () => app.setModal({ type: 'compare' }) },
    ],
    خدمات: [
      { label: 'التخريج', run: () => app.setServiceTab('takhrij') },
      { label: 'الأحكام', run: () => app.setServiceTab('ahkam') },
      { label: 'الأسانيد', run: () => app.setServiceTab('asanid') },
      { label: 'المتون المقارنة', run: () => app.setServiceTab('matn') },
      { label: 'الشواهد', run: () => app.setServiceTab('shawahed') },
      { label: 'الموضوعات', run: () => app.setServiceTab('subjects') },
      { sep: true },
      { label: 'عرض جميع الخدمات', run: () => app.setServiceTab('all') },
    ],
    مساعدة: [
      { label: 'تعليمات الاستخدام', run: () => app.info('تعليمات الاستخدام', helpHtml) },
      { label: 'إحصائيات البرنامج', run: () => void app.openStats() },
      { sep: true },
      { label: 'حول البرنامج', run: () => app.info('حول البرنامج', aboutHtml) },
    ],
  }

  return (
    <div className="hw-menubar" ref={ref}>
      {Object.keys(menus).map((name) => (
        <div key={name} style={{ position: 'relative' }}>
          <button
            className={open === name ? 'on' : ''}
            onClick={() => setOpen(open === name ? null : name)}
            onMouseEnter={() => open && setOpen(name)}
          >
            {name}
          </button>
          {open === name && (
            <div className="menu-pop" style={{ insetInlineStart: 0 }}>
              {menus[name].map((it, i) =>
                'sep' in it ? (
                  <hr key={i} />
                ) : (
                  <button
                    key={i}
                    onClick={() => {
                      setOpen(null)
                      it.run?.()
                    }}
                  >
                    {it.label}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
      <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
        <div className="seg sh-src" title="مصدر البيانات">
          <button className={app.source === 'sunan' ? 'active' : ''} onClick={() => app.setSource('sunan')}>
            جامع السنة النبوية
          </button>
          <button className={app.source === 'shamela' ? 'active' : ''} onClick={() => app.setSource('shamela')}>
            المكتبة الشاملة
          </button>
        </div>
        {auth.user ? (
          <>
            <span style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>{auth.user.display_name || auth.user.name}</span>
            <button onClick={() => app.setModal({ type: 'library' })}>مكتبتي</button>
            <button onClick={() => void auth.logout()}>خروج</button>
          </>
        ) : (
          <button onClick={() => app.setModal({ type: 'auth' })}>تسجيل الدخول</button>
        )}
      </div>
    </div>
  )
}

const aboutHtml = `
<div class="txt" style="font-family:var(--font-ui);line-height:1.8">
  <p><b>أهل الحديث</b> — نسخة ويب من «جامع السنة النبوية».</p>
  <p>الواجهة الخلفية: Laravel (PHP). الواجهة الأمامية: React + TypeScript.</p>
  <p>قاعدة البيانات الأصلية مستخرجة من البرنامج الأصلي وتُقرأ للعرض فقط.</p>
  <p style="color:var(--ink-soft)">الواجهة مستوحاة من تصميم macOS Tahoe.</p>
</div>`

const helpHtml = `
<div class="txt" style="font-family:var(--font-ui);line-height:1.9;font-size:13px">
  <p><b>التنقل:</b> اختر كتابًا من الشجرة ثم بابًا أو حديثًا. الأسهم في الشريط للأمام/الخلف.</p>
  <p><b>الروابط:</b> انقر على الراوي (أزرق)، الغريب (برتقالي)، الآية (أخضر)، الأعلام (بنفسجي) لعرض موادها.</p>
  <p><b>الخدمات:</b> أسفل الصفحة تظهر خدمات الحديث (تخريج، أحكام، أسانيد، متون، شواهد…).</p>
  <p><b>المكتبة:</b> سجّل الدخول لحفظ المفضلة والملاحظات وسجل القراءة.</p>
</div>`
