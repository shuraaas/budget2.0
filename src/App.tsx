import { lazy, Suspense, useState } from 'react'
import { BarChart3, List, Plus, Wallet } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useSpreadsheet } from '@/lib/spreadsheet'
import { cn } from '@/lib/utils'
import { useOutboxSync } from '@/hooks/useOutbox'
import { useSettingsSync } from '@/hooks/useSettings'
import { LoginScreen } from '@/components/LoginScreen'
import { SpreadsheetScreen } from '@/components/SpreadsheetScreen'
import { AccountsPage } from '@/components/AccountsPage'
import { HistoryPage, type HistoryFilter } from '@/components/HistoryPage'
import { AddSheet } from '@/components/AddSheet'
import { PullToRefresh } from '@/components/PullToRefresh'

// Графики (recharts) грузим только при открытии «Сводки»
const SummaryPage = lazy(() => import('@/components/SummaryPage').then((m) => ({ default: m.SummaryPage })))

type Tab = 'accounts' | 'history' | 'summary'

const TABS: { id: Tab; label: string; icon: typeof Wallet }[] = [
  { id: 'accounts', label: 'Счета', icon: Wallet },
  { id: 'history', label: 'История', icon: List },
  { id: 'summary', label: 'Сводка', icon: BarChart3 },
]

export default function App() {
  const { token, session } = useAuth()
  const { sheet } = useSpreadsheet()
  const [tab, setTab] = useState<Tab>('accounts')
  const [addOpen, setAddOpen] = useState(false)
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>({ kind: 'all', account: 'all', month: 'all', search: '' })
  useOutboxSync()
  useSettingsSync()

  if (!session || (!sheet && !token)) return <LoginScreen />
  if (!sheet) return <SpreadsheetScreen />

  const openAccount = (name: string) => {
    setHistoryFilter((f) => ({ ...f, account: name }))
    setTab('history')
  }

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      <PullToRefresh />
      <main
        key={tab}
        className="animate-in fade-in-0 slide-in-from-bottom-2 px-4 pb-[calc(env(safe-area-inset-bottom)+6.5rem)] duration-250 ease-out motion-reduce:animate-none"
      >
        {tab === 'accounts' && <AccountsPage onOpenAccount={openAccount} />}
        {tab === 'history' && <HistoryPage filter={historyFilter} onFilterChange={setHistoryFilter} />}
        {tab === 'summary' && <Suspense fallback={null}><SummaryPage /></Suspense>}
      </main>

      <nav className="bg-background/85 pb-safe fixed inset-x-0 bottom-[calc(var(--vb-shift,0px)*-1)] z-30 border-t backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center px-2">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => { setTab(id); window.scrollTo({ top: 0 }) }}
              aria-current={tab === id ? 'page' : undefined}
              className={cn(
                'flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors',
                tab === id ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <span className={cn('grid h-7 w-12 place-items-center rounded-full transition-colors', tab === id && 'bg-primary/12')}>
                <Icon className="size-5" />
              </span>
              {label}
            </button>
          ))}
          <div className="flex flex-1 justify-center">
            <button
              onClick={() => setAddOpen(true)}
              aria-label="Добавить операцию"
              className="bg-primary text-primary-foreground shadow-primary/30 grid size-12 place-items-center rounded-2xl shadow-lg transition-transform active:scale-95"
            >
              <Plus className="size-6" />
            </button>
          </div>
        </div>
      </nav>

      <AddSheet open={addOpen} onOpenChange={setAddOpen} />
    </div>
  )
}
