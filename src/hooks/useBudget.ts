import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { toast } from 'sonner'
import { authorName, useAuth } from '@/lib/auth'
import { useSpreadsheet } from '@/lib/spreadsheet'
import {
  type Account, type BudgetData, type Category, type HistoryItem, type NewTx, type Row, type Tx,
  buildHistory, computeBalances, expenseRow, findTextDates, incomeRow, parseAccounts,
  parseCategories, parseExpenses, parseIncomes, rowsForNewTx, rowsForTransfer,
} from '@/lib/budget'
import { FEE_CATEGORY, SHEETS } from '@/lib/config'
import { nowSerial } from '@/lib/dates'
import { locateNamedRow, locateTxRows, sheetOf } from '@/lib/locate'
import { applyCategoryChange, applyFlags, insertTxs, nextRow, removeTxs, replaceTx, rowsToTxs } from '@/lib/optimistic'
import { appendRows, deleteRows, fetchAll, updateRow, writeCells } from '@/lib/sheets'
import { type FlagChange, type NewAccount, balanceFormula, newAccountRow, nextAccountId, opsCount, validateNewAccount } from '@/lib/accounts'
import { type CategoryChange, type NewCategory, categoryCells, categoryOpsCount, newCategoryRow, nextCategoryId, validateCategoryKinds, validateNewCategory } from '@/lib/categories'

const KEY = ['budget']

export function useBudget() {
  const { token } = useAuth()
  const { sheet } = useSpreadsheet()
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: [...KEY, sheet?.id],
    enabled: !!token && !!sheet,
    staleTime: 30_000,
    refetchOnWindowFocus: () => qc.isMutating() === 0,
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

export function plural(n: number) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'операция'
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'операции'
  return 'операций'
}

interface Cached { data: BudgetData; textDates: ReturnType<typeof findTextDates> }
interface NewRows { fee: number; expenses: Row[]; incomes: Row[] }
interface Prepared extends NewRows { txs: Tx[] }
export interface Added { fee: number; txs: Tx[] }
interface TxEdit { original: Tx; next: { date: number; account: Account; category: string; amount: number; note: string } }

const WRITES = { id: 'sheet-writes' }
const STRUCTURE = ['budget-structure']

const txsOf = (item: HistoryItem): Tx[] => (item.type === 'tx' ? [item.tx] : item.rows)

async function deleteTxs(txs: Tx[]) {
  for (const sheet of [SHEETS.expenses, SHEETS.incomes]) {
    const part = txs.filter((t) => sheetOf(t) === sheet)
    if (part.length) await deleteRows(sheet, await locateTxRows(part))
  }
}

async function freshOps(): Promise<BudgetData> {
  const raw = await fetchAll()
  return { accounts: [], categories: [], expenses: parseExpenses(raw.expenses), incomes: parseIncomes(raw.incomes) }
}

