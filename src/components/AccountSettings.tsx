import { useState } from 'react'
import { ChevronDown, Eye, EyeOff, Plus, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Account } from '@/lib/budget'
import { mainChanges, opsCount, validateNewAccount } from '@/lib/accounts'
import { accountIcon } from '@/lib/categoryMeta'
import { isHidden } from '@/lib/hidden'
import { DEFAULT_CURRENCY } from '@/lib/config'
import { parseAmount, sanitizeAmount } from '@/lib/format'
import { cn } from '@/lib/utils'
import { plural, useBudget, useBudgetMutations, useStructureBusy } from '@/hooks/useBudget'
import { useHiddenAccounts } from '@/hooks/useHiddenAccounts'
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
  const busy = useStructureBusy()
  const { hidden, setHidden } = useHiddenAccounts()
  const [showHidden, setShowHidden] = useState(false)
  const accounts = budget?.accounts ?? []
  const sorted = accounts.filter((a) => !isHidden(a, hidden)).sort((a, b) => Number(b.enabled) - Number(a.enabled))
  const hiddenList = accounts.filter((a) => isHidden(a, hidden))

  const makeMain = (a: Account) => {
    if (!a.main) m.setAccountFlags.mutate(mainChanges(accounts, a))
  }

  const toggle = (a: Account) => {
    if (a.main && a.enabled) return
    if (!a.enabled) setHidden(a.name, false)
    m.setAccountFlags.mutate([{ row: a.row, name: a.name, enabled: !a.enabled }])
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground px-1 text-xs">Звезда отмечает основной счёт, переключатель включает и выключает счёт. Выключенный счёт можно скрыть: он останется в таблице, но пропадёт из приложения.</p>
      <div className="overflow-hidden rounded-xl border">
        {sorted.map((a) => {
          const Icon = accountIcon(a.name)
          const lockOff = a.main && a.enabled
          return (
            <div key={a.row} className={cn('flex items-center gap-2 border-b py-2 pr-2 pl-1 last:border-b-0', !a.enabled && 'bg-muted/40')}>
              <button
                type="button"
                onClick={() => makeMain(a)}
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
                disabled={lockOff}
                onChange={() => toggle(a)}
                label={a.enabled ? `Выключить ${a.name}` : `Включить ${a.name}`}
                title={lockOff ? 'Основной счёт нельзя выключить' : undefined}
              />
              {a.enabled
                ? <span className="size-9 shrink-0" />
                : (
                    <Button variant="ghost" size="icon" aria-label={`Скрыть ${a.name}`} title="Скрыть" onClick={() => setHidden(a.name, true)} className="text-muted-foreground">
                      <EyeOff />
                    </Button>
                  )}
              <Button variant="ghost" size="icon" disabled={busy} aria-label={`Удалить ${a.name}`} onClick={() => setToDelete(a)} className="text-muted-foreground hover:text-destructive">
                <Trash2 />
              </Button>
            </div>
          )
        })}
      </div>
      <p className="text-muted-foreground px-1 text-xs">Основной счёт нельзя выключить: сначала назначьте основным другой.</p>

      {hiddenList.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowHidden((v) => !v)} className="text-muted-foreground flex items-center gap-1 px-1 py-1 text-sm">
            <ChevronDown className={cn('size-4 transition-transform', !showHidden && '-rotate-90')} />
            Скрытые ({hiddenList.length})
          </button>
          {showHidden && (
            <div className="mt-2 overflow-hidden rounded-xl border">
              {hiddenList.map((a) => (
                <div key={a.row} className="bg-muted/40 text-muted-foreground flex items-center gap-2 border-b py-2 pr-2 pl-4 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{a.name}</div>
                    <Amount value={balances?.get(a.name) ?? a.start} currency={a.currency} className="text-xs" />
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setHidden(a.name, false)}>
                    <Eye />Показать
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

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
  const { setHidden } = useHiddenAccounts()
  const [removing, setRemoving] = useState(false)
  const finish = (ok: string | null, err?: Error) => {
    setRemoving(false)
    onClose()
    if (err) toast.error(err.message)
    else if (ok) toast.success(ok)
  }

  const disable = () => {
    if (account) m.setAccountFlags.mutate([{ row: account.row, name: account.name, enabled: false }])
  }
  const hide = () => {
    if (account) setHidden(account.name, true)
  }
  const remove = (e: React.MouseEvent) => {
    e.preventDefault()
    if (!account) return
    setRemoving(true)
    m.deleteAccount.mutate(account, {
      onSuccess: () => finish(`Счёт ${account.name} удалён`),
      onError: (x) => finish(null, x),
    })
  }

  return (
    <AlertDialog open={!!account} onOpenChange={(v) => { if (!v && !removing) onClose() }}>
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
                  : 'Счёт уже выключен. Его можно скрыть: в таблице он останется, а из приложения пропадёт.'}
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>{account.main ? 'Понятно' : 'Отмена'}</AlertDialogCancel>
              {account.enabled && !account.main && (
                <AlertDialogAction className={buttonVariants({ variant: 'default' })} onClick={disable}>Выключить</AlertDialogAction>
              )}
              {!account.enabled && (
                <AlertDialogAction className={buttonVariants({ variant: 'default' })} onClick={hide}>Скрыть</AlertDialogAction>
              )}
            </AlertDialogFooter>
          </>
        )}
        {account && n === 0 && (
          <>
            <AlertDialogTitle>Удалить счёт «{account.name}»?</AlertDialogTitle>
            <AlertDialogDescription>Операций по нему нет. Строка счёта будет удалена из таблицы.</AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removing}>Отмена</AlertDialogCancel>
              <AlertDialogAction onClick={remove} loading={removing}>{removing ? 'Удаляю…' : 'Удалить'}</AlertDialogAction>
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
          <Input id="acc-start" inputMode="decimal" value={start} onChange={(e) => setStart(sanitizeAmount(e.target.value))} placeholder="0" />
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
        <Button type="submit" className="flex-1" loading={m.addAccount.isPending}>{m.addAccount.isPending ? 'Сохраняю…' : 'Добавить'}</Button>
      </div>
    </form>
  )
}
