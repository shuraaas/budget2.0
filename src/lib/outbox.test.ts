import { describe, expect, it, vi } from 'vitest'
import type { BudgetData, Row, Tx } from './budget'
import { expenseRow, incomeRow } from './budget'
import { SHEETS } from './config'
import { type OutboxItem, type SendDeps, applySent, createOutbox, flush, memoryStorage, pendingTxs, stampKey, stampSet, txsOfItem, withPending } from './outbox'
import { AuthError, NetworkError } from './sheets'

const AT = 46363.5
const base = { date: 46363, account: 'Нал', category: 'Еда', amount: 100, note: '', currency: '₽' }

const tx = (kind: Tx['kind'], row: number, extra: Partial<Tx> = {}): Tx => ({
  kind, row, date: 46000, account: 'Нал', category: 'Еда', amount: 100, note: '', author: 'me', addedAt: 46000 + row / 1000, currency: '₽', ...extra,
})

const data = (): BudgetData => ({
  accounts: [], categories: [],
  expenses: [tx('expense', 2), tx('expense', 3)],
  incomes: [tx('income', 2)],
})

const item = (id: string, extra: Partial<OutboxItem> = {}): OutboxItem => ({
  id, sheetId: 's1', author: 'me', addedAt: AT + Number(id.replace(/\D/g, '') || 0) / 86400,
  expenses: [], incomes: [], fee: 0, attempts: 0, ...extra,
})

const withRows = (id: string, exp: number, inc: number, extra: Partial<OutboxItem> = {}): OutboxItem => {
  const it = item(id, extra)
  return {
    ...it,
    expenses: Array.from({ length: exp }, () => expenseRow(base, it.author, it.addedAt)),
    incomes: Array.from({ length: inc }, () => incomeRow(base, it.author, it.addedAt)),
  }
}

describe('stampKey', () => {
  it('rounds the time to a second', () => {
    expect(stampKey('Л', 'me', AT)).toBe(stampKey('Л', 'me', AT + 0.2 / 86400))
    expect(stampKey('Л', 'me', AT)).not.toBe(stampKey('Л', 'me', AT + 1 / 86400))
  })
})

describe('pendingTxs', () => {
  it('turns queued rows into pending txs after the last row', () => {
    const out = pendingTxs([withRows('a1', 2, 1)], data(), 's1')
    expect(out.map((t) => [t.kind, t.row, t.pending])).toEqual([
      ['expense', 4, 'a1'], ['expense', 5, 'a1'], ['income', 3, 'a1'],
    ])
  })

  it('numbers several items one after another', () => {
    const out = pendingTxs([withRows('a1', 1, 0), withRows('a2', 1, 0)], data(), 's1')
    expect(out.map((t) => t.row)).toEqual([4, 5])
  })

  it('skips items of another spreadsheet', () => {
    expect(pendingTxs([withRows('a1', 1, 0, { sheetId: 's2' })], data(), 's1')).toEqual([])
  })

  it('skips the part that is already in the sheet', () => {
    const it = withRows('a1', 1, 1)
    const d = data()
    d.expenses.push(tx('expense', 4, { addedAt: it.addedAt }))
    const out = pendingTxs([it], d, 's1')
    expect(out.map((t) => t.kind)).toEqual(['income'])
  })
})

describe('withPending and applySent', () => {
  it('adds pending txs to the data', () => {
    const d = withPending(data(), [withRows('a1', 1, 0)], 's1')
    expect(d.expenses).toHaveLength(3)
    expect(d.expenses[2].pending).toBe('a1')
  })

  it('applySent inserts the rows without the pending mark and only once', () => {
    const it = withRows('a1', 1, 0)
    const once = applySent(data(), it)
    expect(once.expenses).toHaveLength(3)
    expect(once.expenses[2].pending).toBeUndefined()
    expect(applySent(once, it).expenses).toHaveLength(3)
  })

  it('txsOfItem finds sent rows by author and time', () => {
    const it = withRows('a1', 1, 0)
    const d = applySent(data(), it)
    expect(txsOfItem(d, it).map((t) => t.row)).toEqual([4])
  })
})

describe('createOutbox', () => {
  it('adds, patches, removes and notifies', async () => {
    const box = createOutbox(memoryStorage())
    const seen = vi.fn()
    box.subscribe(seen)
    await box.add(item('a1'))
    await box.add(item('a2'))
    await box.patch('a1', { attempts: 2 })
    await box.remove('a2')
    expect(box.items().map((x) => [x.id, x.attempts])).toEqual([['a1', 2]])
    expect(seen).toHaveBeenCalledTimes(4)
  })

  it('load reads what the storage holds', async () => {
    const box = createOutbox(memoryStorage([item('a1')]))
    expect(box.items()).toEqual([])
    await box.load()
    expect(box.items()).toHaveLength(1)
  })
})

