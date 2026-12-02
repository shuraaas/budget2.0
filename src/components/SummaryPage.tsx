import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { categoryStats, currenciesInData, monthlyStats, type TxKind, yearsInData } from '@/lib/budget'
import { MONTHS_FULL, MONTHS_SHORT, todayYMD } from '@/lib/dates'
import { money } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useBudget } from '@/hooks/useBudget'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Amount, CategoryIcon, LoadState, PageHeader } from '@/components/common'

const short = (v: number) => new Intl.NumberFormat('ru-RU', { notation: Math.abs(v) >= 1000 ? 'compact' : 'standard', maximumFractionDigits: Math.abs(v) >= 1000 ? 1 : 0 }).format(v)
const axis = (v: number) => (Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(1)}м` : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3)}к` : String(v))
const whole = (v: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(v)
const signedShort = (v: number) => (Math.abs(v) < 0.5 ? '0' : `${v < 0 ? '−' : '+'}${short(Math.abs(v))}`)

export function SummaryPage() {
  const { budget } = useBudget()
  const now = new Date()
  const t = todayYMD(now)
  const [year, setYear] = useState(t.y)
  const [currency, setCurrency] = useState<string | null>(null)
  const [periodState, setPeriod] = useState<string | null>(null) // '1'..'12' или 'year'
  const [kind, setKind] = useState<TxKind>('expense')

  const years = useMemo(() => (budget ? yearsInData(budget) : [t.y]), [budget, t.y])
  const currencies = useMemo(() => (budget ? currenciesInData(budget) : ['₽']), [budget])
  const cur = currency ?? currencies[0]

  const months = useMemo(() => (budget ? monthlyStats(budget, year, cur, now) : []), [budget, year, cur]) // eslint-disable-line react-hooks/exhaustive-deps
  const cats = useMemo(() => (budget ? categoryStats(budget, year, cur, kind) : []), [budget, year, cur, kind])

  const totals = useMemo(() => {
    const income = months.reduce((s, m) => s + m.income, 0)
    const expense = months.reduce((s, m) => s + m.expense, 0)
    const counted = months.filter((m) => m.avgDailyExpense !== null)
    const days = counted.reduce((s, m) => s + (m.avgDailyExpense ? m.expense / m.avgDailyExpense : 0), 0)
    return { income, expense, delta: income - expense, avgDaily: days ? expense / days : null }
  }, [months])

  // По умолчанию — последний месяц, в котором есть операции
  const lastWithData = [...months].reverse().find((m) => m.income || m.expense)?.month ?? t.m
  const period = periodState ?? String(lastWithData)

  const periodCats = useMemo(() => {
    const list = cats
      .map((c) => ({ category: c.category, value: period === 'year' ? c.total : c.months[Number(period) - 1] }))
      .filter((c) => Math.abs(c.value) > 0.005)
      .sort((a, b) => b.value - a.value)
    const sum = list.reduce((s, c) => s + c.value, 0)
    const max = Math.max(...list.map((c) => c.value), 1)
    return { list, sum, max }
  }, [cats, period])

  const chartData = months.map((m) => ({ name: MONTHS_SHORT[m.month - 1], Доходы: m.income, Расходы: m.expense }))

  return (
    <>
      <PageHeader title="Сводка" />
      <LoadState />
      {budget && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
              <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{y} год</SelectItem>)}</SelectContent>
            </Select>
            {currencies.length > 1 && (
              <Select value={cur} onValueChange={setCurrency}>
                <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                <SelectContent>{currencies.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="Доходы за год" value={totals.income} currency={cur} className="text-positive" />
            <Stat label="Расходы за год" value={totals.expense} currency={cur} />
            <Stat label="Дельта" value={totals.delta} currency={cur} sign className={totals.delta < 0 ? 'text-negative' : 'text-positive'} />
            <Stat label="Расход в день" value={totals.avgDaily ?? 0} currency={cur} whole />
          </div>

          <Card className="gap-2">
            <CardHeader>
              <CardTitle className="text-base">Доходы и расходы по месяцам</CardTitle>
              <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="flex items-center gap-1.5"><span className="bg-chart-income size-2.5 rounded-sm" />Доходы</span>
                <span className="flex items-center gap-1.5"><span className="bg-chart-expense size-2.5 rounded-sm" />Расходы</span>
                <span>· без переводов между счетами</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="h-56 px-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} interval={0} />
                  <YAxis tickLine={false} axisLine={false} width={44} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickFormatter={axis} />
                  <Tooltip
                    cursor={{ fill: 'var(--accent)' }}
                    contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
                    formatter={(v) => money(Number(v), cur, { whole: true })}
                  />
                  <Bar dataKey="Доходы" fill="var(--chart-income)" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Расходы" fill="var(--chart-expense)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden py-0">
            <div className="text-muted-foreground grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_3.5rem] gap-x-2 border-b px-4 py-2 text-xs">
              <span>Месяц</span><span className="text-right">Доходы</span><span className="text-right">Расходы</span><span className="text-right">в день</span>
            </div>
            {months.filter((m) => m.income || m.expense).reverse().map((m) => {
              const active = period === String(m.month)
              return (
                <button
                  key={m.month}
                  onClick={() => setPeriod(String(m.month))}
                  aria-pressed={active}
                  className={cn(
                    'hover:bg-accent/50 relative grid w-full grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_3.5rem] items-center gap-x-2 border-b px-4 py-2.5 text-left text-sm transition-colors last:border-b-0',
                    active && 'bg-primary/10 hover:bg-primary/10',
                  )}
                >
                  {active && <span className="bg-primary absolute inset-y-2 left-0 w-1 rounded-r-full" />}
                  <span className="min-w-0">
                    <span className={cn('block truncate', active && 'font-medium')}>{MONTHS_FULL[m.month - 1]}</span>
                    <span className={cn('tabular block text-xs whitespace-nowrap', m.delta < 0 ? 'text-negative' : 'text-positive')}>{signedShort(m.delta)}</span>
                  </span>
                  <span className="tabular text-right">{short(m.income)}</span>
                  <span className="tabular text-right">{short(m.expense)}</span>
                  <span className="tabular text-muted-foreground text-right">{m.avgDailyExpense !== null ? whole(m.avgDailyExpense) : '—'}</span>
                </button>
              )
            })}
          </Card>

          <Card className="gap-3">
            <CardHeader className="gap-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">По категориям</CardTitle>
                <Select value={period} onValueChange={setPeriod}>
                  <SelectTrigger className="h-8 w-36 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="year">Весь год</SelectItem>
                    {MONTHS_FULL.map((name, i) => <SelectItem key={name} value={String(i + 1)}>{name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <Tabs value={kind} onValueChange={(v) => setKind(v as TxKind)}>
                <TabsList><TabsTrigger value="expense">Расходы</TabsTrigger><TabsTrigger value="income">Доходы</TabsTrigger></TabsList>
              </Tabs>
            </CardHeader>
            <CardContent className="space-y-3">
              {periodCats.list.length === 0 && <p className="text-muted-foreground py-6 text-center text-sm">Нет операций за этот период</p>}
              {periodCats.list.map((c) => (
                <div key={c.category} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <CategoryIcon name={c.category} className="size-7" />
                      <span className="truncate">{c.category}</span>
                    </span>
                    <span className="flex shrink-0 gap-2">
                      <Amount value={c.value} currency={cur} className="font-medium" />
                      <span className="text-muted-foreground tabular w-10 text-right">
                        {periodCats.sum > 0 ? Math.round((c.value / periodCats.sum) * 100) : 0}%
                      </span>
                    </span>
                  </div>
                  <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                    <div
                      className={cn('h-full rounded-full', kind === 'expense' ? 'bg-chart-expense' : 'bg-chart-income', c.value < 0 && 'bg-muted-foreground')}
                      style={{ width: `${Math.max(2, (Math.abs(c.value) / periodCats.max) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              {periodCats.list.length > 0 && (
                <div className="flex justify-between border-t pt-3 text-sm font-semibold">
                  <span>Итого</span>
                  <Amount value={periodCats.sum} currency={cur} />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  )
}

function Stat({ label, value, currency, className, sign, whole }: { label: string; value: number; currency: string; className?: string; sign?: boolean; whole?: boolean }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="px-4">
        <div className="text-muted-foreground text-xs">{label}</div>
        <div className={cn('tabular text-lg font-semibold', className)}>{money(value, currency, { whole: whole ?? true, sign })}</div>
      </CardContent>
    </Card>
  )
}
