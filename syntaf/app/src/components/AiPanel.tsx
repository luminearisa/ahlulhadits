import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiGet, apiPost, qs } from '../api'

type Mode = 'syarh' | 'takhrij' | 'gharib' | 'faedah'
type Lang = 'id' | 'ar'

interface AiResult {
  text: string
  mode: Mode
  lang: Lang
  model: string
  cached: boolean
  created_at?: string
}

const MODES: { key: Mode; label: string; hint: string }[] = [
  { key: 'syarh', label: 'شرح الحديث', hint: 'Penjelasan mendalam' },
  { key: 'takhrij', label: 'التخريج', hint: 'Sumber & sanad' },
  { key: 'gharib', label: 'غريب الحديث', hint: 'Kosakata sulit' },
  { key: 'faedah', label: 'الفوائد', hint: 'Pelajaran & hukum' },
]

const LANG_KEY = 'syntaf.ai.lang'

/** Minimal, safe Markdown renderer (escape first, then structure). */
function mdToHtml(src: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const inline = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,؛،!؟:]|$)/g, '$1<em>$2</em>')

  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`)
      list = null
    }
  }

  for (const raw of src.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      closeList()
      continue
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) {
      closeList()
      const lvl = Math.min(4, h[1].length + 1)
      out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`)
      continue
    }
    if (/^>\s?/.test(line)) {
      closeList()
      out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`)
      continue
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      closeList()
      out.push('<hr />')
      continue
    }
    const ul = /^[-*•]\s+(.*)$/.exec(line.trim())
    if (ul) {
      if (list !== 'ul') {
        closeList()
        out.push('<ul>')
        list = 'ul'
      }
      out.push(`<li>${inline(ul[1])}</li>`)
      continue
    }
    const ol = /^\d+[.)]\s+(.*)$/.exec(line.trim())
    if (ol) {
      if (list !== 'ol') {
        closeList()
        out.push('<ol>')
        list = 'ol'
      }
      out.push(`<li>${inline(ol[1])}</li>`)
      continue
    }
    closeList()
    out.push(`<p>${inline(line)}</p>`)
  }
  closeList()

  return out.join('\n')
}

export default function AiPanel({
  id,
  open,
  onClose,
}: {
  id: number | null
  open: boolean
  onClose: () => void
}) {
  const [mode, setMode] = useState<Mode>('syarh')
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem(LANG_KEY)
    return saved === 'ar' ? 'ar' : 'id'
  })
  const [text, setText] = useState('')
  const [meta, setMeta] = useState<{ cached: boolean; model: string; seconds?: number } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [copied, setCopied] = useState(false)
  const seq = useRef(0)
  const cache = useRef<Record<string, string>>({})

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang)
  }, [lang])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Load a cached explanation (no model call) whenever the selection changes.
  useEffect(() => {
    if (!open || !id) return
    seq.current++
    const k = `${id}:${mode}:${lang}`
    const done = cache.current[k]
    if (done !== undefined) {
      setText(done)
      setError('')
      return
    }
    let live = true
    const my = seq.current
    setText('')
    setMeta(null)
    setError('')
    setLoading(true)
    apiGet<{ exists: boolean; result: AiResult | null }>(`/api/ai/hadith/${id}${qs({ mode, lang })}`)
      .then((r) => {
        if (!live || my !== seq.current) return
        if (r?.result?.text) {
          cache.current[k] = r.result.text
          setText(r.result.text)
          setMeta({ cached: true, model: r.result.model })
        }
      })
      .catch(() => {})
      .finally(() => {
        if (live && my === seq.current) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [open, id, mode, lang])

  // Elapsed timer while the model is generating.
  useEffect(() => {
    if (!loading) return
    setElapsed(0)
    const t0 = Date.now()
    const t = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => window.clearInterval(t)
  }, [loading])

  const generate = useCallback(
    async (fresh = false) => {
      if (!id || loading) return
      const my = ++seq.current
      setLoading(true)
      setError('')
      setText('')
      setMeta(null)
      try {
        const r = await apiPost<AiResult>(`/api/ai/hadith/${id}`, { mode, lang, fresh })
        if (my !== seq.current) return
        cache.current[`${id}:${mode}:${lang}`] = r.text
        setText(r.text)
        setMeta({ cached: r.cached, model: r.model })
      } catch (e) {
        if (my === seq.current) setError(e instanceof Error ? e.message : 'Gagal meminta penjelasan.')
      } finally {
        if (my === seq.current) setLoading(false)
      }
    },
    [id, mode, lang, loading],
  )

  const html = useMemo(() => (text ? mdToHtml(text) : ''), [text])

  const copy = async () => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard blocked */
    }
  }

  const activeMode = MODES.find((m) => m.key === mode) || MODES[0]

  return (
    <aside className={`ai-panel${open ? ' open' : ''}`} aria-hidden={!open}>
      <header className="ai-head">
        <span className="ai-orb">✦</span>
        <div className="ai-title">
          <strong>شرح الحديث بالذكاء الاصطناعي</strong>
          <small>{meta?.model || 'DeepSeek V4.1 Flash'}</small>
        </div>
        <button className="ai-x" onClick={onClose} title="إغلاق" aria-label="إغلاق">
          ✕
        </button>
      </header>

      <div className="ai-tabs" role="tablist">
        {MODES.map((m) => (
          <button
            key={m.key}
            role="tab"
            aria-selected={m.key === mode}
            className={`ai-tab${m.key === mode ? ' active' : ''}`}
            onClick={() => setMode(m.key)}
            title={m.hint}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="ai-sub">
        <div className="ai-lang" role="group" aria-label="Bahasa jawaban">
          <button className={lang === 'id' ? 'active' : ''} onClick={() => setLang('id')}>
            Indonesia
          </button>
          <button className={lang === 'ar' ? 'active' : ''} onClick={() => setLang('ar')}>
            العربية
          </button>
        </div>
        <span className="grow" />
        {meta?.cached && <span className="ai-chip">tersimpan</span>}
        {text && (
          <button className="ai-mini" onClick={copy} title="Salin">
            {copied ? '✓' : '⧉'}
          </button>
        )}
      </div>

      <div className="ai-body">
        {!id ? (
          <div className="ai-empty">اختر حديثًا أولًا.</div>
        ) : loading ? (
          <div className="ai-loading">
            <span className="spinner big" />
            <div>AI sedang membaca hadits & data takhrij…</div>
            <small>{elapsed}s</small>
            <div className="ai-skeleton">
              <span /><span /><span /><span />
            </div>
          </div>
        ) : error ? (
          <div className="ai-error">
            <div>تعذّر إنشاء الشرح.</div>
            <p>{error}</p>
            <button className="ai-cta" onClick={() => void generate(true)}>
              Coba lagi
            </button>
          </div>
        ) : text ? (
          <article className="ai-output" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <div className="ai-empty">
            <div className="ai-empty-ic">✦</div>
            <strong>{activeMode.label}</strong>
            <p>{activeMode.hint} — berdasarkan teks hadits, takhrij, sanad, dan penilaian ulama yang tersedia di basis data.</p>
            <button className="ai-cta" onClick={() => void generate(false)}>
              Jelaskan hadits ini
            </button>
          </div>
        )}
      </div>

      <footer className="ai-foot">
        <span className="ai-note">Hasil AI — periksa rujukan aslinya.</span>
        <span className="grow" />
        {text && !loading && (
          <button className="ai-mini" onClick={() => void generate(true)} title="Buat ulang">
            ↻
          </button>
        )}
      </footer>
    </aside>
  )
}
