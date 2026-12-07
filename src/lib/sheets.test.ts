import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError, NetworkError, appendRows, googleApi, setAuthHandlers, setSpreadsheetId } from './sheets'

function mockFetch(usedRows: number, updatedRange: string) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: decodeURIComponent(url), init })
    const body = init?.method === 'POST'
      ? { updates: { updatedRange } }
      : { values: Array.from({ length: usedRows }, () => ['x']) }
    return new Response(JSON.stringify(body), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return calls
}

describe('googleApi', () => {
  afterEach(() => vi.unstubAllGlobals())

  const respond = (...statuses: number[]) => {
    const auth: string[] = []
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      auth.push(new Headers(init?.headers).get('Authorization') ?? '')
      return new Response(JSON.stringify({ ok: true }), { status: statuses.shift() ?? 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    return { auth, fetchMock }
  }

  it('renews the token after 401 and repeats the request once', async () => {
    const renew = vi.fn(async () => 'fresh')
    setAuthHandlers(async () => 'old', renew)
    const { auth } = respond(401, 200)
    expect(await googleApi('https://example.com/x')).toEqual({ ok: true })
    expect(auth).toEqual(['Bearer old', 'Bearer fresh'])
    expect(renew).toHaveBeenCalledTimes(1)
  })

  it('needs sign-in when renewal fails', async () => {
    setAuthHandlers(async () => 'old', async () => null)
    respond(401)
    await expect(googleApi('https://example.com/x')).rejects.toBeInstanceOf(AuthError)
  })

  it('needs sign-in when there is no token at all', async () => {
    setAuthHandlers(async () => null, async () => null)
    const { fetchMock } = respond(200)
    await expect(googleApi('https://example.com/x')).rejects.toBeInstanceOf(AuthError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports a network failure separately', async () => {
    setAuthHandlers(async () => 't', async () => null)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(googleApi('https://example.com/x')).rejects.toBeInstanceOf(NetworkError)
  })
})

describe('appendRows', () => {
  beforeEach(() => {
    setAuthHandlers(async () => 'token', async () => null)
    setSpreadsheetId('sheet-id')
  })

  afterEach(() => vi.unstubAllGlobals())

  it('appends after the last filled row even when the sheet has blank rows above', async () => {
    const calls = mockFetch(711, "'Доходы'!A712:I712")
    const rows = await appendRows('Доходы', [['=ROW()-1', 1]])
    expect(calls[0].url).toContain("'Доходы'!A:B")
    expect(calls[1].init?.method).toBe('POST')
    expect(calls[1].url).toContain("/values/'Доходы'!A711:append")
    expect(rows).toEqual([712])
  })

  it('anchors to the header when the sheet has no data rows', async () => {
    const calls = mockFetch(1, "'Доходы'!A2:I2")
    await appendRows('Доходы', [['=ROW()-1', 1]])
    expect(calls[1].url).toContain("/values/'Доходы'!A1:append")
  })

  it('anchors to the first row when the sheet is empty', async () => {
    const calls = mockFetch(0, "'Доходы'!A1:I1")
    await appendRows('Доходы', [['=ROW()-1', 1]])
    expect(calls[1].url).toContain("/values/'Доходы'!A1:append")
  })
})
