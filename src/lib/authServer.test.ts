import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthServerError, authPost } from './authServer'
import { NetworkError } from './sheets'

const WORKER = 'https://auth.example.com'
const SCRIPT = 'https://script.google.com/macros/s/abc/exec'
let http: ReturnType<typeof vi.fn>

beforeEach(() => {
  http = vi.fn()
  vi.stubGlobal('fetch', http)
})
afterEach(() => vi.unstubAllGlobals())

const reply = (status: number, body: unknown) =>
  http.mockResolvedValueOnce(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }))

describe('worker', () => {
  it('posts JSON to the action path', async () => {
    reply(200, { accessToken: 'a' })
    await expect(authPost(WORKER, 'refresh', { sealed: 'x' })).resolves.toMatchObject({ accessToken: 'a' })
    const [url, init] = http.mock.calls[0]
    expect(url).toBe(`${WORKER}/refresh`)
    expect(init).toMatchObject({ method: 'POST', body: '{"sealed":"x"}', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' } })
  })
  it('throws the HTTP status', async () => {
    reply(401, { error: 'invalid_grant' })
    await expect(authPost(WORKER, 'refresh', {})).rejects.toMatchObject({ status: 401, message: 'invalid_grant' })
  })
})

describe('Apps Script', () => {
  it('sends a simple request without a CORS preflight', async () => {
    reply(200, { status: 200, accessToken: 'a' })
    await expect(authPost(SCRIPT, 'exchange', { code: 'c' })).resolves.toMatchObject({ accessToken: 'a' })
    const [url, init] = http.mock.calls[0]
    expect(url).toBe(SCRIPT)
    expect(init.headers).toEqual({ 'Content-Type': 'text/plain;charset=utf-8' })
    expect(init.credentials).toBe('omit')
    expect(JSON.parse(init.body)).toEqual({ action: 'exchange', code: 'c' })
  })
  it('throws the status from the body', async () => {
    reply(200, { status: 401, error: 'invalid_grant' })
    const e = await authPost(SCRIPT, 'refresh', {}).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(AuthServerError)
    expect(e).toMatchObject({ status: 401, message: 'invalid_grant' })
  })
  it('treats a Google error page as no connection', async () => {
    reply(200, '<html>Sorry</html>')
    await expect(authPost(SCRIPT, 'refresh', {})).rejects.toBeInstanceOf(NetworkError)
  })
})

it('reports a lost connection as NetworkError', async () => {
  http.mockRejectedValue(new TypeError('Failed to fetch'))
  await expect(authPost(WORKER, 'refresh', {})).rejects.toBeInstanceOf(NetworkError)
  await expect(authPost(SCRIPT, 'refresh', {})).rejects.toBeInstanceOf(NetworkError)
})
