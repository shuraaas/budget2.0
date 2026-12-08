/* Небольшие компоненты shadcn: Badge, Progress, Skeleton, Toaster */
import * as React from 'react'
import * as ProgressPrimitive from '@radix-ui/react-progress'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { cn } from '@/lib/utils'

function Badge({ className, variant = 'secondary', ...props }: React.ComponentProps<'span'> & { variant?: 'secondary' | 'outline' | 'destructive' }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        variant === 'secondary' && 'bg-secondary text-secondary-foreground border-transparent',
        variant === 'outline' && 'text-foreground',
        variant === 'destructive' && 'bg-destructive text-white border-transparent',
        className,
      )}
      {...props}
    />
  )
}

function Progress({ className, value, indicatorClassName, ...props }: React.ComponentProps<typeof ProgressPrimitive.Root> & { indicatorClassName?: string }) {
  return (
    <ProgressPrimitive.Root data-slot="progress" className={cn('bg-primary/15 relative h-2 w-full overflow-hidden rounded-full', className)} {...props}>
      <ProgressPrimitive.Indicator
        className={cn('bg-primary h-full w-full flex-1 transition-all', indicatorClassName)}
        style={{ transform: `translateX(-${100 - Math.min(100, Math.max(0, value ?? 0))}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="skeleton" className={cn('bg-accent animate-pulse rounded-md', className)} {...props} />
}

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="top-center"
      theme="system"
      className="toaster group"
      offset={{ top: 'calc(env(safe-area-inset-top) + 24px)' }}
      mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 8px)' }}
      style={{ '--normal-bg': 'var(--popover)', '--normal-text': 'var(--popover-foreground)', '--normal-border': 'var(--border)' } as React.CSSProperties}
      {...props}
    />
  )
}

export { Badge, Progress, Skeleton, Toaster }
