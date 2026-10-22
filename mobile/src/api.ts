import * as SecureStore from 'expo-secure-store'
import { API_BASE } from './config'

const TOKEN_KEY = 'syntaf.token'

let token: string | null = null

export const getToken = (): string | null => token

export async function loadToken(): Promise<string | null> {
  try {
    token = await SecureStore.getItemAsync(TOKEN_KEY)
  } catch {
    token = null
  }
  return token
}

export async function setToken(t: string | null): Promise<void> {
  token = t
  try {
    if (t) await SecureStore.setItemAsync(TOKEN_KEY, t)
    else await SecureStore.deleteItemAsync(TOKEN_KEY)
  } catch {
    /* ignore */
  }
}

export async function getSetting(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync('syntaf.' + key)
  } catch {
    return null
  }
}

export async function setSetting(key: string, value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync('syntaf.' + key, value)
  } catch {
    /* ignore */
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  const res = await fetch(API_BASE + path, { ...init, headers })
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!res.ok) {
    const d = data as { message?: string; error?: string } | null
    throw new Error(d?.message || d?.error || `HTTP ${res.status}`)
  }
  return data as T
}

export const apiGet = <T,>(path: string): Promise<T> => request<T>(path)
export const apiPost = <T,>(path: string, body?: unknown): Promise<T> =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
export const apiPut = <T,>(path: string, body?: unknown): Promise<T> =>
  request<T>(path, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) })
export const apiDelete = <T,>(path: string): Promise<T> => request<T>(path, { method: 'DELETE' })

export const qs = (params: Record<string, string | number | undefined | null>): string => {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}
