/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { config, isConfigured } from './config'
import { setAuthHandlers } from './sheets'

// Чтение и запись таблиц + почта для подписи «Кто добавил»
const FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const SCOPES = `${FILE_SCOPE} openid email`
const STORAGE_KEY = 'budget.auth'

interface Stored { token: string; exp: number; email?: string; scope?: string }

interface AuthState {
  ready: boolean
  session: boolean
  token: string | null
  email: string | null
  error: string | null
  signIn: () => void
  signOut: () => void
}

const AuthContext = createContext<AuthState | null>(null)

function readStored(): Stored | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Stored
    return s.scope === SCOPES ? s : null
  } catch {
    return null
  }
}
const liveToken = (s: Stored | null) => (s && Date.now() < s.exp ? s.token : null)
function writeStored(s: Stored | null) {
  try {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* приватный режим */ }
}

// Токен держим и в модуле: запросы к таблице могут стартовать раньше эффектов провайдера
let currentToken: string | null = liveToken(readStored())
let onExpire: () => void = () => {}
setAuthHandlers(() => currentToken, () => onExpire())

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Не удалось загрузить вход Google'))
    document.head.appendChild(s)
  })
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const stored = readStored()
  const [session, setSession] = useState(!!stored)
  const [token, setToken] = useState<string | null>(liveToken(stored))
  const [email, setEmail] = useState<string | null>(stored?.email ?? null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const clientRef = useRef<google.accounts.oauth2.TokenClient | null>(null)

  const expire = useCallback(() => {
    const s = readStored()
    if (s) writeStored({ ...s, exp: 0 })
    currentToken = null
    setToken(null)
  }, [])

  useEffect(() => {
    onExpire = expire
  }, [expire])

  useEffect(() => {
    if (!isConfigured()) {
      setError('Заполните VITE_GOOGLE_CLIENT_ID, VITE_GOOGLE_API_KEY и VITE_GOOGLE_APP_ID в .env.local (см. README)')
      setReady(true)
      return
    }
    const start = () => loadGis()
      .then(() => {
        if (clientRef.current) return
        clientRef.current = google.accounts.oauth2.initTokenClient({
          client_id: config.clientId,
          scope: SCOPES,
          callback: async (resp) => {
            if (resp.error) {
              setError(`Вход не выполнен: ${resp.error}`)
              return
            }
            if (!google.accounts.oauth2.hasGrantedAllScopes(resp, FILE_SCOPE)) {
              setError('Нужно разрешить доступ к файлам, которые вы выберете в приложении: без него оно не работает')
              return
            }
            let mail: string | undefined
            try {
              const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${resp.access_token}` },
              })
              mail = ((await r.json()) as { email?: string }).email
            } catch { /* не критично */ }
            const exp = Date.now() + (Number(resp.expires_in) - 60) * 1000
            writeStored({ token: resp.access_token, exp, email: mail, scope: SCOPES })
            setEmail(mail ?? null)
            setError(null)
            currentToken = resp.access_token
            setToken(resp.access_token)
            setSession(true)
          },
          error_callback: (err) => {
            if (err.type !== 'popup_closed') setError(`Не удалось открыть окно входа (${err.type})`)
          },
        })
        setReady(true)
      })
      .catch((e: Error) => {
        setError(e.message)
        setReady(true)
      })
    const retry = () => { if (!clientRef.current) void start() }
    void start()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [])

  // Токен живёт ~1 час: по истечении сбрасываем его, данные остаются на экране
  useEffect(() => {
    if (!token) return
    const s = readStored()
    if (!s) return
    const t = window.setTimeout(expire, Math.max(0, s.exp - Date.now()))
    return () => window.clearTimeout(t)
  }, [token, expire])

  const signIn = useCallback(() => {
    if (!clientRef.current) {
      setError('Нет связи с Google, попробуйте, когда появится сеть')
      return
    }
    setError(null)
    clientRef.current.requestAccessToken({ prompt: '' })
  }, [])

  const signOut = useCallback(() => {
    if (currentToken && window.google?.accounts?.oauth2) {
      google.accounts.oauth2.revoke(currentToken, () => {})
    }
    writeStored(null)
    currentToken = null
    setToken(null)
    setSession(false)
    setEmail(null)
  }, [setSession])

  const value = useMemo(() => ({ ready, session, token, email, error, signIn, signOut }), [ready, session, token, email, error, signIn, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth вне AuthProvider')
  return ctx
}

export function authorName(email: string | null) {
  return config.author || (email ? email.split('@')[0] : 'app')
}
