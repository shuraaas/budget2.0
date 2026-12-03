import { describe, expect, it } from 'vitest'
import type { Account, BudgetData, Category, Tx } from './budget'
import { applyCategoryChange, applyFlags, insertTxs, nextRow, removeTxs, replaceTx, rowsToTxs } from './optimistic'

const tx = (kind: Tx['kind'], row: number, extra: Partial<Tx> = {}): Tx => ({
  kind, row, date: 46000, account: 'Нал', category: 'Еда', amount: 100, note: '', author: 'me', addedAt: 46000 + row / 1000, currency: '₽', ...extra,
})

const acc = (row: number, name: string, extra: Partial<Account> = {}): Account => ({
  row, id: String(row), enabled: true, main: false, name, synonyms: [], start: 0, sheetBalance: null,
  feeExpensePct: 0, feeExpenseAuto: false, feeIncomePct: 0, feeIncomeAuto: false, ...extra,
} as Account)

const cat = (row: number, name: string, extra: Partial<Category> = {}): Category => ({
  row, id: String(row), enabled: true, forExpense: true, forIncome: false, name, synonyms: [], limit: 0, ...extra,
})

const data = (): BudgetData => ({
  accounts: [acc(2, 'Нал', { main: true }), acc(3, 'Банк')],
  categories: [cat(2, 'Еда'), cat(3, 'Такси')],
  expenses: [tx('expense', 2), tx('expense', 3), tx('expense', 5)],
  incomes: [tx('income', 2)],
})

describe('nextRow', () => {
  it('returns the row after the last known one', () => {
    expect(nextRow(data(), 'expense')).toBe(6)
    expect(nextRow(data(), 'income')).toBe(3)
  })

  it('starts at row 2 for an empty sheet', () => {
    expect(nextRow({ ...data(), incomes: [] }, 'income')).toBe(2)
  })
})

describe('rowsToTxs', () => {
  it('parses sheet rows and numbers them from the given row', () => {
    const rows = [['=ROW()-1', 46100, 'Расходы', 'Нал', 'Еда', 250, 'обед', 'me', 46100.5, '₽']]
    const [t] = rowsToTxs('expense', rows, 6)
    expect(t).toMatchObject({ kind: 'expense', row: 6, account: 'Нал', category: 'Еда', amount: 250, note: 'обед', addedAt: 46100.5 })
  })
})

describe('insertTxs', () => {
  it('adds transactions to the matching lists', () => {
    const d = insertTxs(data(), [tx('expense', 6), tx('income', 3)])
    expect(d.expenses.map((t) => t.row)).toEqual([2, 3, 5, 6])
    expect(d.incomes.map((t) => t.row)).toEqual([2, 3])
  })
})

describe('removeTxs', () => {
  it('removes the rows and shifts the rows below up', () => {
    const d = removeTxs(data(), [tx('expense', 3)])
    expect(d.expenses.map((t) => t.row)).toEqual([2, 4])
    expect(d.incomes.map((t) => t.row)).toEqual([2])
  })

  it('handles several rows at once', () => {
    const d = removeTxs(data(), [tx('expense', 2), tx('expense', 3)])
    expect(d.expenses.map((t) => t.row)).toEqual([3])
  })

  it('keeps the original objects of untouched rows above', () => {
    const before = data()
    const after = removeTxs(before, [tx('expense', 5)])
    expect(after.expenses[0]).toBe(before.expenses[0])
  })
})

describe('replaceTx', () => {
  it('replaces the transaction in place', () => {
    const d = replaceTx(data(), tx('expense', 3), tx('expense', 3, { amount: 999 }))
    expect(d.expenses.map((t) => t.amount)).toEqual([100, 999, 100])
  })
})

describe('applyFlags', () => {
  it('updates enabled and main flags by row', () => {
    const d = applyFlags(data(), [{ row: 3, name: 'Банк', main: true }, { row: 2, name: 'Нал', main: false, enabled: false }])
    expect(d.accounts.map((a) => [a.name, a.main, a.enabled])).toEqual([['Нал', false, false], ['Банк', true, true]])
  })
})

describe('applyCategoryChange', () => {
  it('updates only the given fields', () => {
    const before = data()
    const d = applyCategoryChange(before, { row: 3, name: 'Такси', limit: 5000, synonyms: ['такси', 'uber'] })
    expect(d.categories[1]).toMatchObject({ name: 'Такси', enabled: true, forExpense: true, limit: 5000, synonyms: ['такси', 'uber'] })
    expect(d.categories[0]).toBe(before.categories[0])
  })
})
