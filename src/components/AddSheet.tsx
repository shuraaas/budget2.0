import { useState } from 'react'
import { toast } from 'sonner'
import type { TxKind } from '@/lib/budget'
import { isoToYMD, todayYMD, ymdToIso, ymdToSerial } from '@/lib/dates'
import { money, parseAmount, round2 } from '@/lib/format'
import { type Added, useBudget, useBudgetMutations } from '@/hooks/useBudget'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SubmitBar, TxForm } from '@/components/TxForm'
import { DatePicker } from '@/components/DatePicker'

type Mode = TxKind | 'transfer' | 'fee'

export function AddSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { budget } = useBudget()
  const m = useBudgetMutations()
  const [mode, setMode] = useState<Mode>('expense')

  const success = (text: string, added: Added) => {
    onOpenChange(false)
    toast.success(text, {
      description: added.fee > 0 ? `+ комиссия ${money(added.fee)}` : undefined,
      action: {
        label: 'Отменить',
        onClick: () => m.undoAdd.mutate(added, {
          onSuccess: () => toast('Запись удалена'),
          onError: (e) => toast.error(e.message),
        }),
      },
    })
  }
  const fail = (e: Error) => toast.error(e.message)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto pb-0 sm:pb-6">
        <SheetHeader>
          <SheetTitle>Новая операция</SheetTitle>
          <SheetDescription className="sr-only">Добавить расход, доход, перевод или комиссию</SheetDescription>
        </SheetHeader>
        {budget && (
          <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="px-5">
            <TabsList>
              <TabsTrigger value="expense">Расход</TabsTrigger>
              <TabsTrigger value="income">Доход</TabsTrigger>
              <TabsTrigger value="transfer">Перевод</TabsTrigger>
              <TabsTrigger value="fee">Комиссия</TabsTrigger>
            </TabsList>
            {(['expense', 'income'] as const).map((k) => (
              <TabsContent key={k} value={k}>
                <TxForm
                  kind={k}
                  budget={budget}
                  submitLabel={k === 'expense' ? 'Добавить расход' : 'Добавить доход'}
                  pending={m.addTx.isPending}
                  onSubmit={(v) => m.addTx.mutate({ kind: k, ...v }, {
                    onSuccess: (a) => success(`${v.category}: ${money(Math.abs(v.amount), v.account.currency)}`, a),
                    onError: fail,
                  })}
                />
              </TabsContent>
            ))}
            <TabsContent value="transfer">
              <TransferForm pending={m.addTransfer.isPending} onSubmit={(p) => m.addTransfer.mutate(p, {
                onSuccess: (a) => success(`Перевод ${money(p.amount, p.from.currency)}: ${p.from.name} → ${p.to.name}`, a),
                onError: fail,
              })} />
            </TabsContent>
            <TabsContent value="fee">
              <FeeForm pending={m.addFee.isPending} onSubmit={(p) => m.addFee.mutate(p, {
                onSuccess: (a) => success(`Комиссия ${money(p.amount, p.account.currency)}`, a),
                onError: fail,
              })} />
            </TabsContent>
          </Tabs>
        )}
      </SheetContent>
    </Sheet>
  )
}

type Acc = NonNullable<ReturnType<typeof useBudget>['budget']>['accounts'][number]

function TransferForm({ pending, onSubmit }: { pending: boolean; onSubmit: (p: { from: Acc; to: Acc; amount: number; date: number; note: string }) => void }) {
  const { budget, balances } = useBudget()
  const accounts = budget?.accounts.filter((a) => a.enabled) ?? []
  const main = accounts.find((a) => a.main) ?? accounts[0]
  const [from, setFrom] = useState(main?.name ?? '')
  const [to, setTo] = useState(accounts.find((a) => a.name !== main?.name)?.name ?? '')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(ymdToIso(todayYMD()))
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const a = parseAmount(amount)
    const f = accounts.find((x) => x.name === from)
    const t = accounts.find((x) => x.name === to)
    const d = isoToYMD(date)
    if (!a || a <= 0) return setError('Введите сумму')
    if (!f || !t || f.name === t.name) return setError('Выберите два разных счёта')
    if (f.currency !== t.currency) return setError('Перевод между счетами в разных валютах пока не поддерживается')
    if (!d) return setError('Неверная дата')
    setError('')
    onSubmit({ from: f, to: t, amount: a, date: ymdToSerial(d), note: note.trim() })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Input autoFocus inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-14 text-3xl font-semibold tabular" />
      <div className="space-y-2"><Label>Откуда</Label><AccountSelect accounts={accounts} balances={balances} value={from} onChange={setFrom} /></div>
      <div className="space-y-2"><Label>Куда</Label><AccountSelect accounts={accounts} balances={balances} value={to} onChange={setTo} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Дата</Label><DatePicker value={date} onChange={setDate} /></div>
        <div className="space-y-2"><Label>Примечание</Label><Input placeholder="необязательно" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <SubmitBar><Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? 'Сохраняю…' : 'Перевести'}</Button></SubmitBar>
    </form>
  )
}

