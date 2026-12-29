/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AuthServerError, authPost, type AuthAction } from './authServer'
import { config, isConfigured } from './config'
import { NetworkError, setAuthHandlers } from './sheets'

// Чтение и запись таблиц + почта для подписи «Кто добавил»
const FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const SCOPES = `${FILE_SCOPE} ${APPDATA_SCOPE} openid email`
const STORAGE_KEY = 'budget.auth'
const RENEW_AHEAD = 4 * 60_000
const SERVER_DOWN_KEY = 'budget.serverDown'

interface Stored { token: string; exp: number; email?: string; scope?: string; sealed?: string }

type Busy = 'renew' | 'login' | null

interface AuthState {
  ready: boolean
  session: boolean
  token: string | null
  email: string | null
  error: string | null
  busy: Busy
  signIn: () => void
  signOut: () => void
}

const AuthContext = createContext<AuthState | null>(null)

function readRaw(): Stored | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}
function readStored(): Stored | null {
  const s = readRaw()
  return s?.scope === SCOPES ? s : null
}
const liveToken = (s: Stored | null) => (s && Date.now() < s.exp ? s.token : null)
const expiresAt = (seconds: number) => Date.now() + (Number(seconds) - 60) * 1000
function writeStored(s: Stored | null) {
  try {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* приватный режим */ }
}

// Токен держим и в модуле: запросы к таблице могут стартовать раньше эффектов провайдера
let currentToken: string | null = liveToken(readStored())
const tokenListeners = new Set<(t: string | null) => void>()
function publish(t: string | null) {
  currentToken = t
  tokenListeners.forEach((fn) => fn(t))
}

const canRenew = (s: Stored | null) => !!config.authUrl && !!s?.sealed
let busyNow: Busy = canRenew(readStored()) && !currentToken ? 'renew' : null
const busyListeners = new Set<(b: Busy) => void>()
function setBusy(b: Busy) {
  busyNow = b
  busyListeners.forEach((fn) => fn(b))
}

function markExpired() {
  const s = readStored()
  if (s && s.exp > 0) writeStored({ ...s, exp: 0 })
  publish(null)
}

function readServerDown() {
  try {
    return localStorage.getItem(SERVER_DOWN_KEY) === '1'
  } catch {
    return false
  }
}

let serverDown = readServerDown()

function setServerDown(down: boolean) {
  serverDown = down
  try {
    if (down) localStorage.setItem(SERVER_DOWN_KEY, '1')
    else localStorage.removeItem(SERVER_DOWN_KEY)
  } catch { /* приватный режим */ }
}

async function serverPost<T>(action: AuthAction, body: object): Promise<T> {
  try {
    const data = await authPost<T>(config.authUrl, action, body)
    setServerDown(false)
    return data
  } catch (e) {
    setServerDown(e instanceof NetworkError)
    throw e
  }
}

let renewing: Promise<string | null> | null = null

function renew(): Promise<string | null> {
  const s = readStored()
  if (!config.authUrl || !s?.sealed) {
    markExpired()
    return Promise.resolve(null)
  }
  renewing ??= (async () => {
    if (busyNow !== 'login') setBusy('renew')
    try {
      const r = await serverPost<{ accessToken: string; expiresIn: number }>('refresh', { sealed: s.sealed })
      writeStored({ ...(readStored() ?? s), token: r.accessToken, exp: expiresAt(r.expiresIn) })
      publish(r.accessToken)
      return r.accessToken
    } catch (e) {
      if (e instanceof AuthServerError && e.status === 401) {
        const latest = readStored()
        if (latest) writeStored({ ...latest, sealed: undefined, exp: 0 })
        publish(null)
      }
      return null
    } finally {
      renewing = null
      if (busyNow === 'renew') setBusy(null)
    }
  })()
  return renewing
}

function restore() {
  const s = readStored()
  if (!config.authUrl || liveToken(s)) return
  if (s?.sealed) void renew()
  else void serverPost('refresh', {}).catch(() => {})
}

async function validToken(): Promise<string | null> {
  const s = readStored()
  if (currentToken && s && Date.now() < s.exp) return currentToken
  return renew()
}

setAuthHandlers(validToken, renew)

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

const SERVER_ERROR = 'Сервер входа не отвечает. Нажмите «Войти» ещё раз: вход пройдёт без него и продержится час'
const SCOPE_ERROR = 'Нужно разрешить доступ к файлам, которые вы выберете в приложении: без него оно не работает'

