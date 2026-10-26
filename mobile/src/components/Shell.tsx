import React, { useRef, useState } from 'react'
import { Animated, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useApp } from '../store'
import { useAuth } from '../auth'
import { APP_NAME, APP_SUBTITLE } from '../config'
import { apiDelete, apiGet, apiPost } from '../api'
import type { Bookmark } from '../types'
import { colors } from '../theme'
import { Btn, IconBtn, ModalCard, ModalHead, Press, Sheet, Spinner, Toast } from '../ui'
import Drawer from './Drawer'
import Reader from './Reader'
import ServiceDock from './ServiceDock'
import Modals from './Modals'
import { ShamelaReader } from './Shamela'

type App = ReturnType<typeof useApp>

export default function Shell() {
  const app = useApp()
  const auth = useAuth()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const drawerW = Math.min(360, width * 0.88)

  const anim = useRef(new Animated.Value(0)).current
  const openDrawer = () => {
    setDrawerOpen(true)
    Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: true }).start()
  }
  const closeDrawer = () => {
    Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setDrawerOpen(false))
  }
  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [drawerW, 0] })
  const openSearch = () =>
    app.setModal({ type: app.source === 'shamela' ? 'shamela-search' : 'search' })

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <IconBtn name="menu" onPress={openDrawer} />
        <Press style={styles.brand} onPress={openSearch}>
          <Text style={styles.brandTitle} numberOfLines={1}>
            {APP_NAME}
          </Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            {app.head || APP_SUBTITLE}
          </Text>
        </Press>
        <IconBtn name="search" onPress={openSearch} />
        <StarButton />
      </View>

      <View style={styles.body}>
        {app.source === 'shamela' ? <ShamelaReader /> : <Reader />}
        <ServiceDock />
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 6 }]}>
        <IconBtn name="arrow-forward" label="رجوع" onPress={app.back} disabled={!app.canGoBack} />
        <IconBtn
          name="star-outline"
          label="مفضلة"
          disabled={app.source === 'shamela'}
          onPress={() => void toggleBookmark(app)}
        />
        <IconBtn
          name="create-outline"
          label="ملاحظة"
          disabled={app.source === 'shamela'}
          onPress={() => app.setModal({ type: 'library', tab: 'notes' })}
        />
        <IconBtn name="albums-outline" label="مكتبتي" onPress={() => app.setModal({ type: 'library' })} />
        <IconBtn name="ellipsis-horizontal" label="المزيد" onPress={() => setMoreOpen(true)} />
      </View>

      {app.loading ? (
        <View style={styles.loadChip}>
          <Spinner />
          <Text style={styles.loadText}>جارٍ التحميل…</Text>
        </View>
      ) : null}

      <Toast text={app.toast} />

      {drawerOpen ? (
        <View style={StyleSheet.absoluteFill}>
          <Press style={StyleSheet.absoluteFill} onPress={closeDrawer} />
          <Animated.View style={[styles.drawer, { width: drawerW, transform: [{ translateX }], paddingTop: insets.top }]}>
            <Drawer />
            <Press style={styles.drawerFoot} onPress={closeDrawer}>
              <Ionicons name="close" size={16} color={colors.accent} />
              <Text style={styles.drawerClose}>إغلاق الشجرة</Text>
            </Press>
          </Animated.View>
        </View>
      ) : null}

      {moreOpen ? (
        <MoreSheet
          app={app}
          onClose={() => setMoreOpen(false)}
          onAbout={() => {
            setMoreOpen(false)
            setAboutOpen(true)
          }}
          onLogout={() => void auth.logout()}
          user={auth.user?.display_name || auth.user?.name || ''}
        />
      ) : null}

      {aboutOpen ? <AboutCard onClose={() => setAboutOpen(false)} onMore={() => void app.openStats()} /> : null}

      <Modals />
    </View>
  )
}

function StarButton() {
  const app = useApp()
  const saved = !!app.current && app.isBookmarked(app.mode, app.current.id)
  return (
    <IconBtn name={saved ? 'star' : 'star-outline'} color={saved ? colors.gold : colors.ink} onPress={() => void toggleBookmark(app)} />
  )
}

async function toggleBookmark(app: App) {
  if (!app.current) {
    app.setToast('اختر حديثًا أولًا')
    return
  }
  const saved = app.isBookmarked(app.mode, app.current.id)
  try {
    if (saved) {
      const d = await apiGet<{ bookmarks: Bookmark[] }>('/api/me/bookmarks')
      const found = d.bookmarks.find((b) => b.item_id === app.current!.id && b.kind === app.mode)
      if (found) await apiDelete(`/api/me/bookmarks/${found.id}`)
      app.setToast('أُزيل من المفضلة')
    } else {
      await apiPost('/api/me/bookmarks', {
        kind: app.mode,
        item_id: app.current.id,
        book_id: (app.current as { book?: number }).book ?? null,
        title: app.head,
      })
      app.setToast('أُضيف إلى المفضلة')
    }
    await app.loadBookmarks()
  } catch {
    app.setToast('تعذّر حفظ المفضلة')
  }
}

