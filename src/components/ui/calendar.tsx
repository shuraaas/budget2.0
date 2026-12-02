import * as React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DayPicker } from 'react-day-picker'
import { ru } from 'react-day-picker/locale'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'

function Calendar({ className, classNames, showOutsideDays = true, ...props }: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      locale={ru}
      weekStartsOn={1}
      showOutsideDays={showOutsideDays}
      className={cn('[--cell-size:2.5rem]', className)}
      classNames={{
        months: 'relative flex flex-col',
        month: 'flex w-full flex-col gap-2',
        nav: 'absolute inset-x-0 top-0 flex items-center justify-between',
        button_previous: cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-(--cell-size) rounded-full'),
        button_next: cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-(--cell-size) rounded-full'),
        month_caption: 'flex h-(--cell-size) items-center justify-center px-(--cell-size)',
        caption_label: 'text-sm font-semibold capitalize',
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday: 'text-muted-foreground w-(--cell-size) text-xs font-normal capitalize select-none',
        week: 'mt-1 flex w-full',
        day: 'group/day size-(--cell-size) p-0 text-center select-none',
        day_button: cn(
          'size-(--cell-size) rounded-full text-sm tabular-nums transition-colors outline-none',
          'hover:bg-accent focus-visible:ring-ring/50 focus-visible:ring-[3px]',
          'group-data-[selected=true]/day:bg-primary group-data-[selected=true]/day:text-primary-foreground group-data-[selected=true]/day:font-semibold',
        ),
        today: 'text-primary [&>button]:font-semibold',
        outside: 'text-muted-foreground/50',
        disabled: 'text-muted-foreground/40 [&>button]:pointer-events-none',
        hidden: 'invisible',
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: c }) =>
          orientation === 'left' ? <ChevronLeft className={cn('size-4', c)} /> : <ChevronRight className={cn('size-4', c)} />,
      }}
      {...props}
    />
  )
}

export { Calendar }
