import React, { useEffect } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useFonts } from 'expo-font'
import * as SplashScreen from 'expo-splash-screen'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { AuthProvider, useAuth } from './src/auth'
import { AppProvider } from './src/store'
import Shell from './src/components/Shell'
import LoginScreen from './src/components/LoginScreen'
import { colors } from './src/theme'

SplashScreen.preventAutoHideAsync().catch(() => {})

function Gate() {
  const auth = useAuth()

  if (!auth.ready) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.bootText}>أهل الحديث</Text>
      </View>
    )
  }

  if (!auth.user) return <LoginScreen />

  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}

export default function App() {
  const [loaded, error] = useFonts({
    Amiri: require('./assets/fonts/Amiri-Regular.ttf'),
    AmiriBold: require('./assets/fonts/Amiri-Bold.ttf'),
  })

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {})
  }, [loaded, error])

  if (!loaded && !error) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    )
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <Gate />
        <StatusBar style="dark" />
      </AuthProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, gap: 12 },
  bootText: { color: colors.accent, fontSize: 19, fontWeight: '700' },
})
