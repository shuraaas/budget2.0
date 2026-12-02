import type { Account, BudgetData, Row } from './budget'
import { SHEETS } from './config'

export interface NewAccount {
  name: string
  synonyms: string[]
  start: number
  currency: string
}

export interface FlagChange {
  row: number
  name: string
  enabled?: boolean
  main?: boolean
}

const safeText = (s: string) => (/^[=+\-@]/.test(s) ? `'${s}` : s)
const norm = (s: string) => s.trim().toLowerCase()

export function nextAccountId(accounts: Account[]): number {
  const ids = accounts.map((a) => (a.id.trim() ? Number(a.id) : NaN)).filter((n) => Number.isFinite(n) && n > 0)
  return ids.length ? Math.max(...ids) + 1 : 1
}

export function balanceFormula(row: number): string {
  const inc = `'${SHEETS.incomes}'`
  const exp = `'${SHEETS.expenses}'`
  return `=F${row}+SUMIFS(${inc}!$E$2:$E;${inc}!$C$2:$C;D${row})-SUMIFS(${exp}!$F$2:$F;${exp}!$D$2:$D;D${row})`
}

export function newAccountRow(a: NewAccount, id: number): Row {
  return [id, 1, 0, safeText(a.name.trim()), a.synonyms.join(', '), a.start, '', 0, 0, 0, 0, a.currency]
}

export function validateNewAccount(accounts: Account[], name: string): string | null {
  if (!name.trim()) return 'Введите название'
  if (accounts.some((a) => norm(a.name) === norm(name))) return 'Счёт с таким названием уже есть'
  return null
}

export function mainChanges(accounts: Account[], target: Account): FlagChange[] {
  const out: FlagChange[] = [{ row: target.row, name: target.name, ...(target.enabled ? {} : { enabled: true }), main: true }]
  accounts.filter((a) => a.main && a.row !== target.row).forEach((a) => out.push({ row: a.row, name: a.name, main: false }))
  return out
}

export function opsCount(data: BudgetData, name: string): number {
  return data.expenses.filter((t) => t.account === name).length + data.incomes.filter((t) => t.account === name).length
}
