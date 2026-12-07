import { useState, type CSSProperties, type ReactNode } from 'react'
import { AlertTriangle, ArrowRightLeft, LogOut, RefreshCw } from 'lucide-react'
import { categoryMeta } from '@/lib/categoryMeta'
import { cn } from '@/lib/utils'
import { plural, useBudget, useSyncing } from '@/hooks/useBudget'
import { useCanWrite, usePending, useSending, useSignOut } from '@/hooks/useOutbox'
import { SyncBanner } from '@/components/SyncBanner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/misc'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  const { refetch, isFetching } = useBudget()
  const writing = useSyncing()
  const sending = useSending()
  const syncing = writing || sending
  const canWrite = useCanWrite()
  const signOut = useSignOut()
  const unsent = usePending().length
  const [confirm, setConfirm] = useState(false)
  return (
    <header className="bg-background/85 sticky top-0 z-20 -mx-4 mb-1 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <div className="flex items-center gap-1">
          {children}
          <Button variant="ghost" size="icon" aria-label={syncing ? 'Сохраняю в таблицу' : 'Обновить'} onClick={() => refetch()} disabled={isFetching || syncing || !canWrite}>
            <RefreshCw className={cn((isFetching || syncing) && 'animate-spin')} />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Выйти" onClick={() => setConfirm(true)} className="text-muted-foreground">
            <LogOut />
          </Button>
        </div>
      </div>
      <SyncBanner />
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogTitle>Выйти из аккаунта?</AlertDialogTitle>
          <AlertDialogDescription>
            {unsent > 0
              ? `${unsent} ${plural(unsent)} ещё не отправлены в таблицу и пропадут. `
              : ''}
            Чтобы снова увидеть данные, нужно будет войти через Google.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={() => void signOut()}>Выйти</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </header>
  )
}

export function CategoryIcon({ name, transfer, className }: { name: string; transfer?: boolean; className?: string }) {
  const { icon: Icon, hue } = categoryMeta(name)
  const Glyph = transfer ? ArrowRightLeft : Icon
  return (
    <span className={cn('cat-icon grid size-9 shrink-0 place-items-center rounded-full', className)} style={{ '--h': transfer ? 220 : hue } as CSSProperties}>
      <Glyph className="size-[45%]" />
    </span>
  )
}

export function LoadState() {
  const { isPending, error, refetch } = useBudget()
  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <AlertTriangle className="text-destructive size-8" />
        <p className="text-sm">{error.message}</p>
        <Button variant="outline" onClick={() => refetch()}>Повторить</Button>
      </div>
    )
  }
  if (isPending) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }
  return null
}

export function Amount({ value, currency, className, sign }: { value: number; currency: string; className?: string; sign?: boolean }) {
  const r = Math.round(value * 100) / 100
  const txt = `${r < 0 ? '−' : sign && r > 0 ? '+' : ''}${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Math.abs(r))} ${currency}`
  return <span className={cn('tabular whitespace-nowrap', className)}>{txt}</span>
}
