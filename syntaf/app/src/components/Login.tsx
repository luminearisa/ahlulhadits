import { useState } from 'react'
import { useAuth } from '../auth'

/** Full-page login. The app is completely gated: it can only be opened
 *  after a successful sign-in. There is no self-service registration —
 *  accounts are created by an administrator (`php artisan user:create`). */
export default function Login() {
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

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
    <>
      <div className="tahoe-bg" />
      <div className="login-page">
        <div className="login-card">
          <div className="login-brand">
            <div className="login-logo">أهل الحديث</div>
            <div className="login-sub">جامع السنة النبوية</div>
          </div>
          <div className="form login-form">
            <input
              autoFocus
              placeholder="البريد الإلكتروني"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void submit()}
            />
            <input
              type="password"
              placeholder="كلمة المرور"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void submit()}
            />
            {error && <div className="msg">{error}</div>}
            <button className="btn" disabled={busy || !email || !password} onClick={() => void submit()}>
              {busy ? 'جارٍ الدخول…' : 'دخول'}
            </button>
          </div>
        </div>
        <div className="login-foot">الوصول مقصور على المستخدمين المصرَّح لهم.</div>
      </div>
    </>
  )
}
