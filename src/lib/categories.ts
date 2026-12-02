import type { BudgetData, Category, Row } from './budget'

export interface NewCategory {
  name: string
  synonyms: string[]
  forExpense: boolean
  forIncome: boolean
  limit: number
}

export interface CategoryChange {
  row: number
  name: string
  enabled?: boolean
  forExpense?: boolean
  forIncome?: boolean
  synonyms?: string[]
  limit?: number
}

const safeText = (s: string) => (/^[=+\-@]/.test(s) ? `'${s}` : s)
const norm = (s: string) => s.trim().toLowerCase()

export function nextCategoryId(categories: Category[]): number {
  const ids = categories.map((c) => (c.id.trim() ? Number(c.id) : NaN)).filter((n) => Number.isFinite(n) && n > 0)
  return ids.length ? Math.max(...ids) + 1 : 1
}

export function newCategoryRow(c: NewCategory, id: number): Row {
  return [id, 1, c.forExpense ? 1 : 0, c.forIncome ? 1 : 0, safeText(c.name.trim()), c.synonyms.join(', '), c.limit]
}

export function validateNewCategory(categories: Category[], name: string): string | null {
  if (!name.trim()) return 'Введите название'
  if (categories.some((c) => norm(c.name) === norm(name))) return 'Категория с таким названием уже есть'
  return null
}

export function validateCategoryKinds(forExpense: boolean, forIncome: boolean): string | null {
  return forExpense || forIncome ? null : 'Отметьте, где показывать категорию: в расходах, доходах или в обоих'
}

export function categoryOpsCount(data: BudgetData, name: string): number {
  const n = norm(name)
  return data.expenses.filter((t) => norm(t.category) === n).length + data.incomes.filter((t) => norm(t.category) === n).length
}

export function categoryCells(c: CategoryChange): { cell: string; value: string | number }[] {
  const out: { cell: string; value: string | number }[] = []
  if (c.enabled !== undefined) out.push({ cell: `B${c.row}`, value: c.enabled ? 1 : 0 })
  if (c.forExpense !== undefined) out.push({ cell: `C${c.row}`, value: c.forExpense ? 1 : 0 })
  if (c.forIncome !== undefined) out.push({ cell: `D${c.row}`, value: c.forIncome ? 1 : 0 })
  if (c.synonyms !== undefined) out.push({ cell: `F${c.row}`, value: c.synonyms.join(', ') })
  if (c.limit !== undefined) out.push({ cell: `G${c.row}`, value: c.limit })
  return out
}
