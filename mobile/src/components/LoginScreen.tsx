import React, { useState } from 'react'
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../auth'
import { APP_NAME, APP_SUBTITLE } from '../config'
import { colors, radius } from '../theme'
import { Btn } from '../ui'

export default function LoginScreen() {
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPw, setShowPw] = useState(false)

  const submit = async () => {
    if (busy || !email || !password) return
    setError('')
    setBusy(true)
    try {
      await auth.login(email, password)
    } catch (e) {
      setError((e as Error).message || 'تعذّر تسجيل الدخول')
    } finally {
      setBusy(false)
    }
  }

  return (
    <LinearGradient colors={[colors.bg2, colors.bg, '#ffffff']} style={styles.fill}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.center}
      >
        <View style={styles.card}>
          <View style={styles.logoWrap}>
            <Ionicons name="book" size={30} color={colors.accent} />
          </View>
          <Text style={styles.brand}>{APP_NAME}</Text>
          <Text style={styles.sub}>{APP_SUBTITLE}</Text>

          <View style={styles.form}>
            <View style={styles.field}>
              <Ionicons name="mail-outline" size={18} color={colors.inkFaint} style={styles.fieldIcon} />
              <TextInput
                style={styles.input}
                placeholder="البريد الإلكتروني"
                placeholderTextColor={colors.inkFaint}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="username"
                value={email}
                onChangeText={setEmail}
                textAlign="right"
              />
            </View>

            <View style={styles.field}>
              <Ionicons
                name={showPw ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={colors.inkFaint}
                style={styles.fieldIcon}
                onPress={() => setShowPw((v) => !v)}
              />
              <TextInput
                style={styles.input}
                placeholder="كلمة المرور"
                placeholderTextColor={colors.inkFaint}
                secureTextEntry={!showPw}
                autoComplete="current-password"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={() => void submit()}
                textAlign="right"
              />
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Btn
              title={busy ? 'جارٍ الدخول…' : 'دخول'}
              onPress={() => void submit()}
              busy={busy}
              disabled={!email || !password}
              style={{ marginTop: 6 }}
            />
          </View>
        </View>

        <Text style={styles.foot}>الوصول مقصور على المستخدمين المصرَّح لهم.</Text>
      </KeyboardAvoidingView>
    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 22 },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: 'rgba(255,255,255,0.86)',
    borderRadius: radius.xl,
    padding: 26,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    shadowColor: colors.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 6,
  },
  logoWrap: {
    width: 62,
    height: 62,
    borderRadius: 20,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  brand: { fontSize: 30, fontWeight: '900', color: colors.ink, letterSpacing: 0.5 },
  sub: { fontSize: 14, color: colors.inkSoft, marginTop: 4, marginBottom: 22 },
  form: { width: '100%', gap: 12 },
  field: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
  },
  fieldIcon: { padding: 2 },
  input: { flex: 1, paddingVertical: 13, fontSize: 15, color: colors.ink },
  error: { color: colors.danger, fontSize: 13, textAlign: 'right' },
  foot: { marginTop: 18, color: colors.inkSoft, fontSize: 12 },
})
