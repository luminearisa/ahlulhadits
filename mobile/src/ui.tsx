import React from 'react'
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { colors, radius } from './theme'

const ABS = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 }

export function Press({
  children,
  onPress,
  style,
  disabled,
  hitSlop,
}: {
  children?: React.ReactNode
  onPress?: () => void
  style?: StyleProp<ViewStyle>
  disabled?: boolean
  hitSlop?: number
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={hitSlop}
      style={({ pressed }) => [style, pressed && !disabled ? s.pressed : null, disabled ? s.disabled : null]}
    >
      {children}
    </Pressable>
  )
}

export function IconBtn({
  name,
  onPress,
  size = 22,
  color = colors.ink,
  active,
  disabled,
  label,
}: {
  name: keyof typeof Ionicons.glyphMap
  onPress?: () => void
  size?: number
  color?: string
  active?: boolean
  disabled?: boolean
  label?: string
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={({ pressed }) => [s.iconBtn, active ? s.iconBtnActive : null, pressed ? s.pressed : null]}
    >
      <Ionicons name={name} size={size} color={disabled ? colors.inkFaint : active ? colors.accent : color} />
      {label ? <Text style={[s.iconLabel, active ? { color: colors.accent } : null]}>{label}</Text> : null}
    </Pressable>
  )
}

export function Btn({
  title,
  onPress,
  busy,
  disabled,
  kind = 'solid',
  icon,
  style,
}: {
  title: string
  onPress?: () => void
  busy?: boolean
  disabled?: boolean
  kind?: 'solid' | 'ghost'
  icon?: keyof typeof Ionicons.glyphMap
  style?: StyleProp<ViewStyle>
}) {
  const off = disabled || busy
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        s.btn,
        kind === 'ghost' ? s.btnGhost : s.btnSolid,
        pressed && !off ? s.pressed : null,
        off ? s.disabled : null,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'ghost' ? colors.accent : '#fff'} size="small" />
      ) : (
        <>
          {icon ? (
            <Ionicons name={icon} size={16} color={kind === 'ghost' ? colors.accent : '#fff'} style={{ marginEnd: 6 }} />
          ) : null}
          <Text style={kind === 'ghost' ? s.btnGhostText : s.btnSolidText}>{title}</Text>
        </>
      )}
    </Pressable>
  )
}

export function Chip({ text, tone = 'accent' }: { text: string; tone?: 'accent' | 'soft' }) {
  return (
    <View style={[s.chip, tone === 'soft' && s.chipSoft]}>
      <Text style={[s.chipText, tone === 'soft' && { color: colors.inkSoft }]}>{text}</Text>
    </View>
  )
}

export function Spinner({ big }: { big?: boolean }) {
  return <ActivityIndicator size={big ? 'large' : 'small'} color={colors.accent} />
}

export function Sheet({
  children,
  onClose,
  style,
}: {
  children: React.ReactNode
  onClose?: () => void
  style?: StyleProp<ViewStyle>
}) {
  const anim = React.useRef(new Animated.Value(0)).current
  React.useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 180, useNativeDriver: true }).start()
  }, [anim])
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [40, 0] })
  return (
    <View style={s.overlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View style={[s.sheet, { opacity: anim, transform: [{ translateY }] }, style]}>{children}</Animated.View>
    </View>
  )
}

export function ModalCard({
  children,
  onClose,
  style,
}: {
  children: React.ReactNode
  onClose?: () => void
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={s.overlayCenter}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={[s.card, style]}>{children}</View>
    </View>
  )
}

export function ModalHead({ title, onClose }: { title: string; onClose?: () => void }) {
  return (
    <View style={s.modalHead}>
      <Text style={s.modalTitle} numberOfLines={1}>
        {title}
      </Text>
      <IconBtn name="close" onPress={onClose} size={22} color={colors.inkSoft} />
    </View>
  )
}

export function Empty({ text }: { text: string }) {
  return <Text style={s.empty}>{text}</Text>
}

export function Toast({ text }: { text: string }) {
  if (!text) return null
  return (
    <View pointerEvents="none" style={s.toastWrap}>
      <View style={s.toast}>
        <Text style={s.toastText}>{text}</Text>
      </View>
    </View>
  )
}

export const s = StyleSheet.create({
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.45 },
  iconBtn: { padding: 8, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  iconBtnActive: { backgroundColor: colors.accentSoft },
  iconLabel: { fontSize: 10, color: colors.inkSoft, marginTop: 1 },

  btn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  btnSolid: { backgroundColor: colors.accent },
  btnGhost: { backgroundColor: colors.accentSoft },
  btnSolidText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  btnGhostText: { color: colors.accent, fontWeight: '700', fontSize: 14 },

  chip: {
    backgroundColor: colors.accentSoft,
    borderRadius: 30,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipSoft: { backgroundColor: 'rgba(0,0,0,0.05)' },
  chipText: { color: colors.accent, fontSize: 11.5, fontWeight: '600' },

  overlay: { ...ABS, justifyContent: 'flex-end', backgroundColor: 'rgba(10,20,40,0.35)' },
  overlayCenter: {
    ...ABS,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'rgba(10,20,40,0.4)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '86%',
    paddingBottom: 8,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    width: '100%',
    maxWidth: 560,
    maxHeight: '86%',
    overflow: 'hidden',
  },
  modalHead: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, flex: 1, textAlign: 'right' },
  modalBody: { padding: 14 },
  empty: { textAlign: 'center', color: colors.inkSoft, padding: 24, fontSize: 14 },

  toastWrap: { position: 'absolute', bottom: 90, left: 0, right: 0, alignItems: 'center' },
  toast: {
    backgroundColor: 'rgba(20,28,44,0.92)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 30,
    maxWidth: '86%',
  },
  toastText: { color: '#fff', fontSize: 13.5 },
})
