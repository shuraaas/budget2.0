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
import { applyCategoryChange, applyFlags, removeTxs, replaceTx } from '@/lib/optimistic'
import { type OutboxItem, txsOfItem, withPending } from '@/lib/outbox'
import { deleteTxs } from '@/lib/txWrites'
import { BUDGET_KEY, outbox, useOutboxItems } from '@/hooks/useOutbox'
import { appendRows, deleteRows, fetchAll, updateRow, writeCells } from '@/lib/sheets'
import { type FlagChange, type NewAccount, balanceFormula, newAccountRow, nextAccountId, opsCount, validateNewAccount } from '@/lib/accounts'
import { type CategoryChange, type NewCategory, categoryCells, categoryOpsCount, newCategoryRow, nextCategoryId, validateCategoryKinds, validateNewCategory } from '@/lib/categories'

const KEY = BUDGET_KEY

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
  const items = useOutboxItems()
  const budget = useMemo(
    () => (query.data && sheet ? withPending(query.data.data, items, sheet.id) : query.data?.data),
    [query.data, items, sheet],
  )
  const derived = useMemo(() => {
    if (!budget) return null
    return { balances: computeBalances(budget), history: buildHistory(budget) }
  }, [budget])
  return { ...query, budget, textDates: query.data?.textDates ?? [], ...derived }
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
export interface Added { fee: number; item: OutboxItem }
interface TxEdit { original: Tx; next: { date: number; account: Account; category: string; amount: number; note: string } }

const WRITES = { id: 'sheet-writes' }
const STRUCTURE = ['budget-structure']

const txsOf = (item: HistoryItem): Tx[] => (item.type === 'tx' ? [item.tx] : item.rows)

async function freshOps(): Promise<BudgetData> {
  const raw = await fetchAll()
  return { accounts: [], categories: [], expenses: parseExpenses(raw.expenses), incomes: parseIncomes(raw.incomes) }
}

export function useBudgetMutations() {
  const qc = useQueryClient()
  const { email } = useAuth()
  const { sheet } = useSpreadsheet()
  const author = authorName(email)

  const refresh = () => qc.invalidateQueries({ queryKey: KEY })
  const serverData = () => (sheet ? qc.getQueryData<Cached>([...KEY, sheet.id])?.data : undefined)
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

  const submit = (addedAt: number, rows: NewRows): Added => {
    const item: OutboxItem = {
      id: crypto.randomUUID(), sheetId: sheet?.id ?? '', author, addedAt,
      expenses: rows.expenses, incomes: rows.incomes, fee: rows.fee, attempts: 0,
    }
    void outbox.add(item)
    return { fee: rows.fee, item }
  }

  const addTx = (t: NewTx) => {
    const at = nowSerial()
    return submit(at, rowsForNewTx(t, author, at))
  }
  const addTransfer = (p: { from: Account; to: Account; amount: number; date: number; note: string }) => {
    const at = nowSerial()
    return submit(at, { expenses: rowsForTransfer(p.from, p.to, p.amount, p.date, p.note, author, at), incomes: [], fee: 0 })
  }
  const addFee = (p: { account: Account; amount: number; date: number; note: string }) => {
    const at = nowSerial()
    return submit(at, {
      expenses: [expenseRow({
        date: p.date, account: p.account.name, category: FEE_CATEGORY, amount: p.amount,
        note: p.note || 'комиссия', currency: p.account.currency,
      }, author, at)],
      incomes: [],
      fee: 0,
    })
  }

  const removeRows = useMutation({
    ...instant,
    mutationFn: (txs: Tx[]) => deleteTxs(txs),
    onMutate: (txs: Tx[]) => patch((d) => removeTxs(d, txs)),
  })

  /** «Отменить» сразу после добавления — аналог команды «удали» у бота */
  const undoAdd = (a: Added) => {
    if (outbox.has(a.item.id)) {
      void outbox.remove(a.item.id)
      return
    }
    const d = serverData()
    const txs = d ? txsOfItem(d, a.item) : []
    if (txs.length) removeRows.mutate(txs)
  }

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

  const removeItem = (item: HistoryItem) => {
    const txs = txsOf(item)
    const pending = txs.find((t) => t.pending)?.pending
    if (pending) void outbox.remove(pending)
    else removeRows.mutate(txs)
  }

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