function AccountSelect({ accounts, balances, value, onChange }: { accounts: Acc[]; balances: Map<string, number> | null | undefined; value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger><SelectValue placeholder="Счёт" /></SelectTrigger>
      <SelectContent>
        {accounts.map((a) => (
          <SelectItem key={a.row} value={a.name}>{a.name} · {money(balances?.get(a.name) ?? 0, a.currency, { whole: true })}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function FeeForm({ pending, onSubmit }: { pending: boolean; onSubmit: (p: { account: Acc; amount: number; date: number; note: string }) => void }) {
  const { budget, history } = useBudget()
  const accounts = budget?.accounts.filter((a) => a.enabled) ?? []
  const main = accounts.find((a) => a.main) ?? accounts[0]
  // Как «ком 10%» у бота: процент считается от последней операции
  const last = history?.find((h) => h.type === 'tx' && h.tx.category !== 'Комиссия')
  const lastTx = last?.type === 'tx' ? last.tx : null

  const [account, setAccount] = useState(lastTx?.account ?? main?.name ?? '')
  const [mode, setMode] = useState<'fixed' | 'percent'>('fixed')
  const [value, setValue] = useState('')
  const [base, setBase] = useState(lastTx ? String(Math.abs(lastTx.amount)).replace('.', ',') : '')
  const [date, setDate] = useState(ymdToIso(todayYMD()))
  const [error, setError] = useState('')

  const acc = accounts.find((a) => a.name === account)
  const v = parseAmount(value)
  const b = parseAmount(base)
  const fee = mode === 'fixed' ? v : v !== null && b !== null ? round2((b * v) / 100) : null

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const d = isoToYMD(date)
    if (!acc) return setError('Выберите счёт')
    if (!fee || fee <= 0) return setError('Введите сумму комиссии')
    if (!d) return setError('Неверная дата')
    setError('')
    onSubmit({ account: acc, amount: fee, date: ymdToSerial(d), note: mode === 'percent' ? `комиссия ${v}% от ${b}` : 'комиссия' })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Tabs value={mode} onValueChange={(x) => setMode(x as 'fixed' | 'percent')}>
        <TabsList><TabsTrigger value="fixed">Сумма</TabsTrigger><TabsTrigger value="percent">Процент</TabsTrigger></TabsList>
      </Tabs>
      <div className="flex items-center gap-2">
        <Input autoFocus inputMode="decimal" placeholder="0" value={value} onChange={(e) => setValue(e.target.value)} className="h-14 text-3xl font-semibold tabular" />
        <span className="text-muted-foreground text-2xl">{mode === 'percent' ? '%' : acc?.currency ?? '₽'}</span>
      </div>
      {mode === 'percent' && (
        <div className="space-y-2">
          <Label>От суммы{lastTx ? ` (последняя операция: ${lastTx.category})` : ''}</Label>
          <Input inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} />
          {fee !== null && fee > 0 && <p className="text-muted-foreground text-sm">Комиссия: {money(fee, acc?.currency)}</p>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Счёт</Label>
          <Select value={account} onValueChange={setAccount}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{accounts.map((a) => <SelectItem key={a.row} value={a.name}>{a.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label>Дата</Label><DatePicker value={date} onChange={setDate} align="end" /></div>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <SubmitBar><Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? 'Сохраняю…' : 'Списать комиссию'}</Button></SubmitBar>
    </form>
  )
}
