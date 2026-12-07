import { FileSpreadsheet } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useSpreadsheet } from '@/lib/spreadsheet'
import { useSignOut } from '@/hooks/useOutbox'
import { useSettingsLoaded } from '@/hooks/useSettings'
import { Button } from '@/components/ui/button'

export function SpreadsheetScreen() {
  const { email } = useAuth()
  const signOut = useSignOut()
  const { choose, choosing, error } = useSpreadsheet()
  const loaded = useSettingsLoaded()
  return (
    <div className="pt-safe flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="bg-primary/12 text-primary mb-2 grid size-20 place-items-center rounded-3xl">
        <FileSpreadsheet className="size-10" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Выберите таблицу</h1>
      <p className="text-muted-foreground mb-4 max-w-xs text-sm">
        Укажите таблицу бюджета на Google Диске. Приложение получит доступ только к ней, остальные файлы ему не видны.
      </p>
      <Button size="lg" className="rounded-full" loading={choosing || !loaded} onClick={() => void choose()}>
        {!loaded ? 'Загружаю настройки…' : choosing ? 'Открываю…' : 'Выбрать таблицу'}
      </Button>
      {error && <p className="text-destructive mt-2 max-w-xs text-sm">{error}</p>}
      <p className="text-muted-foreground mt-6 text-xs">
        {email ? `Вы вошли как ${email}. ` : ''}
        <button type="button" className="underline underline-offset-2" onClick={() => void signOut()}>Выйти</button>
      </p>
    </div>
  )
}
