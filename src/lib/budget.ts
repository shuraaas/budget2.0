/**
 * Модель данных и все расчёты. Чистые функции без сети — их легко тестировать.
 *
 * Формат листов (как пишет МОбс):
 *  Счета:     A ID | B Вкл | C Основной | D Наименование | E Синонимы | F Начальное значение |
 *             G Баланс счета (формула) | H Комиссия с расходов % | I Автосписание с расходов |
 *             J Комиссия с доходов % | K Автосписание с доходов | L Валюта
 *  Категории: A ID | B Вкл | C В расходах | D В доходах | E Наименование | F Синонимы | G Лимиты
 *  Расходы:   A ID (=ROW()-1) | B Дата | C Бюджет | D Источник (счёт) | E Категория | F Сумма |
 *             G Примечание | H Кто добавил | I Дата добавления | J Валюта
 *  Доходы:    A ID (=ROW()-1) | B Дата | C Источник (счёт) | D Категория | E Сумма |
 *             F Примечание | G Кто добавил | H Дата добавления | I Валюта
 *
 * Перевод МОбс записывает ДВУМЯ строками в «Расходы» с категорией «Перевод»:
 *  счёт-источник с +суммой и счёт-получатель с −суммой (минус-расход = приход).
 * Возвраты и долги — расход с отрицательной суммой.
 */
import { DEFAULT_CURRENCY, FEE_CATEGORY, TRANSFER_CATEGORY } from './config'
import { daysInMonth, serialToYMD, todayYMD } from './dates'
import { round2 } from './format'

export type Cell = string | number | boolean | null | undefined
export type Row = Cell[]

export interface Account {
  row: number
  id: string
  enabled: boolean
  main: boolean
  name: string
  synonyms: string[]
  start: number
  sheetBalance: number | null
  feeExpensePct: number
  feeExpenseAuto: boolean
  feeIncomePct: number
  feeIncomeAuto: boolean
  currency: string
}

export interface Category {
  row: number
  id: string
  enabled: boolean
  forExpense: boolean
  forIncome: boolean
  name: string
  synonyms: string[]
  limit: number
}

export type TxKind = 'expense' | 'income'

export interface Tx {
  kind: TxKind
  /** Номер строки в листе (1-based). Меняется после удаления строк выше! */
  row: number
  date: number // серийное число
  account: string
  category: string
  amount: number
  note: string
  author: string
  addedAt: number
  currency: string
  pending?: string
}

/** То, что показываем в истории: обычная операция или собранный из двух строк перевод */
export type HistoryItem =
  | { type: 'tx'; key: string; tx: Tx }
  | { type: 'transfer'; key: string; date: number; addedAt: number; from: string; to: string; amount: number; note: string; currency: string; rows: [Tx, Tx] }

export interface BudgetData {
  accounts: Account[]
  categories: Category[]
  expenses: Tx[]
  incomes: Tx[]
}

