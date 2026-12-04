import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, Settings } from 'lucide-react'
import { currenciesInData, limitStats, monthlyStats } from '@/lib/budget'
import { accountIcon } from '@/lib/categoryMeta'
import { MONTHS_FULL, MONTHS_SHORT, todayYMD } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useBudget } from '@/hooks/useBudget'
import { useHiddenAccounts } from '@/hooks/useHiddenAccounts'
import { isHidden } from '@/lib/hidden'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge, Progress } from '@/components/ui/misc'
import { Amount, CategoryIcon, LoadState, PageHeader } from '@/components/common'
import { Button } from '@/components/ui/button'
import { type SettingsTab, SettingsSheet } from '@/components/SettingsSheet'

const MONTHS_PREP = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре']

const near0 = (v: number) => Math.abs(v) < 0.005

function HeroStat({ label, value, currency, sign }: { label: string; value: number; currency: string; sign?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-xs opacity-75">{label}</div>
      <Amount value={value} currency={currency} sign={sign && !near0(value)} className="font-semibold" />
    </div>
  )
}

function MonthStat({ label, value, currency, sign, tone }: { label: string; value: number; currency: string; sign?: boolean; tone?: 'positive' | 'negative' }) {
  return (
    <div>
      <div className="text-muted-foreground text-xs">{label}</div>
      <Amount
        value={value}
        currency={currency}
        sign={sign && !near0(value)}
        className={cn('font-medium', !near0(value) && tone === 'positive' && 'text-positive', !near0(value) && tone === 'negative' && 'text-negative')}
      />
    </div>
  )
}

