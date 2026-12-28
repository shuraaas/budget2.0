import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { HistoryItem } from '@/lib/budget'
import { formatDay } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useBudget, useBudgetMutations } from '@/hooks/useBudget'
import { useCanWrite } from '@/hooks/useOutbox'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Amount } from '@/components/common'
import { TxForm } from '@/components/TxForm'

/** Карточка операции: просмотр, изменение, удаление */
export function TxSheet({ item, open, onClose }: { item: HistoryItem | null; open: boolean; onClose: () => void }) {
  const { budget } = useBudget()
  const { updateTx, removeItem } = useBudgetMutations()
  const canWrite = useCanWrite()
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(false)

  if (!item || !budget) return null
  const isTransfer = item.type === 'transfer'
  const title = isTransfer ? 'Перевод' : item.tx.kind === 'income' ? 'Доход' : 'Расход'
  const pending = isTransfer ? item.rows[0].pending : item.tx.pending
  const locked = !pending && !canWrite

  const rows: [string, React.ReactNode][] = isTransfer
    ? [
        ['Сумма', <Amount value={item.amount} currency={item.currency} />],
        ['Откуда', item.from], ['Куда', item.to],
        ['Дата', formatDay(item.date)], ['Примечание', item.note || '—'],
      ]
    : [
        ['Сумма', <Amount value={item.tx.amount} currency={item.tx.currency} />],
        ['Категория', item.tx.category], ['Счёт', item.tx.account],
        ['Дата', formatDay(item.tx.date)], ['Примечание', item.tx.note || '—'],
        ['Кто добавил', item.tx.author || '—'],
      ]

  const doDelete = () => {
    removeItem(item)
    toast('Запись удалена')
    onClose()
  }

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
        <SheetContent full={editing} className={cn('overflow-y-auto', editing && 'pb-0 sm:pb-6')}>
          <SheetHeader>
            <SheetTitle>{editing ? `Изменить: ${title.toLowerCase()}` : title}</SheetTitle>
            <SheetDescription className="sr-only">Подробности операции</SheetDescription>
          </SheetHeader>
          <div className={cn('px-5', editing && 'flex flex-1 flex-col')}>
            {editing && item.type === 'tx' ? (
              <TxForm
                kind={item.tx.kind}
                budget={budget}
                initial={item.tx}
                submitLabel="Сохранить"
                onSubmit={(next) => {
                  updateTx.mutate({ original: item.tx, next })
                  toast.success('Сохранено')
                  onClose()
                }}
              />
            ) : (
              <div className="space-y-4">
                <dl className="bg-card divide-y rounded-xl border">
                  {rows.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 px-4 py-3 text-sm">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="text-right font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex gap-2">
                  {!isTransfer && !pending && (
                    <Button variant="outline" className="flex-1" disabled={locked} onClick={() => setEditing(true)}>
                      <Pencil /> Изменить
                    </Button>
                  )}
                  <Button variant="outline" className="text-destructive flex-1" disabled={locked} onClick={() => setConfirm(true)}>
                    <Trash2 /> Удалить
                  </Button>
                </div>
                {pending && <p className="text-muted-foreground text-xs">Ещё не отправлено в таблицу. Уйдёт туда, когда будут сеть и вход.</p>}
                {locked && <p className="text-muted-foreground text-xs">Изменить или удалить можно, когда есть сеть и выполнен вход.</p>}
                {isTransfer && !pending && <p className="text-muted-foreground text-xs">Перевод — это две строки в таблице. Чтобы изменить, удалите его и создайте заново.</p>}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogTitle>Удалить запись?</AlertDialogTitle>
          <AlertDialogDescription>
            {pending
              ? 'Запись ещё не отправлена и не попадёт в таблицу.'
              : `${isTransfer ? 'Обе строки перевода будут удалены из таблицы.' : 'Строка будет удалена из таблицы.'} Это нельзя отменить.`}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={doDelete}>Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