describe('stampSet', () => {
  it('builds keys from author and time columns of both sheets', () => {
    const set = stampSet({ expenses: [['me', AT]], incomes: [['you', AT]] })
    expect(set.has(stampKey(SHEETS.expenses, 'me', AT))).toBe(true)
    expect(set.has(stampKey(SHEETS.incomes, 'you', AT))).toBe(true)
    expect(set.has(stampKey(SHEETS.incomes, 'me', AT))).toBe(false)
  })
})

describe('flush', () => {
  const deps = (over: Partial<SendDeps> = {}) => {
    const sent: [string, Row[]][] = []
    const d: SendDeps = {
      append: vi.fn(async (sheet: string, rows: Row[]) => { sent.push([sheet, rows]) }),
      stamps: vi.fn(async () => new Set<string>()),
      ...over,
    }
    return { d, sent }
  }

  it('sends items in order and removes them', async () => {
    const box = createOutbox(memoryStorage([withRows('a1', 1, 0), withRows('a2', 0, 1)]))
    const { d, sent } = deps()
    const onSent = vi.fn()
    expect(await flush(box, 's1', d, onSent)).toBe('done')
    expect(sent.map(([s]) => s)).toEqual([SHEETS.expenses, SHEETS.incomes])
    expect(box.items()).toEqual([])
    expect(onSent.mock.calls.map(([it, info]) => [it.id, info.undone])).toEqual([['a1', false], ['a2', false]])
    expect(d.stamps).not.toHaveBeenCalled()
  })

  it('leaves other spreadsheets alone', async () => {
    const box = createOutbox(memoryStorage([withRows('a1', 1, 0, { sheetId: 's2' })]))
    const { d, sent } = deps()
    await flush(box, 's1', d, () => {})
    expect(sent).toEqual([])
    expect(box.items()).toHaveLength(1)
  })

  it('stops on a network error and keeps the item with one attempt', async () => {
    const box = createOutbox(memoryStorage([withRows('a1', 1, 0), withRows('a2', 1, 0)]))
    const { d } = deps({ append: vi.fn(async () => { throw new NetworkError('нет сети') }) })
    expect(await flush(box, 's1', d, () => {})).toBe('offline')
    expect(box.items().map((x) => [x.id, x.attempts])).toEqual([['a1', 1], ['a2', 0]])
  })

  it('stops when sign-in is needed', async () => {
    const box = createOutbox(memoryStorage([withRows('a1', 1, 0)]))
    const { d } = deps({ append: vi.fn(async () => { throw new AuthError('войдите') }) })
    expect(await flush(box, 's1', d, () => {})).toBe('auth')
    expect(box.items()).toHaveLength(1)
  })

  it('does not send again what already reached the sheet', async () => {
    const it = withRows('a1', 1, 0, { attempts: 1 })
    const box = createOutbox(memoryStorage([it]))
    const { d, sent } = deps({ stamps: vi.fn(async () => new Set([stampKey(SHEETS.expenses, it.author, it.addedAt)])) })
    expect(await flush(box, 's1', d, () => {})).toBe('done')
    expect(sent).toEqual([])
    expect(box.items()).toEqual([])
  })

  it('sends only the missing sheet after a partial write', async () => {
    const it = withRows('a1', 1, 1, { attempts: 1 })
    const box = createOutbox(memoryStorage([it]))
    const { d, sent } = deps({ stamps: vi.fn(async () => new Set([stampKey(SHEETS.expenses, it.author, it.addedAt)])) })
    await flush(box, 's1', d, () => {})
    expect(sent.map(([s]) => s)).toEqual([SHEETS.incomes])
  })

  it('records other errors and goes on', async () => {
    const box = createOutbox(memoryStorage([withRows('a1', 1, 0), withRows('a2', 0, 1)]))
    let n = 0
    const { d } = deps({ append: vi.fn(async () => { if (n++ === 0) throw new Error('Ошибка 400') }) })
    expect(await flush(box, 's1', d, () => {})).toBe('done')
    expect(box.items().map((x) => [x.id, x.error])).toEqual([['a1', 'Ошибка 400']])
  })

  it('reports an item undone while it was being sent', async () => {
    const box = createOutbox(memoryStorage([withRows('a1', 1, 0)]))
    const onSent = vi.fn()
    const { d } = deps({ append: vi.fn(async () => { await box.remove('a1') }) })
    await flush(box, 's1', d, onSent)
    expect(onSent.mock.calls[0][1]).toEqual({ undone: true })
  })
})