// ---------- парсинг ----------
const str = (c: Cell) => (c === null || c === undefined ? '' : String(c).trim())
const num = (c: Cell): number => {
  if (typeof c === 'number') return c
  if (typeof c === 'boolean') return c ? 1 : 0
  const s = str(c).replace(/[\s ]/g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}
const flag = (c: Cell) => num(c) === 1
const list = (c: Cell) => str(c).split(',').map((s) => s.trim()).filter(Boolean)

/** Дата может прийти числом (норма) или текстом, если её ввели руками («!27.07.2026», «2026-07-27») */
export function parseDateCell(c: Cell): number | null {
  if (typeof c === 'number') return c
  const s = str(c).replace(/^[!']/, '')
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s)
  if (m) return Math.round((Date.UTC(+m[3], +m[2] - 1, +m[1]) - Date.UTC(1899, 11, 30)) / 86_400_000)
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (m) return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86_400_000)
  return null
}

export function parseAccounts(rows: Row[]): Account[] {
  return rows
    .map((r, i) => ({ r, row: i + 2 }))
    .filter(({ r }) => str(r[3]) !== '')
    .map(({ r, row }) => ({
      row,
      id: str(r[0]),
      enabled: flag(r[1]),
      main: flag(r[2]),
      name: str(r[3]),
      synonyms: list(r[4]),
      start: num(r[5]),
      sheetBalance: r[6] === undefined || r[6] === '' ? null : num(r[6]),
      feeExpensePct: num(r[7]),
      feeExpenseAuto: flag(r[8]),
      feeIncomePct: num(r[9]),
      feeIncomeAuto: flag(r[10]),
      currency: str(r[11]) || DEFAULT_CURRENCY,
    }))
}

export function parseCategories(rows: Row[]): Category[] {
  return rows
    .map((r, i) => ({ r, row: i + 2 }))
    .filter(({ r }) => str(r[4]) !== '')
    .map(({ r, row }) => ({
      row,
      id: str(r[0]),
      enabled: flag(r[1]),
      forExpense: flag(r[2]),
      forIncome: flag(r[3]),
      name: str(r[4]),
      synonyms: list(r[5]),
      limit: num(r[6]),
    }))
}

export function parseExpenses(rows: Row[]): Tx[] {
  const out: Tx[] = []
  rows.forEach((r, i) => {
    const date = parseDateCell(r[1])
    if (date === null || str(r[3]) === '') return
    out.push({
      kind: 'expense', row: i + 2, date,
      account: str(r[3]), category: str(r[4]), amount: num(r[5]), note: str(r[6]),
      author: str(r[7]), addedAt: num(r[8]) || date, currency: str(r[9]) || DEFAULT_CURRENCY,
    })
  })
  return out
}

export function parseIncomes(rows: Row[]): Tx[] {
  const out: Tx[] = []
  rows.forEach((r, i) => {
    const date = parseDateCell(r[1])
    if (date === null || str(r[2]) === '') return
    out.push({
      kind: 'income', row: i + 2, date,
      account: str(r[2]), category: str(r[3]), amount: num(r[4]), note: str(r[5]),
      author: str(r[6]), addedAt: num(r[7]) || date, currency: str(r[8]) || DEFAULT_CURRENCY,
    })
  })
  return out
}

/** Строки, где дата записана текстом: таблица их не учитывает в «Сводке» */
export function findTextDates(expenseRows: Row[], incomeRows: Row[]) {
  const bad: { sheet: 'Расходы' | 'Доходы'; row: number; value: string }[] = []
  expenseRows.forEach((r, i) => { if (typeof r[1] === 'string' && r[1] !== '') bad.push({ sheet: 'Расходы', row: i + 2, value: r[1] }) })
  incomeRows.forEach((r, i) => { if (typeof r[1] === 'string' && r[1] !== '') bad.push({ sheet: 'Доходы', row: i + 2, value: r[1] }) })
  return bad
}

// ---------- расчёты ----------
export const isTransfer = (t: Tx) => t.kind === 'expense' && t.category === TRANSFER_CATEGORY

/** Баланс = начальное значение + все доходы − все расходы (как формула в «Счетах») */
export function computeBalances(data: BudgetData): Map<string, number> {
  const bal = new Map<string, number>()
  data.accounts.forEach((a) => bal.set(a.name, a.start))
  data.incomes.forEach((t) => bal.set(t.account, (bal.get(t.account) ?? 0) + t.amount))
  data.expenses.forEach((t) => bal.set(t.account, (bal.get(t.account) ?? 0) - t.amount))
  bal.forEach((v, k) => bal.set(k, round2(v)))
  return bal
}

export interface MonthStat {
  month: number // 1..12
  income: number
  expense: number
  delta: number
  /** Средний расход в день: за прошедшие месяцы — на число дней месяца, за текущий — на прошедшие дни */
  avgDailyExpense: number | null
  avgDailyIncome: number | null
}

const inMonth = (t: Tx, y: number, m: number) => {
  const d = serialToYMD(t.date)
  return d.y === y && d.m === m
}

export function daysCounted(y: number, m: number, now = new Date()): number | null {
  const t = todayYMD(now)
  if (y > t.y || (y === t.y && m > t.m)) return null // будущее
  if (y === t.y && m === t.m) return t.d
  return daysInMonth(y, m)
}

/** Доходы, расходы и дельта по месяцам. Переводы не считаются ни доходом, ни расходом. */
export function monthlyStats(data: BudgetData, year: number, currency: string, now = new Date()): MonthStat[] {
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1
    const income = round2(data.incomes
      .filter((t) => t.currency === currency && inMonth(t, year, m) && t.category !== TRANSFER_CATEGORY)
      .reduce((s, t) => s + t.amount, 0))
    const expense = round2(data.expenses
      .filter((t) => t.currency === currency && inMonth(t, year, m) && !isTransfer(t))
      .reduce((s, t) => s + t.amount, 0))
    const days = daysCounted(year, m, now)
    return {
      month: m, income, expense, delta: round2(income - expense),
      avgDailyExpense: days ? round2(expense / days) : null,
      avgDailyIncome: days ? round2(income / days) : null,
    }
  })
}

