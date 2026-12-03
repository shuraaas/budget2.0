import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Switch({ checked, disabled, loading = false, onChange, label, title }: {
  checked: boolean
  disabled?: boolean
  loading?: boolean
  onChange: () => void
  label: string
  title?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-busy={loading || undefined}
      title={title}
      disabled={disabled || loading}
      onClick={onChange}
      className={cn(
        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed',
        !loading && 'disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-input',
      )}
    >
      <span className={cn('bg-background grid size-5 place-items-center rounded-full shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')}>
        {loading && <Loader2 aria-hidden className="text-primary size-3.5 animate-spin" />}
      </span>
    </button>
  )
}
