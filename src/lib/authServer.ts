import { NetworkError } from './sheets'

export type AuthAction = 'exchange' | 'refresh' | 'revoke'

const SCRIPT_HOST = 'https://script.google.com/'
const WORKER_TIMEOUT = 8_000
const SCRIPT_TIMEOUT = 20_000
const OFFLINE = 'Нет связи с сервером входа'

export class AuthServerError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function request(base: string, action: AuthAction, body: object): Promise<Response> {
  if (base.startsWith(SCRIPT_HOST)) {
    return fetch(base, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...body }),
      signal: AbortSignal.timeout(SCRIPT_TIMEOUT),
    })
  }
  return fetch(`${base}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(WORKER_TIMEOUT),
  })
}

export async function authPost<T>(base: string, action: AuthAction, body: object): Promise<T> {
  let status: number
  let data: T & { status?: number; error?: string; detail?: string }
  try {
    const res = await request(base, action, body)
    data = await res.json()
    status = data.status ?? res.status
  } catch {
    throw new NetworkError(OFFLINE)
  }
  if (status !== 200) throw new AuthServerError(status, data.detail || data.error || `Ошибка ${status}`)
  return data
}
