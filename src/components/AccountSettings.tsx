import { useState } from 'react'
import { useIsMutating } from '@tanstack/react-query'
import { Plus, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Account } from '@/lib/budget'
import { mainChanges, opsCount, validateNewAccount } from '@/lib/accounts'
import { accountIcon } from '@/lib/categoryMeta'
import { DEFAULT_CURRENCY } from '@/lib/config'
import { parseAmount } from '@/lib/format'
import { cn } from '@/lib/utils'
import { plural, useBudget, useBudgetMutations } from '@/hooks/useBudget'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Amount } from '@/components/common'

const COMMON_CURRENCIES = ['₽', '$', '€', '₸', '₾', '₺', '¥']

export function AccountsPanel() {
  const { budget, balances } = useBudget()
  const m = useBudgetMutations()
  const [adding, setAdding] = useState(false)
  const [toDelete, setToDelete] = useState<Account | null>(null)
  const busy = useIsMutating() > 0
  const accounts = budget?.accounts ?? []
  const sorted = [...accounts].sort((a, b) => Number(b.enabled) - Number(a.enabled))
  const fail = (e: Error) => toast.error(e.message)

  const makeMain = (a: Account) => {
    if (a.main) return
    m.setAccountFlags.mutate(mainChanges(accounts, a), {
      onSuccess: () => toast.success(`Основной счёт: ${a.name}`),
      onError: fail,
    })
  }

  const toggle = (a: Account) => {
    if (a.main && a.enabled) return
    m.setAccountFlags.mutate([{ row: a.row, name: a.name, enabled: !a.enabled }], {
      onSuccess: () => toast.success(`${a.name}: ${a.enabled ? 'выключен' : 'включён'}`),
      onError: fail,
    })
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground px-1 text-xs">Звезда отмечает основной счёт, переключатель включает и выключает счёт.</p>
      <div className="overflow-hidden rounded-xl border">
        {sorted.map((a) => {
          const Icon = accountIcon(a.name)
          const lockOff = a.main && a.enabled
          return (
            <div key={a.row} className={cn('flex items-center gap-2 border-b py-2 pr-2 pl-1 last:border-b-0', !a.enabled && 'bg-muted/40')}>
              <button
                type="button"
                onClick={() => makeMain(a)}
                disabled={busy}
                aria-pressed={a.main}
                aria-label={a.main ? `${a.name}: основной счёт` : `Сделать ${a.name} основным`}
                className={cn('grid size-9 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-50', a.main ? 'text-amber-500' : 'text-muted-foreground hover:text-foreground')}
              >
                <Star className={cn('size-5', a.main && 'fill-current')} />
              </button>
              <span className={cn('bg-primary/12 text-primary grid size-8 shrink-0 place-items-center rounded-full', !a.enabled && 'opacity-50')}>
                <Icon className="size-4" />
              </span>
              <div className={cn('min-w-0 flex-1', !a.enabled && 'text-muted-foreground')}>
                <div className="truncate text-sm font-medium">{a.name}</div>
                <Amount value={balances?.get(a.name) ?? a.start} currency={a.currency} className="text-muted-foreground text-xs" />
              </div>
              <Switch
                checked={a.enabled}
                disabled={busy || lockOff}
                onChange={() => toggle(a)}
                label={a.enabled ? `Выключить ${a.name}` : `Включить ${a.name}`}
                title={lockOff ? 'Основной счёт нельзя выключить' : undefined}
              />
              <Button variant="ghost" size="icon" disabled={busy} aria-label={`Удалить ${a.name}`} onClick={() => setToDelete(a)} className="text-muted-foreground hover:text-destructive">
                <Trash2 />
              </Button>
            </div>
          )
        })}
      </div>
      <p className="text-muted-foreground px-1 text-xs">Основной счёт нельзя выключить: сначала назначьте основным другой.</p>

      {adding
        ? <AddAccountForm accounts={accounts} onDone={() => setAdding(false)} />
        : <Button variant="outline" className="w-full" onClick={() => setAdding(true)} disabled={busy}><Plus />Добавить счёт</Button>}

      <DeleteDialog account={toDelete} onClose={() => setToDelete(null)} />
    </div>
  )
}