export function AuthProvider({ children }: { children: ReactNode }) {
  const stored = readStored()
  const [session, setSession] = useState(!!stored)
  const [token, setToken] = useState<string | null>(liveToken(stored))
  const [email, setEmail] = useState<string | null>(stored?.email ?? null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusyState] = useState<Busy>(busyNow)
  const clientRef = useRef<{ start: () => void } | null>(null)

  useEffect(() => {
    tokenListeners.add(setToken)
    busyListeners.add(setBusyState)
    return () => {
      tokenListeners.delete(setToken)
      busyListeners.delete(setBusyState)
    }
  }, [])

  useEffect(() => {
    if (!isConfigured()) {
      setError('Заполните VITE_GOOGLE_CLIENT_ID, VITE_GOOGLE_API_KEY и VITE_GOOGLE_APP_ID в .env.local (см. README)')
      setReady(true)
      return
    }
    const finish = (s: Stored) => {
      writeStored(s)
      setEmail(s.email ?? null)
      setError(null)
      publish(s.token)
      setSession(true)
    }
    const viaServer = () => {
      const client = google.accounts.oauth2.initCodeClient({
        client_id: config.clientId,
        scope: SCOPES,
        ux_mode: 'popup',
        login_hint: readRaw()?.email,
        callback: async (resp) => {
          if (resp.error) {
            setError(`Вход не выполнен: ${resp.error}`)
            return
          }
          if (!resp.scope?.split(' ').includes(FILE_SCOPE)) {
            setError(SCOPE_ERROR)
            return
          }
          setBusy('login')
          try {
            const r = await serverPost<{ accessToken: string; expiresIn: number; email: string | null; sealed: string | null }>(
              'exchange', { code: resp.code },
            )
            const prev = readStored()
            if (!r.sealed) console.warn('Google не выдал refresh-токен: вход продлеваться не будет')
            finish({
              token: r.accessToken, exp: expiresAt(r.expiresIn), scope: SCOPES,
              email: r.email ?? prev?.email, sealed: r.sealed ?? prev?.sealed,
            })
          } catch (e) {
            setError(e instanceof NetworkError ? SERVER_ERROR : `Вход не выполнен: ${(e as Error).message}`)
          } finally {
            setBusy(null)
          }
        },
        error_callback: (err) => {
          if (err.type !== 'popup_closed') setError(`Не удалось открыть окно входа (${err.type})`)
        },
      })
      return { start: () => client.requestCode() }
    }
    const direct = () => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: config.clientId,
        scope: SCOPES,
        callback: async (resp) => {
          if (resp.error) {
            setError(`Вход не выполнен: ${resp.error}`)
            return
          }
          if (!google.accounts.oauth2.hasGrantedAllScopes(resp, FILE_SCOPE)) {
            setError(SCOPE_ERROR)
            return
          }
          let mail: string | undefined
          try {
            const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${resp.access_token}` },
            })
            mail = ((await r.json()) as { email?: string }).email
          } catch { /* не критично */ }
          const prev = readStored()
          finish({
            token: resp.access_token, exp: expiresAt(Number(resp.expires_in)), email: mail ?? prev?.email, scope: SCOPES,
            sealed: !mail || mail === prev?.email ? prev?.sealed : undefined,
          })
        },
        error_callback: (err) => {
          if (err.type !== 'popup_closed') setError(`Не удалось открыть окно входа (${err.type})`)
        },
      })
      return { start: () => client.requestAccessToken({ prompt: '' }) }
    }
    const start = () => loadGis()
      .then(() => {
        if (clientRef.current) return
        const plain = direct()
        const server = config.authUrl ? viaServer() : plain
        clientRef.current = { start: () => (serverDown ? plain : server).start() }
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
    if (!session) return
    const s = readStored()
    if (!token) {
      if (s?.sealed) void renew()
      return
    }
    if (!s) return
    const left = s.exp - Date.now()
    const timers = [window.setTimeout(() => { if (currentToken === token) markExpired() }, Math.max(0, left))]
    if (s.sealed && config.authUrl) timers.push(window.setTimeout(() => void renew(), Math.max(0, left - RENEW_AHEAD)))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [token, session])

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') restore() }
    if (!readStored()?.sealed) restore()
    window.addEventListener('online', restore)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', restore)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const signIn = useCallback(() => {
    if (!clientRef.current) {
      setError('Нет связи с Google, попробуйте, когда появится сеть')
      return
    }
    setError(null)
    clientRef.current.start()
  }, [])

  const signOut = useCallback(() => {
    const s = readStored()
    if (s?.sealed && config.authUrl) void serverPost('revoke', { sealed: s.sealed }).catch(() => {})
    else if (currentToken && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(currentToken, () => {})
    writeStored(null)
    publish(null)
    setSession(false)
    setEmail(null)
  }, [setSession])

  const value = useMemo(() => ({ ready, session, token, email, error, busy, signIn, signOut }), [ready, session, token, email, error, busy, signIn, signOut])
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
