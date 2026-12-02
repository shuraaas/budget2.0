import { useEffect, useRef, useState } from 'react'
import { useIsMutating } from '@tanstack/react-query'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Category } from '@/lib/budget'
import { type CategoryChange, categoryOpsCount, validateCategoryKinds, validateNewCategory } from '@/lib/categories'
import { DEFAULT_CURRENCY } from '@/lib/config'
import { money, parseAmount } from '@/lib/format'
import { cn } from '@/lib/utils'
import { plural, useBudget, useBudgetMutations } from '@/hooks/useBudget'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { CategoryIcon } from '@/components/common'

interface Fields {
  forExpense: boolean
  forIncome: boolean
  limit: string
  synonyms: string
}

const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)
function useScrollIntoView<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [])
  return ref
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

function kindsLabel(c: Pick<Category, 'forExpense' | 'forIncome'>) {
  if (c.forExpense && c.forIncome) return 'Расходы и доходы'
  if (c.forExpense) return 'Расходы'
  if (c.forIncome) return 'Доходы'
  return 'Нигде не показывается'
}

function parseFields(f: Fields): { error: string } | { limit: number; synonyms: string[] } {
  const kinds = validateCategoryKinds(f.forExpense, f.forIncome)
  if (kinds) return { error: kinds }
  const limit = f.limit.trim() ? parseAmount(f.limit) : 0
  if (limit === null || limit < 0) return { error: 'Лимит: введите число или оставьте поле пустым' }
  return { limit, synonyms: splitList(f.synonyms) }
}

export function CategoriesPanel() {
  const { budget } = useBudget()
  const m = useBudgetMutations()
  const [openRow, setOpenRow] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [toDelete, setToDelete] = useState<Category | null>(null)
  const busy = useIsMutating() > 0
  const categories = budget?.categories ?? []

  const toggle = (c: Category) => {
    m.updateCategory.mutate({ row: c.row, name: c.name, enabled: !c.enabled }, {
      onSuccess: () => toast.success(`${c.name}: ${c.enabled ? 'выключена' : 'включена'}`),
      onError: (e) => toast.error(e.message),
    })
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground px-1 text-xs">Выключенная категория пропадает из форм, операции и итоги по ней остаются. Нажмите на категорию, чтобы изменить её.</p>
      <div className="overflow-hidden rounded-xl border">
        {categories.map((c) => {
          const expanded = openRow === c.row
          return (
            <div key={c.row} className={cn('border-b last:border-b-0', !c.enabled && 'bg-muted/40')}>
              <div className="flex items-center gap-2 py-2 pr-2 pl-2">
                <button
                  type="button"
                  onClick={() => setOpenRow(expanded ? null : c.row)}
                  aria-expanded={expanded}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
                >
                  <CategoryIcon name={c.name} className={cn('size-8', !c.enabled && 'opacity-50')} />
                  <span className={cn('min-w-0 flex-1', !c.enabled && 'text-muted-foreground')}>
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {kindsLabel(c)}
                      {c.limit > 0 && ` · лимит ${money(c.limit, DEFAULT_CURRENCY, { whole: true })}`}
                    </span>
                  </span>
                  <ChevronDown className={cn('text-muted-foreground size-4 shrink-0 transition-transform', expanded && 'rotate-180')} />
                </button>
                <Switch
                  checked={c.enabled}
                  disabled={busy}
                  onChange={() => toggle(c)}
                  label={c.enabled ? `Выключить ${c.name}` : `Включить ${c.name}`}
                />
              </div>
              {expanded && (
                <CategoryEditor
                  key={`${c.row}:${c.name}`}
                  category={c}
                  onClose={() => setOpenRow(null)}
                  onDelete={() => setToDelete(c)}
                />
              )}
            </div>
          )
        })}
      </div>

      {adding
        ? <AddCategoryForm categories={categories} onDone={() => setAdding(false)} />
        : <Button variant="outline" className="w-full" onClick={() => setAdding(true)} disabled={busy}><Plus />Добавить категорию</Button>}

      <DeleteCategoryDialog category={toDelete} onClose={() => setToDelete(null)} onDeleted={() => setOpenRow(null)} />
    </div>
  )
}

