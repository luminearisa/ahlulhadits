import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { apiGet, apiPost, loadToken, setToken } from './api'
import type { User } from './types'

interface AuthCtx {
  user: User | null
  ready: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    ;(async () => {
      const token = await loadToken()
      if (!token) {
        setReady(true)
        return
      }
      try {
        const d = await apiGet<{ user: User }>('/api/auth/me')
        setUser(d.user)
      } catch {
        await setToken(null)
      } finally {
        setReady(true)
      }
    })()
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const d = await apiPost<{ token: string; user: User }>('/api/auth/login', { email, password })
    await setToken(d.token)
    setUser(d.user)
  }, [])

  const logout = useCallback(async () => {
    try {
      await apiPost('/api/auth/logout')
    } catch {
      /* ignore */
    }
    await setToken(null)
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, ready, login, logout }), [user, ready, login, logout])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside provider')
  return v
}
