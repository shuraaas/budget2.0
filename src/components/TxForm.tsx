import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Account, BudgetData, TxKind } from '@/lib/budget'
import { isoToYMD, todayYMD, ymdToIso, ymdToSerial, serialToYMD } from '@/lib/dates'
import { parseAmount } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CategoryIcon } from '@/components/common'
import { DatePicker } from '@/components/DatePicker'

const TOP_CATEGORIES = 6

export function SubmitBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background sticky bottom-0 -mx-5 mt-1 border-t px-5 pt-3 pb-[max(env(safe-area-inset-bottom),0.25rem)] sm:static sm:mx-0 sm:border-0 sm:p-0">
      {children}
    </div>
  )
}

export interface TxFormValue {
  date: number
  account: Account
  category: string
  amount: number
  note: string
}

interface Props {
  kind: TxKind
  budget: BudgetData
  initial?: Partial<{ date: number; account: string; category: string; amount: number; note: string }>
  submitLabel: string
  pending: boolean
  onSubmit: (v: TxFormValue) => void
}

/** Форма расхода/дохода — для добавления и для редактирования */
export function TxForm({ kind, budget, initial, submitLabel, pending, onSubmit }: Props) {
  const accounts = budget.accounts.filter((a) => a.enabled || a.name === initial?.account)
  const mainAccount = accounts.find((a) => a.main) ?? accounts[0]
  const categories = useMemo(() => {
    const list = budget.categories.filter((c) => c.enabled && (kind === 'expense' ? c.forExpense : c.forIncome)).map((c) => c.name)
    if (initial?.category && !list.includes(initial.category)) list.push(initial.category)
    const txs = kind === 'expense' ? budget.expenses : budget.incomes
    const since = Math.max(0, ...txs.map((t) => t.date)) - 120
    const uses = new Map<string, number>()
    txs.forEach((t) => { if (t.date >= since) uses.set(t.category, (uses.get(t.category) ?? 0) + 1) })
    const rank = (c: string) => (/нераспозн/i.test(c) ? -1 : uses.get(c) ?? 0)
    return list.map((c, i) => ({ c, i })).sort((a, b) => rank(b.c) - rank(a.c) || a.i - b.i).map((x) => x.c)
  }, [budget.categories, budget.expenses, budget.incomes, kind, initial?.category])

  const initAmount = initial?.amount ?? null
  const [amount, setAmount] = useState(initAmount !== null ? String(Math.abs(initAmount)).replace('.', ',') : '')
  const [refundState, setRefund] = useState(kind === 'expense' && (initAmount ?? 0) < 0)
  const refund = kind === 'expense' && refundState
  const [category, setCategory] = useState(initial?.category ?? '')
  const [account, setAccount] = useState(initial?.account ?? mainAccount?.name ?? '')
  const [date, setDate] = useState(ymdToIso(initial?.date !== undefined ? serialToYMD(initial.date) : todayYMD()))
  const [note, setNote] = useState(initial?.note ?? '')
  const [touched, setTouched] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const collapsible = kind === 'expense' && categories.length > TOP_CATEGORIES + 1
  const top = categories.slice(0, TOP_CATEGORIES)
  const shown = !collapsible || showAll ? categories : category && !top.includes(category) ? [...top, category] : top
  const hiddenCount = categories.length - shown.length

  const parsed = parseAmount(amount)
  const acc = accounts.find((a) => a.name === account)
  const ymd = isoToYMD(date)
  const valid = parsed !== null && parsed > 0 && !!category && !!acc && !!ymd

  const autoFee = acc && parsed && parsed > 0 && !refund && !initial
    ? kind === 'expense'
      ? acc.feeExpenseAuto && acc.feeExpensePct > 0 ? (parsed * acc.feeExpensePct) / 100 : 0
      : acc.feeIncomeAuto && acc.feeIncomePct > 0 ? (parsed * acc.feeIncomePct) / 100 : 0
    : 0

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!valid || !acc || !ymd || parsed === null) return
    const cat = budget.categories.find((c) => c.name === category)
    onSubmit({
      date: ymdToSerial(ymd),
      account: acc,
      category,
      amount: refund ? -parsed : parsed,
      // Как у бота: если примечание пустое, пишем первый синоним категории
      note: note.trim() || (cat?.synonyms[0] ?? category.toLowerCase()),
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Input
            autoFocus={!initial}
            inputMode="decimal"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={touched && (parsed === null || parsed <= 0)}
            className="h-14 text-3xl font-semibold tabular"
          />
          <span className="text-muted-foreground text-2xl">{acc?.currency ?? '₽'}</span>
        </div>
        {refund && <p className="text-positive text-xs">Возврат: сумма запишется со знаком минус и вернётся на счёт</p>}
      </div>

      <div className="space-y-2">
        <Label>Категория</Label>
        <div className="flex flex-wrap gap-2">
          {shown.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={cn(
                'flex items-center gap-1.5 rounded-full border py-1 pr-3 pl-1 text-sm transition-colors',
                category === c ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:bg-accent/60 active:bg-accent',
              )}
            >
              <CategoryIcon name={c} className={cn('size-6', category === c && 'bg-white/20 text-current')} />
              {c}
            </button>
          ))}
          {collapsible && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="text-muted-foreground hover:bg-accent/60 active:bg-accent flex items-center gap-1 rounded-full border border-dashed py-1 pr-2.5 pl-3 text-sm transition-colors"
            >
              {showAll ? 'Свернуть' : `Ещё ${hiddenCount}`}
              <ChevronDown className={cn('size-4 transition-transform', showAll && 'rotate-180')} />
            </button>
          )}
        </div>
        {touched && !category && <p className="text-destructive text-xs">Выберите категорию</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Счёт</Label>
          <Select value={account} onValueChange={setAccount}>
            <SelectTrigger><SelectValue placeholder="Счёт" /></SelectTrigger>
            <SelectContent>
              {accounts.map((a) => <SelectItem key={a.row} value={a.name}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Дата</Label>
          <DatePicker value={date} onChange={setDate} align="end" />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Примечание</Label>
        <Input placeholder="необязательно" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      {kind === 'expense' && (
        <label className="text-muted-foreground flex items-center gap-2 text-sm">
          <input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} className="accent-primary size-4" />
          Возврат или мне вернули долг
        </label>
      )}

      {autoFee > 0 && (
        <p className="text-muted-foreground text-xs">
          + автоматическая комиссия {new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(autoFee)} {acc?.currency} (настроено у счёта)
        </p>
      )}

      <SubmitBar>
        <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? 'Сохраняю…' : submitLabel}</Button>
      </SubmitBar>
    </form>
  )
}