function CategoryFields({ id, value, onChange }: { id: string; value: Fields; onChange: (f: Fields) => void }) {
  const set = (patch: Partial<Fields>) => onChange({ ...value, ...patch })
  const chip = (on: boolean) => cn(
    'flex-1 rounded-full border px-3 py-1.5 text-sm transition-colors',
    on ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:bg-accent/60',
  )
  return (
    <>
      <div className="space-y-2">
        <Label>Где показывать</Label>
        <div className="flex gap-2">
          <button type="button" aria-pressed={value.forExpense} className={chip(value.forExpense)} onClick={() => set({ forExpense: !value.forExpense })}>В расходах</button>
          <button type="button" aria-pressed={value.forIncome} className={chip(value.forIncome)} onClick={() => set({ forIncome: !value.forIncome })}>В доходах</button>
        </div>
      </div>
      {value.forExpense && (
        <div className="space-y-2">
          <Label htmlFor={`${id}-limit`}>Лимит в месяц, {DEFAULT_CURRENCY}</Label>
          <Input id={`${id}-limit`} inputMode="decimal" value={value.limit} onChange={(e) => set({ limit: e.target.value })} placeholder="без лимита" />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor={`${id}-syn`}>Синонимы</Label>
        <Input id={`${id}-syn`} value={value.synonyms} onChange={(e) => set({ synonyms: e.target.value })} placeholder="через запятую, для бота" />
        <p className="text-muted-foreground text-xs">Первый синоним подставляется в примечание, если его не заполнить.</p>
      </div>
    </>
  )
}

function CategoryEditor({ category: c, onClose, onDelete }: { category: Category; onClose: () => void; onDelete: () => void }) {
  const m = useBudgetMutations()
  const busy = useIsMutating() > 0
  const [fields, setFields] = useState<Fields>({
    forExpense: c.forExpense,
    forIncome: c.forIncome,
    limit: c.limit > 0 ? String(c.limit).replace('.', ',') : '',
    synonyms: c.synonyms.join(', '),
  })
  const [error, setError] = useState('')
  const ref = useScrollIntoView<HTMLFormElement>()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = parseFields(fields)
    if ('error' in parsed) return setError(parsed.error)
    const change: CategoryChange = { row: c.row, name: c.name }
    if (fields.forExpense !== c.forExpense) change.forExpense = fields.forExpense
    if (fields.forIncome !== c.forIncome) change.forIncome = fields.forIncome
    if (fields.forExpense && parsed.limit !== c.limit) change.limit = parsed.limit
    if (!sameList(parsed.synonyms, c.synonyms)) change.synonyms = parsed.synonyms
    setError('')
    if (Object.keys(change).length === 2) return onClose()
    m.updateCategory.mutate(change, {
      onSuccess: () => { toast.success(`Категория ${c.name} сохранена`); onClose() },
      onError: (x) => setError(x.message),
    })
  }

  return (
    <form ref={ref} onSubmit={submit} className="space-y-3 border-t px-3 pt-3 pb-3">
      <CategoryFields id={`cat-${c.row}`} value={fields} onChange={setFields} />
      {error && <p className="text-destructive text-sm">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="icon" aria-label={`Удалить ${c.name}`} disabled={busy} onClick={onDelete} className="text-muted-foreground hover:text-destructive">
          <Trash2 />
        </Button>
        <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Отмена</Button>
        <Button type="submit" className="flex-1" disabled={busy}>{m.updateCategory.isPending ? 'Сохраняю…' : 'Сохранить'}</Button>
      </div>
    </form>
  )
}

function AddCategoryForm({ categories, onDone }: { categories: Category[]; onDone: () => void }) {
  const m = useBudgetMutations()
  const [name, setName] = useState('')
  const [fields, setFields] = useState<Fields>({ forExpense: true, forIncome: false, limit: '', synonyms: '' })
  const [error, setError] = useState('')
  const ref = useScrollIntoView<HTMLFormElement>()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const err = validateNewCategory(categories, name)
    if (err) return setError(err)
    const parsed = parseFields(fields)
    if ('error' in parsed) return setError(parsed.error)
    setError('')
    const clean = name.trim()
    m.addCategory.mutate(
      { name: clean, forExpense: fields.forExpense, forIncome: fields.forIncome, limit: fields.forExpense ? parsed.limit : 0, synonyms: parsed.synonyms },
      { onSuccess: () => { toast.success(`Категория ${clean} добавлена`); onDone() }, onError: (x) => setError(x.message) },
    )
  }

  return (
    <form ref={ref} onSubmit={submit} className="space-y-3 rounded-xl border p-4">
      <div className="space-y-2">
        <Label htmlFor="cat-new-name">Название</Label>
        <Input id="cat-new-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Например, Путешествия" />
      </div>
      <CategoryFields id="cat-new" value={fields} onChange={setFields} />
      {error && <p className="text-destructive text-sm">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onDone}>Отмена</Button>
        <Button type="submit" className="flex-1" disabled={m.addCategory.isPending}>{m.addCategory.isPending ? 'Сохраняю…' : 'Добавить'}</Button>
      </div>
    </form>
  )
}

function DeleteCategoryDialog({ category, onClose, onDeleted }: { category: Category | null; onClose: () => void; onDeleted: () => void }) {
  const { budget } = useBudget()
  const m = useBudgetMutations()
  const n = category && budget ? categoryOpsCount(budget, category.name) : 0
  const fail = (e: Error) => toast.error(e.message)

  const disable = () => {
    if (!category) return
    m.updateCategory.mutate({ row: category.row, name: category.name, enabled: false }, {
      onSuccess: () => toast.success(`${category.name}: выключена`),
      onError: fail,
    })
  }
  const remove = () => {
    if (!category) return
    m.deleteCategory.mutate(category, {
      onSuccess: () => { toast.success(`Категория ${category.name} удалена`); onDeleted() },
      onError: fail,
    })
  }

  return (
    <AlertDialog open={!!category} onOpenChange={(v) => { if (!v) onClose() }}>
      <AlertDialogContent>
        {category && n > 0 && (
          <>
            <AlertDialogTitle>Удалить нельзя</AlertDialogTitle>
            <AlertDialogDescription>
              В категории «{category.name}» {n} {plural(n)}.{' '}
              {category.enabled
                ? 'Выключите категорию: она пропадёт из форм, а операции и итоги по ней сохранятся.'
                : 'Категория уже выключена и в формах не показывается.'}
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>{category.enabled ? 'Отмена' : 'Понятно'}</AlertDialogCancel>
              {category.enabled && (
                <AlertDialogAction className={buttonVariants({ variant: 'default' })} onClick={disable}>Выключить</AlertDialogAction>
              )}
            </AlertDialogFooter>
          </>
        )}
        {category && n === 0 && (
          <>
            <AlertDialogTitle>Удалить категорию «{category.name}»?</AlertDialogTitle>
            <AlertDialogDescription>Операций в ней нет. Строка категории будет удалена из таблицы.</AlertDialogDescription>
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
