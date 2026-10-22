/**
 * Markup renderer — faithful port of HadithXSL.xsl + base.html emulation
 * from the original web app (public/app.js).
 */

const DELETE = (s: string): string => String(s ?? '')
const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  )

interface Node {
  name?: string
  attrs?: Record<string, string>
  children?: Node[]
  text?: string
}

function parseMarkup(src: string): Node {
  const root: Node = { name: '#root', attrs: {}, children: [] }
  const stack: Node[] = [root]
  let i = 0
  const pushText = (t: string) => {
    if (!t) return
    if (t.includes('&')) {
      t = t.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+);/g, (_all, e: string) => {
        if (e === 'amp') return '&'
        if (e === 'lt') return '<'
        if (e === 'gt') return '>'
        if (e === 'quot') return '"'
        if (e === 'apos') return "'"
        if (e === 'nbsp') return '\u00a0'
        return String.fromCharCode(Number(e.slice(1)))
      })
    }
    stack[stack.length - 1].children!.push({ text: t })
  }
  while (i < src.length) {
    const lt = src.indexOf('<', i)
    if (lt < 0) {
      pushText(src.slice(i))
      break
    }
    if (lt > i) pushText(src.slice(i, lt))
    const gt = src.indexOf('>', lt + 1)
    if (gt < 0) {
      pushText(src.slice(lt))
      break
    }
    let inner = src.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!inner) continue
    if (inner[0] === '/') {
      const name = inner.slice(1).trim()
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) {
          stack.length = k
          break
        }
      }
      continue
    }
    const selfClose = inner.endsWith('/')
    if (selfClose) inner = inner.slice(0, -1).trim()
    const sp = inner.search(/[\s]/)
    const name = (sp < 0 ? inner : inner.slice(0, sp)).trim()
    if (!name) continue
    const attrs: Record<string, string> = {}
    const rest = sp < 0 ? '' : inner.slice(sp)
    const re = /([^\s=]+)\s*=\s*"([^"]*)"/g
    let m: RegExpExecArray | null
    while ((m = re.exec(rest))) attrs[m[1]] = m[2]
    const node: Node = { name, attrs, children: [] }
    stack[stack.length - 1].children!.push(node)
    if (!selfClose) stack.push(node)
  }
  return root
}

const DROP = new Set([
  'متن_مخفي', 'سند_مخفي', 'تعليق_مخفي', 'ترقيم_حرف', 'إضافي',
  'مصطلح_متون_مخفي', 'شرح_مخفي',
])

export const stripDiacritics = (s: string): string =>
  String(s ?? '').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')

export const textOf = (n: Node): string => {
  if (n.text !== undefined) return n.text
  return (n.children || []).map(textOf).join('')
}

interface RenderOpt {
  diac: boolean
}

function renderChildren(node: Node, opt: RenderOpt): string {
  return (node.children || []).map((c) => renderNode(c, opt)).join('')
}

