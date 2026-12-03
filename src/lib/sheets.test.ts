import { afterEach, describe, expect, it, vi } from 'vitest'
import { appendRows, setAuthHandlers, setSpreadsheetId } from './sheets'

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

describe('appendRows', () => {
  setAuthHandlers(() => 'token', () => {})
  setSpreadsheetId('sheet-id')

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
