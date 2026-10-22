import React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useApp } from '../store'
import { MarkupText } from '../render'
import { colors, font, radius } from '../theme'
import { Empty, IconBtn, Spinner } from '../ui'
import type { TreeRow } from '../types'

export default function Reader() {
  const app = useApp()
  const cur = app.current
  const next = cur?.next as { id: number } | null | undefined
  const prev = cur?.prev as { id: number } | null | undefined
  const scrollRef = React.useRef<ScrollViewInstance | null>(null)

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }, [app.current?.id, app.current?.isChapter])

  const bodyStyle = { fontSize: 17.5 * app.zoom, lineHeight: 30 * app.zoom, fontFamily: font.arabic }

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <IconBtn name="chevron-forward" onPress={() => prev && app.go(prev.id, app.mode)} disabled={!prev} />
        <View style={styles.headMid}>
          <Text style={styles.title} numberOfLines={2}>
            {app.head}
          </Text>
          <Text style={styles.pill}>{app.pageIndicator}</Text>
        </View>
        <IconBtn name="chevron-back" onPress={() => next && app.go(next.id, app.mode)} disabled={!next} />
      </View>

      {app.loading ? <View style={styles.loadbar} /> : null}

      <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll} style={styles.scrollWrap}>
        {app.loading && !cur ? (
          <View style={styles.center}>
            <Spinner big />
          </View>
        ) : !cur ? (
          <View style={styles.center}>
            <Ionicons name="library-outline" size={44} color={colors.accent} />
            <Text style={styles.brand}>جامع السنة النبوية</Text>
            <Text style={styles.hint}>اختر كتابًا من الشجرة ثم اختر بابًا أو حديثًا للقراءة.</Text>
            <Text style={styles.stats}>٣٣٩٬٦٠٧ حديث · ٦٠٠٬٥٧٥ نص خدمة · ٢٧٦٬٣٥٥ ورقة</Text>
          </View>
        ) : (
          <View style={styles.paper}>
            {app.contentRaw ? (
              <MarkupText raw={app.contentRaw} ctx={app.mctx} style={bodyStyle} />
            ) : app.chapterCount > 0 ? (
              <Text style={styles.chapterLead}>{app.head}</Text>
            ) : (
              <Text style={styles.placeholder}>لا يوجد نص لهذا الموضع.</Text>
            )}

            {app.chapterCount > 0 ? (
              <View style={styles.chapterItems}>
                <Text style={styles.chapterCount}>باب · {app.chapterCount}</Text>
                {app.chapterItems.map((it) => (
                  <ChapterItem key={it.id} item={it} bodyStyle={bodyStyle} />
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  )
}

function ChapterItem({ item, bodyStyle }: { item: TreeRow; bodyStyle: object }) {
  const app = useApp()
  const marked = app.isBookmarked(app.mode, item.id)
  return (
    <View style={styles.item}>
      <View style={styles.itemHead}>
        <Text style={styles.itemNum}>
          {item.number ? `حديث ${item.number}` : ' '}
          {item.part || item.page ? `  ·  ج${item.part || '—'} / ص${item.page || '—'}` : ''}
        </Text>
        {marked ? <Ionicons name="star" size={13} color={colors.gold} /> : null}
      </View>
      <Text style={[bodyStyle, { flex: 1 }]} suppressHighlighting>
        <MarkupText raw={item.content || ''} ctx={app.mctx} style={bodyStyle} />
      </Text>
      <Text style={styles.openLink} onPress={() => app.go(item.id, app.mode)}>
        فتح الحديث ›
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  head: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  headMid: { flex: 1, alignItems: 'center' },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  pill: { fontSize: 11, color: colors.inkSoft, marginTop: 2 },
  loadbar: { height: 3, backgroundColor: colors.accent, opacity: 0.8 },
  scrollWrap: { flex: 1 },
  scroll: { padding: 14, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 10 },
  brand: { fontFamily: font.arabicBold, fontSize: 30, color: colors.accent, marginTop: 6 },
  hint: { color: colors.inkSoft, textAlign: 'center', fontSize: 14 },
  stats: { color: colors.inkFaint, fontSize: 12, marginTop: 6 },
  paper: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    shadowColor: colors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  chapterLead: { fontFamily: font.arabicBold, fontSize: 18, color: colors.ink, textAlign: 'right' },
  placeholder: { color: colors.inkSoft, textAlign: 'center', padding: 20 },
  chapterItems: { marginTop: 10, gap: 10 },
  chapterCount: { color: colors.inkFaint, fontSize: 12, textAlign: 'right' },
  item: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: 12,
    backgroundColor: colors.surfaceAlt,
  },
  itemHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  itemNum: { color: colors.accent, fontSize: 11.5, fontWeight: '700' },
  openLink: { color: colors.accent, fontSize: 12.5, marginTop: 6, textAlign: 'left' },
})
