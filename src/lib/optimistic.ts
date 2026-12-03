import { type BudgetData, type Row, type Tx, type TxKind, parseExpenses, parseIncomes } from './budget'
import type { FlagChange } from './accounts'
import type { CategoryChange } from './categories'

const listOf = (d: BudgetData, kind: TxKind) => (kind === 'expense' ? d.expenses : d.incomes)
const withList = (d: BudgetData, kind: TxKind, list: Tx[]): BudgetData =>
  kind === 'expense' ? { ...d, expenses: list } : { ...d, incomes: list }

export function nextRow(d: BudgetData, kind: TxKind): number {
  return listOf(d, kind).reduce((max, t) => Math.max(max, t.row), 1) + 1
}

export function rowsToTxs(kind: TxKind, rows: Row[], startRow: number): Tx[] {
  const parse = kind === 'expense' ? parseExpenses : parseIncomes
  return rows.flatMap((r, i) => parse([r]).map((t) => ({ ...t, row: startRow + i })))
}

export function insertTxs(d: BudgetData, txs: Tx[]): BudgetData {
  let out = d
  for (const kind of ['expense', 'income'] as const) {
    const add = txs.filter((t) => t.kind === kind)
    if (add.length) out = withList(out, kind, [...listOf(out, kind), ...add])
  }
  return out
}

export function removeTxs(d: BudgetData, txs: Tx[]): BudgetData {
  let out = d
  for (const kind of ['expense', 'income'] as const) {
    const gone = txs.filter((t) => t.kind === kind).map((t) => t.row)
    if (!gone.length) continue
    const kept = listOf(out, kind)
      .filter((t) => !gone.includes(t.row))
      .map((t) => {
        const shift = gone.filter((r) => r < t.row).length
        return shift ? { ...t, row: t.row - shift } : t
      })
    out = withList(out, kind, kept)
  }
  return out
}

export function replaceTx(d: BudgetData, original: Tx, next: Tx): BudgetData {
  return withList(d, original.kind, listOf(d, original.kind).map((t) => (t.row === original.row ? next : t)))
}

export function applyFlags(d: BudgetData, changes: FlagChange[]): BudgetData {
  return {
    ...d,
    accounts: d.accounts.map((a) => {
      const c = changes.find((x) => x.row === a.row)
      if (!c) return a
      return { ...a, ...(c.enabled === undefined ? {} : { enabled: c.enabled }), ...(c.main === undefined ? {} : { main: c.main }) }
    }),
  }
}

export function applyCategoryChange(d: BudgetData, c: CategoryChange): BudgetData {
  const patch = Object.fromEntries(
    (['enabled', 'forExpense', 'forIncome', 'synonyms', 'limit'] as const)
      .filter((k) => c[k] !== undefined)
      .map((k) => [k, c[k]]),
  )
  return { ...d, categories: d.categories.map((x) => (x.row === c.row ? { ...x, ...patch } : x)) }
}