export function useBudgetMutations() {
  const qc = useQueryClient()
  const { email } = useAuth()
  const author = authorName(email)

  const refresh = () => qc.invalidateQueries({ queryKey: KEY })
  const current = () => qc.getQueriesData<Cached>({ queryKey: KEY }).find(([, v]) => v)?.[1]?.data
  const patch = async (fn: (d: BudgetData) => BudgetData) => {
    await qc.cancelQueries({ queryKey: KEY })
    qc.setQueriesData<Cached>({ queryKey: KEY }, (old) => (old ? { ...old, data: fn(old.data) } : old))
  }
  const instant = {
    scope: WRITES,
    onError: (e: Error) => { toast.error(e.message); void refresh() },
    onSettled: () => { if (qc.isMutating() <= 1) void refresh() },
  }
  const structural = { scope: WRITES, mutationKey: STRUCTURE, onSettled: refresh }

  const appendTx = useMutation({
    ...instant,
    mutationFn: async (p: Prepared) => {
      await appendRows(SHEETS.expenses, p.expenses)
      await appendRows(SHEETS.incomes, p.incomes)
    },
    onMutate: (p: Prepared) => patch((d) => insertTxs(d, p.txs)),
  })

  const submit = (rows: NewRows): Added => {
    const d = current()
    const txs = [
      ...rowsToTxs('expense', rows.expenses, d ? nextRow(d, 'expense') : 2),
      ...rowsToTxs('income', rows.incomes, d ? nextRow(d, 'income') : 2),
    ]
    appendTx.mutate({ ...rows, txs })
    return { fee: rows.fee, txs }
  }

  const addTx = (t: NewTx) => submit(rowsForNewTx(t, author, nowSerial()))
  const addTransfer = (p: { from: Account; to: Account; amount: number; date: number; note: string }) =>
    submit({ expenses: rowsForTransfer(p.from, p.to, p.amount, p.date, p.note, author, nowSerial()), incomes: [], fee: 0 })
  const addFee = (p: { account: Account; amount: number; date: number; note: string }) =>
    submit({
      expenses: [expenseRow({
        date: p.date, account: p.account.name, category: FEE_CATEGORY, amount: p.amount,
        note: p.note || 'комиссия', currency: p.account.currency,
      }, author, nowSerial())],
      incomes: [],
      fee: 0,
    })

  /** «Отменить» сразу после добавления — аналог команды «удали» у бота */
  const undoAdd = useMutation({
    ...instant,
    mutationFn: (a: Added) => deleteTxs(a.txs),
    onMutate: (a: Added) => patch((d) => removeTxs(d, a.txs)),
  })

  const updateTx = useMutation({
    ...instant,
    mutationFn: async ({ original: t, next }: TxEdit) => {
      const [row] = await locateTxRows([t])
      const base = { date: next.date, account: next.account.name, category: next.category, amount: next.amount, note: next.note, currency: next.account.currency }
      // Автора и время добавления сохраняем исходными
      await updateRow(sheetOf(t), row, t.kind === 'expense' ? expenseRow(base, t.author, t.addedAt) : incomeRow(base, t.author, t.addedAt))
    },
    onMutate: ({ original, next }: TxEdit) => patch((d) => replaceTx(d, original, {
      ...original, date: next.date, account: next.account.name, category: next.category,
      amount: next.amount, note: next.note, currency: next.account.currency,
    })),
  })

  const removeItem = useMutation({
    ...instant,
    mutationFn: (item: HistoryItem) => deleteTxs(txsOf(item)),
    onMutate: (item: HistoryItem) => patch((d) => removeTxs(d, txsOf(item))),
  })

  const setAccountFlags = useMutation({
    ...instant,
    mutationFn: async (changes: FlagChange[]) => {
      const cells: { sheet: string; cell: string; value: number }[] = []
      for (const c of changes) {
        const row = await locateNamedRow(SHEETS.accounts, 'D', c.row, c.name)
        if (c.enabled !== undefined) cells.push({ sheet: SHEETS.accounts, cell: `B${row}`, value: c.enabled ? 1 : 0 })
        if (c.main !== undefined) cells.push({ sheet: SHEETS.accounts, cell: `C${row}`, value: c.main ? 1 : 0 })
      }
      await writeCells(cells)
    },
    onMutate: (changes: FlagChange[]) => patch((d) => applyFlags(d, changes)),
  })

  const updateCategory = useMutation({
    ...instant,
    mutationFn: async (c: CategoryChange) => {
      const row = await locateNamedRow(SHEETS.categories, 'E', c.row, c.name)
      await writeCells(categoryCells({ ...c, row }).map((x) => ({ sheet: SHEETS.categories, ...x })))
    },
    onMutate: (c: CategoryChange) => patch((d) => applyCategoryChange(d, c)),
  })

  const addAccount = useMutation({
    ...structural,
    mutationFn: async (a: NewAccount) => {
      const accounts = parseAccounts((await fetchAll()).accounts)
      const err = validateNewAccount(accounts, a.name)
      if (err) throw new Error(err)
      const [row] = await appendRows(SHEETS.accounts, [newAccountRow(a, nextAccountId(accounts))])
      if (row) await writeCells([{ sheet: SHEETS.accounts, cell: `G${row}`, value: balanceFormula(row) }])
    },
  })

  const deleteAccount = useMutation({
    ...structural,
    mutationFn: async (a: Account) => {
      const n = opsCount(await freshOps(), a.name)
      if (n > 0) throw new Error(`По счёту ${n} ${plural(n)}, удалить нельзя`)
      await deleteRows(SHEETS.accounts, [await locateNamedRow(SHEETS.accounts, 'D', a.row, a.name)])
    },
  })

  const addCategory = useMutation({
    ...structural,
    mutationFn: async (c: NewCategory) => {
      const categories = parseCategories((await fetchAll()).categories)
      const err = validateNewCategory(categories, c.name) ?? validateCategoryKinds(c.forExpense, c.forIncome)
      if (err) throw new Error(err)
      await appendRows(SHEETS.categories, [newCategoryRow(c, nextCategoryId(categories))])
    },
  })

  const deleteCategory = useMutation({
    ...structural,
    mutationFn: async (c: Category) => {
      const n = categoryOpsCount(await freshOps(), c.name)
      if (n > 0) throw new Error(`В категории ${n} ${plural(n)}, удалить нельзя`)
      await deleteRows(SHEETS.categories, [await locateNamedRow(SHEETS.categories, 'E', c.row, c.name)])
    },
  })

  return {
    addTx, addTransfer, addFee, undoAdd, updateTx, removeItem,
    addAccount, setAccountFlags, deleteAccount, addCategory, updateCategory, deleteCategory,
  }
}

export const useStructureBusy = () => useIsMutating({ mutationKey: STRUCTURE }) > 0
export const useSyncing = () => useIsMutating() > 0
