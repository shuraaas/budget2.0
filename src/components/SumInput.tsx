import { useRef } from 'react'
import { Plus } from 'lucide-react'
import { money, parseAmount, sanitizeAmount } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function SumInput({ value, onChange, currency, invalid, autoFocus }: {
  value: string
  onChange: (v: string) => void
  currency: string
  invalid?: boolean
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  const total = value.includes('+') ? parseAmount(value) : null

  const addTerm = () => {
    onChange(sanitizeAmount(value + '+', true))
    ref.current?.focus()
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <Input
          ref={ref}
          autoFocus={autoFocus}
          inputMode="decimal"
          placeholder="0"
          value={value}
          onChange={(e) => onChange(sanitizeAmount(e.target.value, true))}
          aria-invalid={invalid}
          className="h-14 text-3xl font-semibold tabular"
        />
        <span className="text-muted-foreground text-2xl">{currency}</span>
        <Button
          type="button"
          variant="outline"
          aria-label="Прибавить ещё сумму"
          className="size-14 shrink-0"
          onPointerDown={(e) => e.preventDefault()}
          onClick={addTerm}
        >
          <Plus className="size-6" />
        </Button>
      </div>
      {total !== null && <p className="text-muted-foreground tabular px-1 text-sm">= {money(total, currency)}</p>}
    </div>
  )
}