export interface CategoryStat { category: string; months: number[]; total: number }

/** Расходы (или доходы) по категориям и месяцам — все категории, без ограничения на число строк */
export function categoryStats(data: BudgetData, year: number, currency: string, kind: TxKind): CategoryStat[] {
  const map = new Map<string, number[]>()
  const src = kind === 'expense' ? data.expenses.filter((t) => !isTransfer(t)) : data.incomes.filter((t) => t.category !== TRANSFER_CATEGORY)
  src.forEach((t) => {
    if (t.currency !== currency) return
    const d = serialToYMD(t.date)
    if (d.y !== year) return
    const arr = map.get(t.category) ?? Array<number>(12).fill(0)
    arr[d.m - 1] += t.amount
    map.set(t.category, arr)
  })
  return [...map.entries()]
    .map(([category, months]) => {
      const r = months.map(round2)
      return { category, months: r, total: round2(r.reduce((a, b) => a + b, 0)) }
    })
    .sort((a, b) => b.total - a.total)
}

export interface LimitStat { category: string; limit: number; spent: number; ratio: number }

/** Лимиты из колонки «Лимиты» в «Категориях» — сравниваем с тратами текущего месяца */
export function limitStats(data: BudgetData, currency: string, now = new Date()): LimitStat[] {
  const t = todayYMD(now)
  return data.categories
    .filter((c) => c.enabled && c.limit > 0)
    .map((c) => {
      const spent = round2(data.expenses
        .filter((x) => x.category === c.name && x.currency === currency && inMonth(x, t.y, t.m))
        .reduce((s, x) => s + x.amount, 0))
      return { category: c.name, limit: c.limit, spent, ratio: spent / c.limit }
    })
    .sort((a, b) => b.ratio - a.ratio)
}

export function yearsInData(data: BudgetData, now = new Date()): number[] {
  const ys = new Set<number>([now.getFullYear()])
  ;[...data.expenses, ...data.incomes].forEach((t) => ys.add(serialToYMD(t.date).y))
  return [...ys].sort((a, b) => b - a)
}

export function currenciesInData(data: BudgetData): string[] {
  const s = new Set<string>()
  data.accounts.filter((a) => a.enabled).forEach((a) => s.add(a.currency))
  ;[...data.expenses, ...data.incomes].forEach((t) => s.add(t.currency))
  if (!s.size) s.add(DEFAULT_CURRENCY)
  return [...s]
}

/**
 * Лента истории. Две соседние строки «Перевод» с суммами +X и −X склеиваем в один перевод.
 * Сортировка: новые сверху (по дате операции, затем по времени добавления).
 */
