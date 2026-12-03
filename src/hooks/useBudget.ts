import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { authorName, useAuth } from '@/lib/auth'
import { useSpreadsheet } from '@/lib/spreadsheet'
import {
  type Account, type BudgetData, type Category, type HistoryItem, type NewTx, type Row, type Tx,
  buildHistory, computeBalances, expenseRow, findTextDates, incomeRow, parseAccounts,
  parseCategories, parseExpenses, parseIncomes, rowsForNewTx, rowsForTransfer, sameTx,
} from '@/lib/budget'
import { FEE_CATEGORY, SHEETS } from '@/lib/config'
import { nowSerial } from '@/lib/dates'
import { appendRows, deleteRows, fetchAll, readRow, updateRow, writeCells } from '@/lib/sheets'
import { type FlagChange, type NewAccount, balanceFormula, newAccountRow, nextAccountId, opsCount, validateNewAccount } from '@/lib/accounts'
import { type CategoryChange, type NewCategory, categoryCells, categoryOpsCount, newCategoryRow, nextCategoryId, validateCategoryKinds, validateNewCategory } from '@/lib/categories'

const KEY = ['budget']

export interface Added { fee: number; stamp: number; parts: { sheet: string; rows: number[] }[] }

export function useBudget() {
  const { token } = useAuth()
  const { sheet } = useSpreadsheet()
  const query = useQuery({
    queryKey: [...KEY, sheet?.id],
    enabled: !!token && !!sheet,
    staleTime: 30_000,
    queryFn: async () => {
      const raw = await fetchAll()
      const data: BudgetData = {
        accounts: parseAccounts(raw.accounts),
        categories: parseCategories(raw.categories),
        expenses: parseExpenses(raw.expenses),
        incomes: parseIncomes(raw.incomes),
      }
      return { data, textDates: findTextDates(raw.expenses, raw.incomes) }
    },
  })
  const derived = useMemo(() => {
    if (!query.data) return null
    const { data } = query.data
    return { balances: computeBalances(data), history: buildHistory(data) }
  }, [query.data])
  return { ...query, budget: query.data?.data, textDates: query.data?.textDates ?? [], ...derived }
}

const sheetOf = (t: Tx) => (t.kind === 'expense' ? SHEETS.expenses : SHEETS.incomes)
const lastColOf = (t: Tx) => (t.kind === 'expense' ? 'J' : 'I')
const parseOne = (t: Tx, row: Row) => {
  const pad: Row[] = Array(t.row - 2).fill([])
  const list = t.kind === 'expense' ? parseExpenses([...pad, row]) : parseIncomes([...pad, row])
  return list[0]
}

/** Убедиться, что строка в таблице всё ещё та, что мы видим (никто не сдвинул её с телефона/бота) */
async function assertUnchanged(t: Tx) {
  const fresh = parseOne(t, await readRow(sheetOf(t), t.row, lastColOf(t)))
  if (!sameTx(t, fresh)) throw new Error('Таблица изменилась с момента загрузки. Обновите данные и попробуйте снова.')
}

async function assertNamedRow(sheet: string, row: number, col: string, name: string) {
  const fresh = await readRow(sheet, row, col)
  const idx = col.charCodeAt(0) - 65
  if (String(fresh[idx] ?? '').trim() !== name) throw new Error('Таблица изменилась с момента загрузки. Обновите данные и попробуйте снова.')
}
const assertAccountRow = (row: number, name: string) => assertNamedRow(SHEETS.accounts, row, 'D', name)
const assertCategoryRow = (row: number, name: string) => assertNamedRow(SHEETS.categories, row, 'E', name)

export function plural(n: number) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'операция'
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'операции'
  return 'операций'
}

