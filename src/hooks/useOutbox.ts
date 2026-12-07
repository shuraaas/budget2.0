import { type QueryClient, onlineManager, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { get, update } from 'idb-keyval'
import { useAuth } from '@/lib/auth'
import type { BudgetData } from '@/lib/budget'
import { type FlushResult, type OutboxItem, type OutboxStorage, applySent, createOutbox, flush, stampSet, txsOfItem } from '@/lib/outbox'
import { persister } from '@/lib/persist'
import { appendRows, readStampColumns } from '@/lib/sheets'
import { useSpreadsheet } from '@/lib/spreadsheet'
import { deleteTxs } from '@/lib/txWrites'
import { resetSettings } from '@/hooks/useSettings'

export const BUDGET_KEY = ['budget']

interface CachedBudget { data: BudgetData }

function idbStorage(key: string): OutboxStorage {
  return {
    read: async () => (await get<OutboxItem[]>(key)) ?? [],
    update: async (fn) => {
      let out: OutboxItem[] = []
      await update<OutboxItem[]>(key, (old) => (out = fn(old ?? [])))
      return out
    },
  }
}

export const outbox = createOutbox(idbStorage('budget.outbox'))
void outbox.load()

let sending = false
const sendingSubs = new Set<() => void>()
const setSending = (v: boolean) => {
  sending = v
  sendingSubs.forEach((fn) => fn())
}

export const useOutboxItems = () => useSyncExternalStore(outbox.subscribe, outbox.items)

export function usePending(): OutboxItem[] {
  const { sheet } = useSpreadsheet()
  const items = useOutboxItems()
  return sheet ? items.filter((x) => x.sheetId === sheet.id) : []
}

export const useSending = () =>
  useSyncExternalStore((fn) => { sendingSubs.add(fn); return () => { sendingSubs.delete(fn) } }, () => sending)

export const useOnline = () => useSyncExternalStore((fn) => onlineManager.subscribe(fn), () => onlineManager.isOnline())

export function useCanWrite() {
  const { token } = useAuth()
  return useOnline() && !!token
}

const serverData = (qc: QueryClient, sheetId: string) => qc.getQueryData<CachedBudget>([...BUDGET_KEY, sheetId])?.data

async function patchCache(qc: QueryClient, sheetId: string, fn: (d: BudgetData) => BudgetData) {
  await qc.cancelQueries({ queryKey: BUDGET_KEY })
  qc.setQueryData<CachedBudget>([...BUDGET_KEY, sheetId], (old) => (old ? { ...old, data: fn(old.data) } : old))
}

async function onSent(qc: QueryClient, item: OutboxItem, undone: boolean) {
  await patchCache(qc, item.sheetId, (d) => applySent(d, item))
  if (!undone) return
  const d = serverData(qc, item.sheetId)
  const txs = d ? txsOfItem(d, item) : []
  if (!txs.length) return
  await deleteTxs(txs)
  await patchCache(qc, item.sheetId, (x) => ({
    ...x,
    expenses: x.expenses.filter((t) => !txs.includes(t)),
    incomes: x.incomes.filter((t) => !txs.includes(t)),
  }))
}

let running: Promise<FlushResult> | null = null
let again = false

export function sendOutbox(qc: QueryClient, sheetId: string): Promise<FlushResult> {
  if (running) {
    again = true
    return running
  }
  const job = async () => {
    setSending(true)
    let result: FlushResult = 'done'
    let sent = 0
    try {
      do {
        again = false
        result = await flush(outbox, sheetId, {
          append: appendRows,
          stamps: async () => stampSet(await readStampColumns()),
        }, (item, info) => {
          sent++
          void onSent(qc, item, info.undone)
        })
      } while (again && result === 'done')
    } finally {
      setSending(false)
    }
    if (sent) void qc.invalidateQueries({ queryKey: BUDGET_KEY })
    return result
  }
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  running = (locks ? locks.request('budget-outbox', job) : job()).finally(() => { running = null })
  return running
}

export function useOutboxSync() {
  const { token } = useAuth()
  const { sheet } = useSpreadsheet()
  const qc = useQueryClient()
  const online = useOnline()
  const pending = usePending()
  const [tick, setTick] = useState(0)
  const waiting = pending.filter((x) => !x.error).length
  const sheetId = sheet?.id

  useEffect(() => {
    if (!token || !sheetId || !online || !waiting) return
    let timer = 0
    let alive = true
    void sendOutbox(qc, sheetId).then((r) => {
      if (alive && r === 'offline') timer = window.setTimeout(() => setTick((t) => t + 1), 30_000)
    })
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [token, sheetId, online, waiting, tick, qc])
}

export function useSignOut() {
  const { signOut } = useAuth()
  const qc = useQueryClient()
  return async () => {
    await outbox.clear()
    qc.clear()
    await persister.removeClient()
    resetSettings()
    signOut()
  }
}
