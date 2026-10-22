import { AuthProvider, useAuth } from './auth'
import { AppProvider } from './store'
import Window from './components/Window'
import Login from './components/Login'

/** Hard gate: nothing from the app is mounted until the user is signed in. */
function Gate() {
  const auth = useAuth()

  if (!auth.ready) {
    return (
      <>
        <div className="tahoe-bg" />
        <div className="boot">
          <span className="spinner big" />
        </div>
      </>
    )
  }

  if (!auth.user) return <Login />

  return (
    <AppProvider>
      <Window />
    </AppProvider>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  )
}
