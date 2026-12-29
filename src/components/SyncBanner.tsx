import { useQueryClient } from '@tanstack/react-query'
import { CloudOff, LogIn, RefreshCw } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useSpreadsheet } from '@/lib/spreadsheet'
import { plural, useBudget } from '@/hooks/useBudget'
import { sendOutbox, useOnline, usePending, useSending } from '@/hooks/useOutbox'
import { Button } from '@/components/ui/button'

const stamp = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function waitText(n: number) {
  const one = n % 10 === 1 && n % 100 !== 11
  return `${n} ${plural(n)} ${one ? 'ждёт' : 'ждут'} отправки`
}

export function SyncBanner() {
  const { token, error, busy, signIn } = useAuth()
  const { sheet } = useSpreadsheet()
  const { dataUpdatedAt } = useBudget()
  const qc = useQueryClient()
  const online = useOnline()
  const sending = useSending()
  const pending = usePending()
  const n = pending.length
  const failed = pending.find((x) => x.error)
  const asOf = dataUpdatedAt ? ` · данные на ${stamp.format(dataUpdatedAt)}` : ''

  let text: string | null = null
  let action: { label: string; icon: typeof LogIn; run: () => void } | null = null
  const login = { label: 'Войти', icon: LogIn, run: signIn }

  if (online && !token && busy) text = busy === 'login' ? 'Выполняю вход…' : null
  else if (n && !online) text = `Нет сети · ${waitText(n)}`
  else if (n && !token) {
    text = `${waitText(n)} · ${error ?? 'нужен вход'}`
    action = login
  } else if (failed && !sending) {
    text = `Не удалось отправить: ${failed.error}`
    if (sheet) action = { label: 'Повторить', icon: RefreshCw, run: () => void sendOutbox(qc, sheet.id) }
  } else if (failed) text = `Отправляю в таблицу: ${n} ${plural(n)}…`
  else if (!online) text = `Нет сети${asOf}`
  else if (!token) {
    text = error ?? `Вход истёк${asOf}`
    action = login
  }
  if (!text) return null

  return (
    <div role="status" className="bg-muted text-muted-foreground mt-2 flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs">
      <CloudOff className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{text}</span>
      {action && (
        <Button variant="ghost" size="sm" className="text-foreground -my-1 -mr-2 h-7 px-2 text-xs" onClick={action.run}>
          <action.icon className="size-3.5" />
          {action.label}
        </Button>
      )}
    </div>
  )
}