export function useBudgetMutations() {
  const qc = useQueryClient()
  const { email } = useAuth()
  const author = authorName(email)
  const done = () => qc.invalidateQueries({ queryKey: KEY })

  const addTx = useMutation({
    mutationFn: async (t: NewTx): Promise<Added> => {
      const stamp = nowSerial()
      const { expenses, incomes, fee } = rowsForNewTx(t, author, stamp)
      const e = await appendRows(SHEETS.expenses, expenses)
      const i = await appendRows(SHEETS.incomes, incomes)
      return { fee, stamp, parts: [{ sheet: SHEETS.expenses, rows: e }, { sheet: SHEETS.incomes, rows: i }] }
    },
    onSettled: done,
  })

  const addTransfer = useMutation({
    mutationFn: async (p: { from: Account; to: Account; amount: number; date: number; note: string }): Promise<Added> => {
      const stamp = nowSerial()
      const rows = await appendRows(SHEETS.expenses, rowsForTransfer(p.from, p.to, p.amount, p.date, p.note, author, stamp))
      return { fee: 0, stamp, parts: [{ sheet: SHEETS.expenses, rows }] }
    },
    onSettled: done,
  })

  const addFee = useMutation({
    mutationFn: async (p: { account: Account; amount: number; date: number; note: string }): Promise<Added> => {
      const stamp = nowSerial()
      const rows = await appendRows(SHEETS.expenses, [expenseRow({
        date: p.date, account: p.account.name, category: FEE_CATEGORY, amount: p.amount,
        note: p.note || 'комиссия', currency: p.account.currency,
      }, author, stamp)])
      return { fee: 0, stamp, parts: [{ sheet: SHEETS.expenses, rows }] }
    },
    onSettled: done,
  })

  /** «Отменить» сразу после добавления — аналог команды «удали» у бота */
  const undoAdd = useMutation({
    mutationFn: async (a: Added) => {
      for (const part of a.parts) {
        if (!part.rows.length) continue
        const addedCol = part.sheet === SHEETS.expenses ? 8 : 7
        const lastCol = part.sheet === SHEETS.expenses ? 'J' : 'I'
        for (const r of part.rows) {
          const row = await readRow(part.sheet, r, lastCol)
          if (Math.abs(Number(row[addedCol]) - a.stamp) > 1e-6) {
            throw new Error('Строки уже сдвинулись — удалите запись вручную в истории')
          }
        }
        await deleteRows(part.sheet, part.rows)
      }
    },
    onSettled: done,
  })

  const updateTx = useMutation({
    mutationFn: async (p: { original: Tx; next: { date: number; account: Account; category: string; amount: number; note: string } }) => {
      const t = p.original
      await assertUnchanged(t)
      const base = { date: p.next.date, account: p.next.account.name, category: p.next.category, amount: p.next.amount, note: p.next.note, currency: p.next.account.currency }
      // Автора и время добавления сохраняем исходными
      const row = t.kind === 'expense' ? expenseRow(base, t.author, t.addedAt) : incomeRow(base, t.author, t.addedAt)
      await updateRow(sheetOf(t), t.row, row)
    },
    onSettled: done,
  })

  const removeItem = useMutation({
    mutationFn: async (item: HistoryItem) => {
      const txs = item.type === 'tx' ? [item.tx] : item.rows
      for (const t of txs) await assertUnchanged(t)
      await deleteRows(sheetOf(txs[0]), txs.map((t) => t.row))
    },
    onSettled: done,
  })

  const addAccount = useMutation({
    mutationFn: async (a: NewAccount) => {
      const accounts = parseAccounts((await fetchAll()).accounts)
      const err = validateNewAccount(accounts, a.name)
      if (err) throw new Error(err)
      const [row] = await appendRows(SHEETS.accounts, [newAccountRow(a, nextAccountId(accounts))])
      if (row) await writeCells([{ sheet: SHEETS.accounts, cell: `G${row}`, value: balanceFormula(row) }])
    },
    onSettled: done,
  })

  const setAccountFlags = useMutation({
    mutationFn: async (changes: FlagChange[]) => {
      for (const c of changes) await assertAccountRow(c.row, c.name)
      await writeCells(changes.flatMap((c) => [
        ...(c.enabled === undefined ? [] : [{ sheet: SHEETS.accounts, cell: `B${c.row}`, value: c.enabled ? 1 : 0 }]),
        ...(c.main === undefined ? [] : [{ sheet: SHEETS.accounts, cell: `C${c.row}`, value: c.main ? 1 : 0 }]),
      ]))
    },
    onSettled: done,
  })

  const deleteAccount = useMutation({
    mutationFn: async (a: Account) => {
      const raw = await fetchAll()
      const n = opsCount({ accounts: [], categories: [], expenses: parseExpenses(raw.expenses), incomes: parseIncomes(raw.incomes) }, a.name)
      if (n > 0) throw new Error(`По счёту ${n} ${plural(n)}, удалить нельзя`)
      await assertAccountRow(a.row, a.name)
      await deleteRows(SHEETS.accounts, [a.row])
    },
    onSettled: done,
  })

  const addCategory = useMutation({
    mutationFn: async (c: NewCategory) => {
      const categories = parseCategories((await fetchAll()).categories)
      const err = validateNewCategory(categories, c.name) ?? validateCategoryKinds(c.forExpense, c.forIncome)
      if (err) throw new Error(err)
      await appendRows(SHEETS.categories, [newCategoryRow(c, nextCategoryId(categories))])
    },
    onSettled: done,
  })

  const updateCategory = useMutation({
    mutationFn: async (c: CategoryChange) => {
      await assertCategoryRow(c.row, c.name)
      await writeCells(categoryCells(c).map((x) => ({ sheet: SHEETS.categories, ...x })))
    },
    onSettled: done,
  })

  const deleteCategory = useMutation({
    mutationFn: async (c: Category) => {
      const raw = await fetchAll()
      const n = categoryOpsCount({ accounts: [], categories: [], expenses: parseExpenses(raw.expenses), incomes: parseIncomes(raw.incomes) }, c.name)
      if (n > 0) throw new Error(`В категории ${n} ${plural(n)}, удалить нельзя`)
      await assertCategoryRow(c.row, c.name)
      await deleteRows(SHEETS.categories, [c.row])
    },
    onSettled: done,
  })

  return {
    addTx, addTransfer, addFee, undoAdd, updateTx, removeItem,
    addAccount, setAccountFlags, deleteAccount, addCategory, updateCategory, deleteCategory,
  }
}
