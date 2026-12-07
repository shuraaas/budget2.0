import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'
import { seal, unseal } from './seal'

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)))
const OTHER_KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => 200 - i)))
const ORIGIN = 'http://localhost:5173'

const env: Env = {
  GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'secret',
  SEAL_KEY: KEY,
  ALLOWED_ORIGINS: `${ORIGIN}, https://budget.example.com`,
}

const idToken = (email: string) => `x.${btoa(JSON.stringify({ email })).replace(/=+$/, '')}.y`

function call(path: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') {
  return worker.fetch(new Request(`https://auth.example.com${path}`, {
    method,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...headers },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  }), env)
}

let google: ReturnType<typeof vi.fn>
const sentParams = (n = 0) => new URLSearchParams(String((google.mock.calls[n][1] as RequestInit).body))

beforeEach(() => {
  google = vi.fn()
  vi.stubGlobal('fetch', google)
})
afterEach(() => vi.unstubAllGlobals())

const reply = (status: number, body: unknown) => google.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))

describe('seal', () => {
  it('round-trips a token', async () => {
    const s = await seal('1//refresh', KEY)
    expect(s.startsWith('v1.')).toBe(true)
    expect(s).not.toContain('refresh')
    expect(await unseal(s, KEY)).toBe('1//refresh')
  })

  it('fails with another key', async () => {
    await expect(unseal(await seal('t', KEY), OTHER_KEY)).rejects.toThrow()
  })
})

describe('guards', () => {
  it('rejects an unknown origin', async () => {
    const res = await call('/refresh', {}, { Origin: 'https://evil.example.com' })
    expect(res.status).toBe(403)
  })

  it('answers preflight with CORS headers', async () => {
    const res = await call('/refresh', null, {}, 'OPTIONS')
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-Requested-With')
  })

  it('requires X-Requested-With', async () => {
    const res = await call('/refresh', { sealed: 'x' }, { 'X-Requested-With': '' })
    expect(res.status).toBe(400)
  })
})

describe('exchange', () => {
  it('exchanges the code and seals the refresh token', async () => {
    reply(200, { access_token: 'at', expires_in: 3599, refresh_token: 'rt', scope: 's', id_token: idToken('me@example.com') })
    const res = await call('/exchange', { code: 'c0de' })
    const body = await res.json() as { accessToken: string; expiresIn: number; email: string; sealed: string }
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    expect(body).toMatchObject({ accessToken: 'at', expiresIn: 3599, email: 'me@example.com' })
    expect(await unseal(body.sealed, KEY)).toBe('rt')
    const p = sentParams()
    expect(google.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/token')
    expect(Object.fromEntries(p)).toMatchObject({
      code: 'c0de', grant_type: 'authorization_code', redirect_uri: 'postmessage',
      client_id: env.GOOGLE_CLIENT_ID, client_secret: 'secret',
    })
  })

  it('may use the page origin as redirect uri', async () => {
    reply(200, { access_token: 'at', expires_in: 3599 })
    await call('/exchange', { code: 'c', redirectUri: ORIGIN })
    expect(sentParams().get('redirect_uri')).toBe(ORIGIN)
  })

  it('returns sealed null when Google gives no refresh token', async () => {
    reply(200, { access_token: 'at', expires_in: 3599 })
    const body = await (await call('/exchange', { code: 'c' })).json() as { sealed: unknown }
    expect(body.sealed).toBeNull()
  })

  it('passes a Google error on', async () => {
    reply(400, { error: 'invalid_grant', error_description: 'Bad Request' })
    const res = await call('/exchange', { code: 'c' })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'invalid_grant' })
  })
})

describe('refresh', () => {
  it('returns a new access token', async () => {
    reply(200, { access_token: 'at2', expires_in: 3599, scope: 's' })
    const res = await call('/refresh', { sealed: await seal('rt', KEY) })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ accessToken: 'at2', expiresIn: 3599 })
    expect(Object.fromEntries(sentParams())).toMatchObject({ refresh_token: 'rt', grant_type: 'refresh_token' })
  })

  it('answers 401 when the grant is gone', async () => {
    reply(400, { error: 'invalid_grant' })
    const res = await call('/refresh', { sealed: await seal('rt', KEY) })
    expect(res.status).toBe(401)
  })

  it('answers 401 for a broken sealed token without calling Google', async () => {
    const res = await call('/refresh', { sealed: 'v1.bad.data' })
    expect(res.status).toBe(401)
    expect(google).not.toHaveBeenCalled()
  })

  it('answers 502 when Google is unreachable', async () => {
    google.mockRejectedValueOnce(new TypeError('fetch failed'))
    const res = await call('/refresh', { sealed: await seal('rt', KEY) })
    expect(res.status).toBe(502)
  })
})

describe('revoke', () => {
  it('revokes the refresh token at Google', async () => {
    reply(200, {})
    const res = await call('/revoke', { sealed: await seal('rt', KEY) })
    expect(res.status).toBe(200)
    expect(google.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/revoke')
    expect(sentParams().get('token')).toBe('rt')
  })
})