export function AccountsPage({ onOpenAccount }: { onOpenAccount: (name: string) => void }) {
  const { budget, balances, textDates } = useBudget()
  const { hidden } = useHiddenAccounts()
  const [showDisabled, setShowDisabled] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('accounts')
  const openSettings = (tab: SettingsTab) => { setSettingsTab(tab); setSettingsOpen(true) }

  const view = useMemo(() => {
    if (!budget || !balances) return null
    const now = new Date()
    const t = todayYMD(now)
    const withBal = budget.accounts.map((a) => ({ ...a, balance: balances.get(a.name) ?? a.start }))
    const active = withBal.filter((a) => a.enabled).sort((a, b) => Number(b.main) - Number(a.main) || b.balance - a.balance)
    const disabled = withBal.filter((a) => !a.enabled && !isHidden(a, hidden))
    const totals = new Map<string, number>()
    active.forEach((a) => totals.set(a.currency, (totals.get(a.currency) ?? 0) + a.balance))
    const currencies = currenciesInData(budget)
    const month = currencies.map((c) => ({ currency: c, stat: monthlyStats(budget, t.y, c, now)[t.m - 1] }))
      .filter((x, i) => i === 0 || x.stat.income || x.stat.expense)
    const limits = currencies.flatMap((c) => limitStats(budget, c, now).map((l) => ({ ...l, currency: c })))
    // Счета из истории, которых нет в листе «Счета» — их баланс иначе нигде не видно
    const unknown = [...balances.entries()].filter(([n, v]) => !budget.accounts.some((a) => a.name === n) && Math.abs(v) > 0.005)
    return {
      active, disabled, totals, month, limits, unknown,
      monthName: MONTHS_FULL[t.m - 1], monthShort: MONTHS_SHORT[t.m - 1], monthPrep: MONTHS_PREP[t.m - 1],
    }
  }, [budget, balances, hidden])

  return (
    <>
      <PageHeader title="Счета">
        <Button variant="ghost" size="icon" aria-label="Настройки" onClick={() => openSettings('accounts')} disabled={!budget}>
          <Settings />
        </Button>
      </PageHeader>
      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} tab={settingsTab} onTabChange={setSettingsTab} />
      <LoadState />
      {view && (
        <div className="space-y-4">
          {[...view.totals.entries()].map(([cur, sum]) => {
            const m = view.month.find((x) => x.currency === cur)?.stat
            return (
              <div key={cur} className="hero rounded-2xl p-5 shadow-lg shadow-black/10">
                <div className="text-sm opacity-80">Всего на счетах</div>
                <Amount value={sum} currency={cur} className="mt-1 block text-4xl font-semibold tracking-tight" />
                {m && (
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/15 pt-3 text-sm">
                    <HeroStat label={`Доходы · ${view.monthShort}`} value={m.income} currency={cur} />
                    <HeroStat label="Расходы" value={m.expense} currency={cur} />
                    <HeroStat label="Дельта" value={m.delta} currency={cur} sign />
                  </div>
                )}
              </div>
            )
          })}

          {view.month.filter(({ currency }) => !view.totals.has(currency)).map(({ currency, stat }) => (
            <Card key={currency} className="gap-3">
              <CardHeader><CardTitle className="text-base">{view.monthName} · {currency}</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 text-sm">
                <MonthStat label="Доходы" value={stat.income} currency={currency} tone="positive" />
                <MonthStat label="Расходы" value={stat.expense} currency={currency} />
                <MonthStat label="Дельта" value={stat.delta} currency={currency} sign tone={stat.delta < 0 ? 'negative' : 'positive'} />
              </CardContent>
            </Card>
          ))}

          {view.month.some(({ stat }) => stat.avgDailyExpense !== null && stat.expense > 0) && (
            <p className="text-muted-foreground -mt-1 px-1 text-xs">
              {view.month.filter(({ stat }) => stat.avgDailyExpense !== null && stat.expense > 0).map(({ currency, stat }) =>
                `В ${view.monthPrep} в среднем ${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(stat.avgDailyExpense ?? 0)} ${currency} в день`,
              ).join(' · ')}
            </p>
          )}

          {view.limits.length > 0 && (
            <Card className="gap-3">
              <CardHeader className="flex items-center justify-between">
                <CardTitle className="text-base">Лимиты на месяц</CardTitle>
                <Button variant="ghost" size="sm" className="text-muted-foreground -my-1 -mr-2" onClick={() => openSettings('categories')}>Настроить</Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {view.limits.map((l) => (
                  <div key={l.category + l.currency} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <CategoryIcon name={l.category} className="size-6" />
                        <span className="truncate">{l.category}</span>
                      </span>
                      <span className={cn('tabular', l.ratio > 1 && 'text-negative')}>
                        <Amount value={l.spent} currency="" /> / <Amount value={l.limit} currency={l.currency} />
                      </span>
                    </div>
                    <Progress value={l.ratio * 100} indicatorClassName={cn(l.ratio > 1 ? 'bg-negative' : l.ratio > 0.8 ? 'bg-amber-500' : 'bg-positive')} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <h2 className="text-muted-foreground px-1 pt-1 text-xs font-medium tracking-wide uppercase">Мои счета</h2>
          <Card className="-mt-2 gap-0 overflow-hidden py-0">
            {view.active.map((a) => {
              const Icon = accountIcon(a.name)
              return (
              <button key={a.row} onClick={() => onOpenAccount(a.name)} className="hover:bg-accent/50 flex w-full items-center justify-between gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 active:bg-accent">
                <span className="bg-primary/12 text-primary grid size-9 shrink-0 place-items-center rounded-full"><Icon className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium">
                    <span className="truncate">{a.name}</span>
                    {a.main && <Badge>основной</Badge>}
                  </div>
                  {(a.feeExpensePct > 0 || a.feeIncomePct > 0) && (
                    <div className="text-muted-foreground text-xs">
                      комиссия {a.feeExpensePct > 0 && `с расходов ${a.feeExpensePct}%${a.feeExpenseAuto ? ' (авто)' : ''}`}
                      {a.feeExpensePct > 0 && a.feeIncomePct > 0 && ', '}
                      {a.feeIncomePct > 0 && `с доходов ${a.feeIncomePct}%${a.feeIncomeAuto ? ' (авто)' : ''}`}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Amount value={a.balance} currency={a.currency} className={cn('font-semibold', a.balance < 0 && 'text-negative', near0(a.balance) && 'text-muted-foreground')} />
                  <ChevronRight className="text-muted-foreground size-4" />
                </div>
              </button>
              )
            })}
          </Card>

          {view.disabled.length > 0 && (
            <div>
              <button onClick={() => setShowDisabled((v) => !v)} className="text-muted-foreground flex items-center gap-1 py-1 text-sm">
                <ChevronDown className={cn('size-4 transition-transform', !showDisabled && '-rotate-90')} />
                Отключённые счета ({view.disabled.length})
              </button>
              {showDisabled && (
                <Card className="mt-2 gap-0 py-0 opacity-70">
                  {view.disabled.map((a) => (
                    <button key={a.row} onClick={() => onOpenAccount(a.name)} className="flex w-full items-center justify-between border-b px-5 py-3 text-left text-sm last:border-b-0">
                      <span>{a.name}</span>
                      <Amount value={a.balance} currency={a.currency} />
                    </button>
                  ))}
                </Card>
              )}
            </div>
          )}

          {view.unknown.length > 0 && (
            <Notice>
              В истории есть счета, которых нет на листе «Счета»: {view.unknown.map(([n]) => n).join(', ')}. Их остаток не попадает в итог.
            </Notice>
          )}
          {textDates.length > 0 && (
            <Notice>
              {textDates.length} {textDates.length === 1 ? 'запись' : 'записи'} с датой, введённой текстом
              ({textDates.slice(0, 3).map((d) => `${d.sheet}, стр. ${d.row}: ${d.value}`).join('; ')}).
              Таблица не учитывает их в «Сводке», а приложение учитывает. Исправьте дату в таблице.
            </Notice>
          )}
        </div>
      )}
    </>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
      <div>{children}</div>
    </div>
  )
}
