import type { BudgetData, Row, Tx, TxKind } from './budget'
import { SHEETS } from './config'
import { insertTxs, nextRow, rowsToTxs } from './optimistic'
import { AuthError, NetworkError } from './sheets'

export interface OutboxItem {
  id: string
  sheetId: string
  author: string
  addedAt: number
  expenses: Row[]
  incomes: Row[]
  fee: number
  attempts: number
  error?: string
}

export interface OutboxStorage {
  read: () => Promise<OutboxItem[]>
  update: (fn: (items: OutboxItem[]) => OutboxItem[]) => Promise<OutboxItem[]>
}

export function memoryStorage(initial: OutboxItem[] = []): OutboxStorage {
  let items = initial
  return {
    read: async () => items,
    update: async (fn) => (items = fn(items)),
  }
}

export type Outbox = ReturnType<typeof createOutbox>

export function createOutbox(storage: OutboxStorage) {
  let items: OutboxItem[] = []
  const subs = new Set<() => void>()
  const set = (next: OutboxItem[]) => {
    items = next
    subs.forEach((fn) => fn())
  }
  const change = async (fn: (xs: OutboxItem[]) => OutboxItem[]) => set(await storage.update(fn))
  return {
    items: () => items,
    has: (id: string) => items.some((x) => x.id === id),
    load: async () => set(await storage.read()),
    add: (item: OutboxItem) => change((xs) => [...xs, item]),
    remove: (id: string) => change((xs) => xs.filter((x) => x.id !== id)),
    patch: (id: string, p: Partial<OutboxItem>) => change((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x))),
    clear: () => change(() => []),
    subscribe: (fn: () => void) => {
      subs.add(fn)
      return () => { subs.delete(fn) }
    },
  }
}

const sheetOfKind = (kind: TxKind) => (kind === 'expense' ? SHEETS.expenses : SHEETS.incomes)

export const stampKey = (sheet: string, author: string, addedAt: number) => `${sheet}|${author}|${Math.round(addedAt * 86400)}`

const txStamp = (t: Tx) => stampKey(sheetOfKind(t.kind), t.author, t.addedAt)

export function stampSet(cols: { expenses: Row[]; incomes: Row[] }): Set<string> {
  const out = new Set<string>()
  for (const [sheet, rows] of [[SHEETS.expenses, cols.expenses], [SHEETS.incomes, cols.incomes]] as const) {
    for (const [author, at] of rows) {
      const n = Number(at)
      if (n) out.add(stampKey(sheet, String(author ?? '').trim(), n))
    }
  }
  return out
}

export function pendingTxs(items: OutboxItem[], data: BudgetData, sheetId: string): Tx[] {
  const known = new Set([...data.expenses, ...data.incomes].map(txStamp))
  const next = { expense: nextRow(data, 'expense'), income: nextRow(data, 'income') }
  const out: Tx[] = []
  for (const it of items) {
    if (it.sheetId !== sheetId) continue
    for (const [kind, rows] of [['expense', it.expenses], ['income', it.incomes]] as const) {
      if (!rows.length || known.has(stampKey(sheetOfKind(kind), it.author, it.addedAt))) continue
      out.push(...rowsToTxs(kind, rows, next[kind]).map((t) => ({ ...t, pending: it.id })))
      next[kind] += rows.length
    }
  }
  return out
}

export const withPending = (data: BudgetData, items: OutboxItem[], sheetId: string): BudgetData =>
  insertTxs(data, pendingTxs(items, data, sheetId))

export function applySent(data: BudgetData, item: OutboxItem): BudgetData {
  return insertTxs(data, pendingTxs([item], data, item.sheetId).map((t) => ({ ...t, pending: undefined })))
}

export function txsOfItem(data: BudgetData, item: OutboxItem): Tx[] {
  const keys = new Set([SHEETS.expenses, SHEETS.incomes].map((s) => stampKey(s, item.author, item.addedAt)))
  return [...data.expenses, ...data.incomes].filter((t) => keys.has(txStamp(t)))
}

export interface SendDeps {
  append: (sheet: string, rows: Row[]) => Promise<unknown>
  stamps: () => Promise<Set<string>>
}

export type FlushResult = 'done' | 'offline' | 'auth'

export async function flush(
  box: Outbox,
  sheetId: string,
  deps: SendDeps,
  onSent: (item: OutboxItem, info: { undone: boolean }) => void,
): Promise<FlushResult> {
  await box.load()
  let stamps: Set<string> | null = null
  for (const item of box.items().filter((x) => x.sheetId === sheetId)) {
    try {
      let parts = ([[SHEETS.expenses, item.expenses], [SHEETS.incomes, item.incomes]] as const).filter(([, rows]) => rows.length)
      if (item.attempts > 0) {
        const known: Set<string> = stamps ?? (stamps = await deps.stamps())
        parts = parts.filter(([sheet]) => !known.has(stampKey(sheet, item.author, item.addedAt)))
      }
      await box.patch(item.id, { attempts: item.attempts + 1 })
      for (const [sheet, rows] of parts) await deps.append(sheet, rows)
      const undone = !box.has(item.id)
      await box.remove(item.id)
      onSent(item, { undone })
    } catch (e) {
      if (e instanceof AuthError) return 'auth'
      if (e instanceof NetworkError) return 'offline'
      await box.patch(item.id, { error: (e as Error).message })
    }
  }
  return 'done'
}