function MoreSheet({
  app,
  onClose,
  onAbout,
  onLogout,
  user,
}: {
  app: App
  onClose: () => void
  onAbout: () => void
  onLogout: () => void
  user: string
}) {
  const items: [string, keyof typeof Ionicons.glyphMap, () => void][] = [
    ['بحث في النصوص', 'search-outline', () => app.setModal({ type: 'search' })],
    [
      'بحث في المكتبة الشاملة',
      'book-outline',
      () => {
        app.setSource('shamela')
        app.setModal({ type: 'shamela-search' })
      },
    ],
    ['بحث في الرواة', 'people-outline', () => app.setModal({ type: 'rawysearch' })],
    ['مقارنة الكتب', 'git-compare-outline', () => app.setModal({ type: 'compare' })],
    ['عرض الصفحة المطبوعة', 'document-outline', () => void app.openPageView()],
    ['معلومات الطبعة', 'information-circle-outline', () => void app.openEdition()],
    ['تعريفات الكتب', 'library-outline', () => void app.openDefinitions()],
    ['إحصائيات البرنامج', 'stats-chart-outline', () => void app.openStats()],
    ['إعدادات البرنامج', 'settings-outline', () => app.setModal({ type: 'settings' })],
    ['حول البرنامج', 'help-circle-outline', onAbout],
  ]
  return (
    <Sheet onClose={onClose}>
      <View style={styles.sheetHead}>
        <Text style={styles.sheetUser}>{user}</Text>
        <IconBtn name="close" color={colors.inkSoft} onPress={onClose} />
      </View>
      <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        {items.map(([label, icon, run]) => (
          <Press
            key={label}
            style={styles.menuRow}
            onPress={() => {
              onClose()
              run()
            }}
          >
            <Ionicons name={icon} size={18} color={colors.accent} />
            <Text style={styles.menuText}>{label}</Text>
          </Press>
        ))}
        <Press
          style={[styles.menuRow, { marginTop: 6, borderBottomWidth: 0 }]}
          onPress={() => {
            onClose()
            onLogout()
          }}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.danger} />
          <Text style={[styles.menuText, { color: colors.danger }]}>خروج</Text>
        </Press>
      </View>
    </Sheet>
  )
}

function AboutCard({ onClose, onMore }: { onClose: () => void; onMore: () => void }) {
  return (
    <ModalCard onClose={onClose}>
      <ModalHead title="حول البرنامج" onClose={onClose} />
      <View style={{ padding: 16, gap: 10 }}>
        <Text style={styles.aboutTitle}>{APP_NAME}</Text>
        <Text style={styles.aboutText}>نسخة أندرويد من «{APP_SUBTITLE}».</Text>
        <Text style={styles.aboutText}>
          كل خدمات البرنامج متاحة: التصفح الشجري، البحث في النصوص، بحث الرواة، التخريج والأحكام والأسانيد والمتون
          والشواهد والموضوعات، تراجم الرواة، شرح الغريب، الآيات وتفسيرها، مقارنة الكتب، معلومات الطبعة، تعريفات الكتب،
          والمفضلة والملاحظات وسجل القراءة.
        </Text>
        <Text style={styles.aboutText}>الواجهة الخلفية: hadits.alwafi.ac.id</Text>
        <Btn title="إحصائيات البرنامج" kind="ghost" icon="stats-chart-outline" onPress={onMore} />
      </View>
    </ModalCard>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingBottom: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  brand: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  brandTitle: { fontSize: 15, fontWeight: '900', color: colors.ink },
  brandSub: { fontSize: 11, color: colors.inkSoft, marginTop: 1 },
  body: { flex: 1 },
  bottom: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 6,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  loadChip: {
    position: 'absolute',
    top: 78,
    alignSelf: 'center',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 30,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  loadText: { fontSize: 12.5, color: colors.inkSoft },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.surfaceAlt,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  drawerFoot: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  drawerClose: { color: colors.accent, fontWeight: '700', fontSize: 13 },
  sheetHead: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  sheetUser: { fontSize: 14, fontWeight: '800', color: colors.ink },
  menuRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  menuText: { fontSize: 14.5, color: colors.ink },
  aboutTitle: { fontSize: 20, fontWeight: '900', color: colors.ink, textAlign: 'right' },
  aboutText: { fontSize: 13.5, lineHeight: 23, color: colors.inkSoft, textAlign: 'right' },
})
