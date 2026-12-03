import { describe, expect, it } from 'vitest'
import type { Row, Tx } from './budget'
import { type SheetReader, locateNamedRow, locateTxRows } from './locate'

const t = (row: number, addedAt: number, extra: Partial<Tx> = {}): Tx => ({
  kind: 'expense', row, date: 46000, account: 'Нал', category: 'Еда', amount: 100, note: '', author: 'me', addedAt, currency: '₽', ...extra,
})
const sheetRow = (x: Tx): Row => ['=ROW()-1', x.date, 'Расходы', x.account, x.category, x.amount, x.note, x.author, x.addedAt, x.currency]

function reader(rows: Record<number, Row>): SheetReader & { reads: string[] } {
  const reads: string[] = []
  const last = Math.max(1, ...Object.keys(rows).map(Number))
  return {
    reads,
    row: async (_sheet, r) => { reads.push(`row ${r}`); return rows[r] ?? [] },
    column: async (_sheet, col) => {
      reads.push(`column ${col}`)
      const idx = col.charCodeAt(0) - 65
      return Array.from({ length: last }, (_, i) => rows[i + 1]?.[idx] ?? '')
    },
  }
}

describe('locateTxRows', () => {
  it('uses the expected row when it still holds the transaction', async () => {
    const a = t(5, 46000.1)
    const r = reader({ 5: sheetRow(a) })
    expect(await locateTxRows([a], r)).toEqual([5])
    expect(r.reads).toEqual(['row 5'])
  })

  it('finds a shifted row by its added-at stamp', async () => {
    const a = t(5, 46000.1)
    const r = reader({ 4: sheetRow(a), 5: sheetRow(t(5, 46000.2, { amount: 7 })) })
    expect(await locateTxRows([a], r)).toEqual([4])
  })

  it('finds both rows of a transfer that share one stamp', async () => {
    const out = t(10, 46000.3, { category: 'Перевод', account: 'Нал', amount: 50 })
    const inn = t(11, 46000.3, { category: 'Перевод', account: 'Банк', amount: -50 })
    const r = reader({ 8: sheetRow(out), 9: sheetRow(inn) })
    expect(await locateTxRows([out, inn], r)).toEqual([8, 9])
  })

  it('fails when the transaction is gone', async () => {
    await expect(locateTxRows([t(5, 46000.1)], reader({ 2: sheetRow(t(2, 1)) }))).rejects.toThrow(/не найдена/)
  })
})

describe('locateNamedRow', () => {
  const names: Record<number, Row> = { 1: ['ID', 'Вкл', 'Осн', 'Название'], 2: ['1', 1, 0, 'Нал'], 3: ['2', 1, 1, 'Банк'] }

  it('keeps the expected row when the name matches', async () => {
    expect(await locateNamedRow('Счета', 'D', 3, 'Банк', reader(names))).toBe(3)
  })

  it('searches the column when the row moved', async () => {
    expect(await locateNamedRow('Счета', 'D', 2, 'Банк', reader(names))).toBe(3)
  })

  it('fails when the name is not in the sheet', async () => {
    await expect(locateNamedRow('Счета', 'D', 2, 'Сбер', reader(names))).rejects.toThrow(/не найден/)
  })
})
