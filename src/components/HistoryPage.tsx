import { useMemo, useState } from 'react'
import { Clock, Search, SearchX, X } from 'lucide-react'
import type { HistoryItem } from '@/lib/budget'
import { formatDay, MONTHS_FULL, serialToYMD } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useBudget } from '@/hooks/useBudget'
import { useHiddenAccounts } from '@/hooks/useHiddenAccounts'
import { isHidden } from '@/lib/hidden'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Amount, CategoryIcon, LoadState, PageHeader } from '@/components/common'
import { TxSheet } from '@/components/TxSheet'

export interface HistoryFilter {
  kind: 'all' | 'expense' | 'income' | 'transfer'
  account: string // 'all' или имя счёта
  month: string // 'all' или 'YYYY-MM'
  search: string
}

const PAGE = 150

export function HistoryPage({ filter, onFilterChange }: { filter: HistoryFilter; onFilterChange: (f: HistoryFilter) => void }) {
  const { budget, history } = useBudget()
  const { hidden } = useHiddenAccounts()
  const [limit, setLimit] = useState(PAGE)
  const [selected, setSelected] = useState<HistoryItem | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [opens, setOpens] = useState(0)
  const set = (p: Partial<HistoryFilter>) => { setLimit(PAGE); onFilterChange({ ...filter, ...p }) }

  const months = useMemo(() => {
    const s = new Set<string>()
    history?.forEach((it) => {
      const d = serialToYMD(it.type === 'tx' ? it.tx.date : it.date)
      s.add(`${d.y}-${String(d.m).padStart(2, '0')}`)
    })
    return [...s].sort().reverse()
  }, [history])

  const filtered = useMemo(() => {
    if (!history) return []
    const q = filter.search.trim().toLowerCase()
    return history.filter((it) => {
      if (filter.kind === 'transfer' && it.type !== 'transfer') return false
      if ((filter.kind === 'expense' || filter.kind === 'income') && (it.type !== 'tx' || it.tx.kind !== filter.kind)) return false
      if (filter.account !== 'all') {
        const accs = it.type === 'tx' ? [it.tx.account] : [it.from, it.to]
        if (!accs.includes(filter.account)) return false
      }
      if (filter.month !== 'all') {
        const d = serialToYMD(it.type === 'tx' ? it.tx.date : it.date)
        if (`${d.y}-${String(d.m).padStart(2, '0')}` !== filter.month) return false
      }
      if (q) {
        const hay = it.type === 'tx' ? `${it.tx.category} ${it.tx.note} ${it.tx.account}` : `перевод ${it.from} ${it.to} ${it.note}`
        if (!hay.toLowerCase().includes(q)) return false
      }
      return true
    })
  }, [history, filter])

  const groups = useMemo(() => {
    const out: { day: number; items: HistoryItem[]; spent: [string, number][] }[] = []
    filtered.slice(0, limit).forEach((it) => {
      const day = Math.floor(it.type === 'tx' ? it.tx.date : it.date)
      const last = out[out.length - 1]
      if (last && last.day === day) last.items.push(it)
      else out.push({ day, items: [it], spent: [] })
    })
    out.forEach((g) => {
      const m = new Map<string, number>()
      g.items.forEach((it) => {
        if (it.type === 'tx' && it.tx.kind === 'expense') m.set(it.tx.currency, (m.get(it.tx.currency) ?? 0) + it.tx.amount)
      })
      g.spent = [...m.entries()].filter(([, v]) => Math.abs(v) > 0.005)
    })
    return out
  }, [filtered, limit])

  return (
    <>
      <PageHeader title="История" />
      <LoadState />
      {budget && (
        <div className="space-y-3">
          <Tabs value={filter.kind} onValueChange={(v) => set({ kind: v as HistoryFilter['kind'] })}>
            <TabsList>
              <TabsTrigger value="all" className="text-[13px]">Все</TabsTrigger>
              <TabsTrigger value="expense" className="text-[13px]">Расходы</TabsTrigger>
              <TabsTrigger value="income" className="text-[13px]">Доходы</TabsTrigger>
              <TabsTrigger value="transfer" className="text-[13px]">Переводы</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="grid grid-cols-2 gap-2">
            <Select value={filter.account} onValueChange={(v) => set({ account: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все счета</SelectItem>
                {budget.accounts.filter((a) => !isHidden(a, hidden) || a.name === filter.account).map((a) => <SelectItem key={a.row} value={a.name}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filter.month} onValueChange={(v) => set({ month: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все месяцы</SelectItem>
                {months.map((m) => {
                  const [y, mo] = m.split('-').map(Number)
                  return <SelectItem key={m} value={m}>{MONTHS_FULL[mo - 1]} {y}</SelectItem>
                })}
              </SelectContent>
            </Select>
          </div>
          <div className="relative">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input type="search" className="pr-9 pl-9" placeholder="Поиск" value={filter.search} onChange={(e) => set({ search: e.target.value })} />
            {filter.search && (
              <button type="button" aria-label="Очистить поиск" onClick={() => set({ search: '' })} className="text-muted-foreground absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full">
                <X className="size-4" />
              </button>
            )}
          </div>

          {groups.length === 0 && (
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-12 text-center text-sm">
              <SearchX className="size-8 opacity-60" />
              Ничего не найдено
              {(filter.kind !== 'all' || filter.account !== 'all' || filter.month !== 'all' || filter.search) && (
                <Button variant="outline" size="sm" className="mt-1" onClick={() => set({ kind: 'all', account: 'all', month: 'all', search: '' })}>Сбросить фильтры</Button>
              )}
            </div>
          )}

          {groups.map((g) => (
            <section key={g.day}>
              <h3 className="text-muted-foreground flex items-baseline justify-between px-1 pt-2 pb-1.5 text-xs font-medium">
                <span className="uppercase">{formatDay(g.day)}</span>
                {g.spent.map(([cur, v]) => <Amount key={cur} value={-v} currency={cur} className="ml-2" />)}
              </h3>
              <div className="bg-card overflow-hidden rounded-xl border">
                {g.items.map((it) => <HistoryRow key={it.key} item={it} onClick={() => { setSelected(it); setOpens((n) => n + 1); setSheetOpen(true) }} />)}
              </div>
            </section>
          ))}

          {filtered.length > limit && (
            <Button variant="outline" className="w-full" onClick={() => setLimit((l) => l + PAGE)}>
              Показать ещё ({filtered.length - limit})
            </Button>
          )}
        </div>
      )}
      <TxSheet key={opens} item={selected} open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  )
}

function HistoryRow({ item, onClick }: { item: HistoryItem; onClick: () => void }) {
  if (item.type === 'transfer') {
    return (
      <button onClick={onClick} className="hover:bg-accent/50 flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 active:bg-accent">
        <CategoryIcon name="Перевод" transfer />
        <div className="min-w-0 flex-1">
          <div className="font-medium">Перевод</div>
          <div className="text-muted-foreground truncate text-xs">{item.from} → {item.to}</div>
        </div>
        {item.rows[0].pending && <PendingMark />}
        <Amount value={item.amount} currency={item.currency} className="text-muted-foreground font-medium" />
      </button>
    )
  }
  const t = item.tx
  const isIncome = t.kind === 'income'
  // Отрицательный расход — это возврат/долг вернули: деньги пришли
  const shown = isIncome ? t.amount : -t.amount
  return (
    <button onClick={onClick} className="hover:bg-accent/50 flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 active:bg-accent">
      <CategoryIcon name={t.category || 'Без категории'} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{t.category || 'Без категории'}</div>
        <div className="text-muted-foreground truncate text-xs">
          {[t.note && t.note.toLowerCase() !== t.category.toLowerCase() ? t.note : '', t.account].filter(Boolean).join(' · ')}
        </div>
      </div>
      {t.pending && <PendingMark />}
      <Amount value={shown} currency={t.currency} sign className={cn('font-medium', shown > 0 && 'text-positive')} />
    </button>
  )
}

function PendingMark() {
  return <Clock role="img" aria-label="Ещё не отправлено в таблицу" className="text-muted-foreground size-3.5 shrink-0" />
}
