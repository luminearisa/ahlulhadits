import React from 'react'
import { StyleSheet, Text } from 'react-native'
import { colors, font } from './theme'

/**
 * Faithful port of the original HadithXSL markup renderer, retargeted to
 * React Native. Instead of HTML strings it produces a tree of <Text> nodes
 * whose links are pressable.
 */

interface Node {
  name?: string
  attrs?: Record<string, string>
  children?: Node[]
  text?: string
}

const DROP = new Set([
  'متن_مخفي', 'سند_مخفي', 'تعليق_مخفي', 'ترقيم_حرف', 'إضافي',
  'مصطلح_متون_مخفي', 'شرح_مخفي',
])

export const stripDiacritics = (s: string): string =>
  String(s ?? '').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')

function decodeEntities(t: string): string {
  if (!t.includes('&')) return t
  return t.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+);/g, (_all, e: string) => {
    if (e === 'amp') return '&'
    if (e === 'lt') return '<'
    if (e === 'gt') return '>'
    if (e === 'quot') return '"'
    if (e === 'apos') return "'"
    if (e === 'nbsp') return '\u00a0'
    return String.fromCharCode(Number(e.slice(1)))
  })
}

export function parseMarkup(src: string): Node {
  const root: Node = { name: '#root', attrs: {}, children: [] }
  const stack: Node[] = [root]
  let i = 0
  const pushText = (t: string) => {
    if (!t) return
    stack[stack.length - 1].children!.push({ text: decodeEntities(t) })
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

export const textOf = (n: Node): string => {
  if (n.text !== undefined) return n.text
  return (n.children || []).map(textOf).join('')
}

export function plainText(raw: string): string {
  if (!raw) return ''
  const walk = (n: Node): string => (n.text !== undefined ? n.text : (n.children || []).map(walk).join(''))
  return parseMarkup(String(raw)).children!.map(walk).join('').replace(/[ \t]+/g, ' ').trim()
}

export interface MarkupCtx {
  diac: boolean
  showNum: boolean
  showPage: boolean
  showComments: boolean
  onRawy?: (link: string, name?: string) => void
  onGharib?: (link: string, sub?: string) => void
  onAyah?: (link: string, text: string, sura?: string, aya?: string) => void
  onAlam?: (link: string, name?: string) => void
  onFootnote?: (n: number) => void
}

interface RNode {
  node: Node
  key: number
}

function renderChildren(node: Node, ctx: MarkupCtx, keyBase: string): React.ReactNode[] {
  return (node.children || []).map((c, i) => renderNode(c, ctx, `${keyBase}.${i}`))
}

function renderNode(n: Node, ctx: MarkupCtx, key: string): React.ReactNode {
  if (n.text !== undefined) {
    const t = ctx.diac ? n.text : stripDiacritics(n.text)
    return t
  }
  const name = n.name!
  const A = n.attrs || {}
  if (DROP.has(name)) return null
  const kids = () => renderChildren(n, ctx, key)

  switch (name) {
    case 'الصفحات':
      if (!ctx.showPage) return null
      return (
        <Text key={key} style={s.page}>
          [{A['جزء'] || ''}/{A['صفحة'] || ''}]
        </Text>
      )
    case 'الجزء':
      if (!ctx.showPage) return null
      return (
        <Text key={key} style={s.page}>
          [{A['جزء'] || A['رقم'] || ''}]
        </Text>
      )
    case 'رقم_حديث':
    case 'رقم_حديث_للعرض':
      if (A['نوع'] !== 'مطبوع' || !ctx.showNum) return null
      return (
        <Text key={key} style={s.num}>
          {kids()}
        </Text>
      )
    case 'نه':
    case 'NewLine':
      return '\n'
    case 'Enter':
    case 'Paragraph':
      return '.\n'
    case 'متن':
      return (
        <Text key={key} style={s.matn}>
          {kids()}
        </Text>
      )
    case 'قرآن': {
      const verses = (n.children || []).filter((c) => c.name === 'آية')
      if (!verses.length) return <Text key={key}>{kids()}</Text>
      const out: React.ReactNode[] = []
      verses.forEach((v, idx) => {
        if (idx) out.push(<Text key={`${key}.s${idx}`} style={s.quranMark}>{' * '}</Text>)
        out.push(renderNode(v, ctx, `${key}.v${idx}`))
      })
      return (
        <Text key={key} style={s.quran}>
          <Text style={s.quranMark}>{'{'}</Text>
          {out}
          <Text style={s.quranMark}>{'}'}</Text>
        </Text>
      )
    }
    case 'آية': {
      const link = String(A['ربط'] || '').trim()
      const sura = A['السورة'] || ''
      const aya = A['الآية'] || ''
      return (
        <Text
          key={key}
          style={[s.quran, link ? s.linkAyah : null]}
          onPress={link ? () => ctx.onAyah?.(link, textOf(n), sura, aya) : undefined}
        >
          {kids()}
          {aya ? <Text style={s.ayahMark}> ﴿{aya}﴾</Text> : null}
        </Text>
      )
    }
    case 'راوي': {
      const link = String(A['ربط'] || '').trim()
      const nm = String(A['اسم'] || '').trim()
      return link ? (
        <Text key={key} style={s.linkRawy} onPress={() => ctx.onRawy?.(link, nm)}>
          {kids()}
        </Text>
      ) : (
        <Text key={key}>{kids()}</Text>
      )
    }
    case 'غريب': {
      const link = String(A['ربط'] || '').trim()
      return link ? (
        <Text key={key} style={s.linkGharib} onPress={() => ctx.onGharib?.(link)}>
          {kids()}
        </Text>
      ) : (
        <Text key={key}>{kids()}</Text>
      )
    }
    case 'علم_رجل':
    case 'علم_نساء':
    case 'علم_نبي': {
      const link = String(A['ربط'] || '').trim()
      const nm = textOf(n)
      return link ? (
        <Text key={key} style={s.linkAlam} onPress={() => ctx.onAlam?.(link, nm)}>
          {kids()}
        </Text>
      ) : (
        <Text key={key}>{kids()}</Text>
      )
    }
    case 'علم_مكان': {
      const link = String(A['ربط'] || '').trim()
      return link ? (
        <Text key={key} style={s.linkGharib} onPress={() => ctx.onGharib?.(link, 'place')}>
          {kids()}
        </Text>
      ) : (
        <Text key={key}>{kids()}</Text>
      )
    }
    case 'مصطلح_صيغ':
    case 'مصطلح_متون':
    case 'مصطلح':
      return (
        <Text key={key} style={s.term}>
          {kids()}
        </Text>
      )
    case 'قول':
      return (
        <Text key={key} style={s.quote}>
          {kids()}
        </Text>
      )
    case 'عنوان_رئيسي':
      return (
        <Text key={key}>
          <Text style={s.mainTitle}>{kids()}</Text>
          {'\n'}
        </Text>
      )
    case 'عنوان_فرعي':
      return (
        <Text key={key} style={s.subTitle}>
          {kids()}
        </Text>
      )
    case 'شعر': {
      const lines = (n.children || []).filter((c) => c.name === 'شطر_بيت')
      if (!lines.length) return <Text key={key}>{kids()}</Text>
      const out: React.ReactNode[] = []
      for (let i = 0; i < lines.length; i += 2) {
        out.push(renderNode(lines[i], ctx, `${key}.p${i}`))
        if (lines[i + 1]) {
          out.push(<Text key={`${key}.sep${i}`} style={s.poetrySep}>{'   '}</Text>)
          out.push(renderNode(lines[i + 1], ctx, `${key}.p${i + 1}`))
        }
        out.push('\n')
      }
      return (
        <Text key={key} style={s.poetry}>
          {out}
        </Text>
      )
    }
    case 'هامش': {
      if (!ctx.showComments) return null
      const id = Number(A['ID'] || 0)
      return (
        <Text key={key} style={s.fn} onPress={() => ctx.onFootnote?.(id)}>
          ({A['ID'] || ''})
        </Text>
      )
    }
    case 'Margin':
      return <Text key={key}>{kids()}</Text>
    case 'FootNote': {
      if (!ctx.showComments) return null
      return (
        <Text key={key} style={s.footnote}>
          ({A['ID'] || ''}) {kids()}
          {'\n'}
        </Text>
      )
    }
    case 'نص':
    case 'هامش_مخفي':
      return null
    default:
      return <Text key={key}>{kids()}</Text>
  }
}

export function MarkupText({
  raw,
  ctx,
  style,
}: {
  raw: string
  ctx: MarkupCtx
  style?: object | object[]
}) {
  if (!raw) return null
  const src = String(raw)
  if (src.indexOf('<') < 0) {
    const t = ctx.diac ? src : stripDiacritics(src)
    return <Text style={style}>{t}</Text>
  }
  const root = parseMarkup(src)
  return <Text style={style}>{renderChildren(root, ctx, 'r')}</Text>
}

const s = StyleSheet.create({
  num: { color: colors.accent, fontFamily: font.arabicBold },
  page: { color: colors.inkFaint, fontSize: 11 },
  matn: { color: colors.ink },
  quran: { color: colors.ayah },
  quranMark: { color: colors.ayah },
  ayahMark: { color: colors.ayah, fontSize: 11 },
  hiddenA11y: { fontSize: 0 },
  linkRawy: { color: colors.rawy, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  linkGharib: { color: colors.gharib, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  linkAyah: { color: colors.ayah, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  linkAlam: { color: colors.alam, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  term: { color: colors.accent2, fontFamily: font.arabicBold },
  quote: { color: colors.inkSoft, fontStyle: 'italic' },
  mainTitle: { fontFamily: font.arabicBold, fontSize: 18, color: colors.ink },
  subTitle: { fontFamily: font.arabicBold, fontSize: 15, color: colors.inkSoft },
  poetry: { color: colors.ink },
  poetrySep: { color: colors.inkFaint },
  fn: { color: colors.accent, fontSize: 11 },
  footnote: { color: colors.inkSoft, fontSize: 12.5 },
})