function DeleteDialog({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const { budget } = useBudget()
  const m = useBudgetMutations()
  const n = account && budget ? opsCount(budget, account.name) : 0
  const fail = (e: Error) => toast.error(e.message)

  const disable = () => {
    if (!account) return
    m.setAccountFlags.mutate([{ row: account.row, name: account.name, enabled: false }], {
      onSuccess: () => toast.success(`${account.name}: выключен`),
      onError: fail,
    })
  }
  const remove = () => {
    if (!account) return
    m.deleteAccount.mutate(account, { onSuccess: () => toast.success(`Счёт ${account.name} удалён`), onError: fail })
  }

  return (
    <AlertDialog open={!!account} onOpenChange={(v) => { if (!v) onClose() }}>
      <AlertDialogContent>
        {account && n > 0 && (
          <>
            <AlertDialogTitle>Удалить нельзя</AlertDialogTitle>
            <AlertDialogDescription>
              По счёту «{account.name}» {n} {plural(n)}. Если удалить счёт, его история перестанет попадать в итоги.{' '}
              {account.main
                ? 'Это основной счёт: чтобы убрать его из списка, назначьте основным другой и выключите этот.'
                : account.enabled
                  ? 'Выключите счёт: он пропадёт из списков, а история и баланс сохранятся.'
                  : 'Счёт уже выключен и в списках не показывается.'}
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>{account.enabled && !account.main ? 'Отмена' : 'Понятно'}</AlertDialogCancel>
              {account.enabled && !account.main && (
                <AlertDialogAction className={buttonVariants({ variant: 'default' })} onClick={disable}>Выключить</AlertDialogAction>
              )}
            </AlertDialogFooter>
          </>
        )}
        {account && n === 0 && (
          <>
            <AlertDialogTitle>Удалить счёт «{account.name}»?</AlertDialogTitle>
            <AlertDialogDescription>Операций по нему нет. Строка счёта будет удалена из таблицы.</AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>Отмена</AlertDialogCancel>
              <AlertDialogAction onClick={remove}>Удалить</AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function AddAccountForm({ accounts, onDone }: { accounts: Account[]; onDone: () => void }) {
  const m = useBudgetMutations()
  const currencies = [...new Set([...accounts.map((a) => a.currency), ...COMMON_CURRENCIES])]
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY)
  const [synonyms, setSynonyms] = useState('')
  const [error, setError] = useState('')

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const err = validateNewAccount(accounts, name)
    if (err) return setError(err)
    const s = start.trim() ? parseAmount(start) : 0
    if (s === null) return setError('Начальный остаток: введите число')
    setError('')
    const clean = name.trim()
    m.addAccount.mutate(
      { name: clean, start: s, currency, synonyms: synonyms.split(',').map((x) => x.trim()).filter(Boolean) },
      { onSuccess: () => { toast.success(`Счёт ${clean} добавлен`); onDone() }, onError: (x) => setError(x.message) },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border p-4">
      <div className="space-y-2">
        <Label htmlFor="acc-name">Название</Label>
        <Input id="acc-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Например, Т-Банк" />
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <div className="space-y-2">
          <Label htmlFor="acc-start">Начальный остаток</Label>
          <Input id="acc-start" inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} placeholder="0" />
        </div>
        <div className="space-y-2">
          <Label>Валюта</Label>
          <Select value={currency} onValueChange={setCurrency}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{currencies.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="acc-syn">Синонимы</Label>
        <Input id="acc-syn" value={synonyms} onChange={(e) => setSynonyms(e.target.value)} placeholder="через запятую, необязательно" />
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onDone}>Отмена</Button>
        <Button type="submit" className="flex-1" disabled={m.addAccount.isPending}>{m.addAccount.isPending ? 'Сохраняю…' : 'Добавить'}</Button>
      </div>
    </form>
  )
}