function renderNode(n: Node, opt: RenderOpt): string {
  if (n.text !== undefined) {
    const t = opt.diac ? n.text : stripDiacritics(n.text)
    return esc(t).replace(/\n/g, '<br>')
  }
  const name = n.name!
  const A = n.attrs || {}
  if (DROP.has(name)) return ''
  const kids = () => renderChildren(n, opt)
  switch (name) {
    case 'الصفحات':
      return `<span class="Page" title="رقم الجزء/رقم الصفحة"><span class="pgico">▤</span>[${esc(A['جزء'] || '')}/${esc(A['صفحة'] || '')}] </span>`
    case 'الجزء':
      return `<span class="Part" title="رقم الجزء">[${esc(A['جزء'] || A['رقم'] || '')}] </span>`
    case 'رقم_حديث':
    case 'رقم_حديث_للعرض':
      if (A['نوع'] !== 'مطبوع') return ''
      return `<span class="HadithNum">${kids()}</span>`
    case 'نه':
    case 'NewLine':
      return '<br>'
    case 'Enter':
    case 'Paragraph':
      return '.<br>'
    case 'متن': {
      const inner = kids()
      return A['Highlight'] === 'True'
        ? `<span class="Matn"><span class="Highlight">${inner}</span></span>`
        : `<span class="Matn">${inner}</span>`
    }
    case 'قرآن': {
      const verses = (n.children || []).filter((c) => c.name === 'آية')
      if (!verses.length) return kids()
      let out = '<span class="Quran">{</span>'
      verses.forEach((v, idx) => {
        if (idx) out += '<span class="Quran">*</span>'
        out += renderNode(v, opt)
      })
      out += '<span class="Quran">}</span>'
      return out
    }
    case 'آية': {
      const title = `${A['السورة'] || ''}: ${A['الآية'] || ''}`
      const link = String(A['ربط'] || '').trim()
      const attrs = link
        ? ` data-kind="ayah" data-link="${esc(link)}" data-sura="${esc(A['السورة'] || '')}" data-aya="${esc(A['الآية'] || '')}"`
        : ''
      return `<span class="Quran${link ? ' lnk ayah' : ''}" title="${esc(title)}"${attrs}>${kids()}</span>`
    }
    case 'راوي': {
      const link = String(A['ربط'] || '').trim()
      const nm = String(A['اسم'] || '').trim()
      return link
        ? `<span class="lnk rawy" data-kind="rawy" data-link="${esc(link)}" data-name="${esc(nm)}">${kids()}</span>`
        : kids()
    }
    case 'غريب': {
      const link = String(A['ربط'] || '').trim()
      return link
        ? `<span class="lnk gharib" data-kind="gharib" data-link="${esc(link)}">${kids()}</span>`
        : kids()
    }
    case 'علم_رجل':
    case 'علم_نساء':
    case 'علم_نبي': {
      const link = String(A['ربط'] || '').trim()
      const nm = textOf(n)
      return link
        ? `<span class="lnk alam" data-kind="alam" data-link="${esc(link)}" data-name="${esc(nm)}">${kids()}</span>`
        : kids()
    }
    case 'علم_مكان': {
      const link = String(A['ربط'] || '').trim()
      return link
        ? `<span class="lnk gharib" data-kind="gharib" data-link="${esc(link)}" data-sub="place">${kids()}</span>`
        : kids()
    }
    case 'مصطلح_صيغ':
    case 'مصطلح_متون':
    case 'مصطلح':
      return `<span class="term" title="مصطلح حديثي">${kids()}</span>`
    case 'قول':
      return `<span class="quote">${kids()}</span>`
    case 'عنوان_رئيسي':
      return `<span class="MainTitle">${kids()}</span><br>`
    case 'عنوان_فرعي':
      return `<span class="SubTitle">${kids()}</span>`
    case 'شعر': {
      const lines = (n.children || []).filter((c) => c.name === 'شطر_بيت')
      if (!lines.length) return kids()
      const width = lines.length === 3 ? '40%' : '80%'
      let rows = ''
      for (let i = 0; i < lines.length; i += 2) {
        const a = lines[i]
        const b = lines[i + 1]
        rows += '<tr>'
        if (b) {
          rows +=
            `<td class="Poetry" width="45%">${renderNode(a, opt)}</td>` +
            '<td width="10%"></td>' +
            `<td class="Poetry" width="45%">${renderNode(b, opt)}</td>`
        } else {
          rows += `<td class="Poetry">${renderNode(a, opt)}</td>`
        }
        rows += '</tr>'
      }
      return `<table class="PoetryTable" width="${width}" align="center">${rows}</table>`
    }
    case 'هامش':
      return `<span class="fn"><a class="FootNoteLink" title="${esc(textOf(n))}">(${esc(A['ID'] || '')})</a></span>`
    case 'Margin':
      return '<hr class="margin-rule">' + kids()
    case 'FootNote':
      return `<span class="FootNote"><a class="FootNoteLink">(${esc(A['ID'] || '')})</a> ${kids()}</span><br>`
    case 'نص':
    case 'هامش_مخفي':
      return ''
    default: {
      const inner = kids()
      if (A['Highlight'] === 'True') return `<span class="Highlight">${inner}</span>`
      return inner
    }
  }
}

export function renderMarkup(raw: string, opt: RenderOpt): string {
  if (!raw) return ''
  const src = String(raw)
  if (src.indexOf('<') < 0) return esc(opt.diac ? src : stripDiacritics(src))
  return renderChildren(parseMarkup(src), opt)
}

export function plainText(raw: string): string {
  if (!raw) return ''
  const walk = (n: Node): string => {
    if (n.text !== undefined) return n.text
    return (n.children || []).map(walk).join('')
  }
  return parseMarkup(String(raw))
    .children!.map(walk)
    .join('')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

export { DELETE as noop }