export function buildHistory(data: BudgetData): HistoryItem[] {
  const items: HistoryItem[] = []
  const exp = [...data.expenses].sort((a, b) => a.row - b.row)
  for (let i = 0; i < exp.length; i++) {
    const a = exp[i]
    const b = exp[i + 1]
    if (isTransfer(a) && b && isTransfer(b) && b.row === a.row + 1 && round2(a.amount + b.amount) === 0 && a.amount > 0) {
      items.push({
        type: 'transfer', key: `t${a.row}`, date: a.date, addedAt: a.addedAt,
        from: a.account, to: b.account, amount: a.amount, note: a.note, currency: a.currency, rows: [a, b],
      })
      i++
      continue
    }
    items.push({ type: 'tx', key: `e${a.row}`, tx: a })
  }
  data.incomes.forEach((t) => items.push({ type: 'tx', key: `i${t.row}`, tx: t }))
  const when = (it: HistoryItem) => (it.type === 'tx' ? [it.tx.date, it.tx.addedAt] : [it.date, it.addedAt])
  return items.sort((x, y) => {
    const [dx, ax] = when(x)
    const [dy, ay] = when(y)
    return Math.floor(dy) - Math.floor(dx) || ay - ax
  })
}

// ---------- построение строк для записи ----------
export interface NewTx {
  kind: TxKind
  date: number
  account: Account
  category: string
  amount: number
  note: string
}

const safeText = (s: string) => (/^[=+\-@]/.test(s) ? `'${s}` : s)

export function expenseRow(t: { date: number; account: string; category: string; amount: number; note: string; currency: string }, author: string, addedAt: number): Row {
  return ['=ROW()-1', t.date, 'Расходы', t.account, t.category, t.amount, safeText(t.note), author, addedAt, t.currency]
}

export function incomeRow(t: { date: number; account: string; category: string; amount: number; note: string; currency: string }, author: string, addedAt: number): Row {
  return ['=ROW()-1', t.date, t.account, t.category, t.amount, safeText(t.note), author, addedAt, t.currency]
}

/** Строки для новой операции + автосписание комиссии, если оно включено у счёта */
export function rowsForNewTx(t: NewTx, author: string, addedAt: number): { expenses: Row[]; incomes: Row[]; fee: number } {
  const base = { date: t.date, account: t.account.name, category: t.category, amount: t.amount, note: t.note, currency: t.account.currency }
  const expenses: Row[] = []
  const incomes: Row[] = []
  let fee = 0
  if (t.kind === 'expense') {
    expenses.push(expenseRow(base, author, addedAt))
    if (t.account.feeExpenseAuto && t.account.feeExpensePct > 0 && t.amount > 0) fee = round2((t.amount * t.account.feeExpensePct) / 100)
  } else {
    incomes.push(incomeRow(base, author, addedAt))
    if (t.account.feeIncomeAuto && t.account.feeIncomePct > 0 && t.amount > 0) fee = round2((t.amount * t.account.feeIncomePct) / 100)
  }
  if (fee > 0) {
    const pct = t.kind === 'expense' ? t.account.feeExpensePct : t.account.feeIncomePct
    expenses.push(expenseRow({ ...base, category: FEE_CATEGORY, amount: fee, note: `комиссия ${pct}%` }, author, addedAt))
  }
  return { expenses, incomes, fee }
}

/** Перевод — как у МОбса: две строки «Перевод», источник +сумма, получатель −сумма */
export function rowsForTransfer(from: Account, to: Account, amount: number, date: number, note: string, author: string, addedAt: number): Row[] {
  const n = note || `${from.synonyms[0] ?? from.name} ${to.synonyms[0] ?? to.name}`
  return [
    expenseRow({ date, account: from.name, category: TRANSFER_CATEGORY, amount, note: n, currency: from.currency }, author, addedAt),
    expenseRow({ date, account: to.name, category: TRANSFER_CATEGORY, amount: -amount, note: n, currency: to.currency }, author, addedAt),
  ]
}

/** Сравнение строки из таблицы с тем, что мы ожидаем удалить/изменить (защита от сдвига строк) */
export function sameTx(tx: Tx, fresh: Tx | undefined): boolean {
  return !!fresh && fresh.account === tx.account && fresh.category === tx.category &&
    round2(fresh.amount) === round2(tx.amount) && Math.floor(fresh.date) === Math.floor(tx.date) &&
    Math.abs(fresh.addedAt - tx.addedAt) < 1e-6
}
