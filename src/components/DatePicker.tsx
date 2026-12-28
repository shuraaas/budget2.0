import { useState } from 'react'
import { CalendarDays, ChevronDown } from 'lucide-react'
import { formatDay, isoToYMD, ymdToIso, ymdToSerial } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const toDate = (iso: string) => {
  const d = isoToYMD(iso)
  return d ? new Date(d.y, d.m - 1, d.d) : undefined
}
const fromDate = (dt: Date) => ymdToIso({ y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() })

export function DatePicker({ value, onChange, align = 'start', className }: { value: string; onChange: (iso: string) => void; align?: 'start' | 'center' | 'end'; className?: string }) {
  const [open, setOpen] = useState(false)
  const [today, setToday] = useState(() => new Date())
  const selected = toDate(value)
  const ymd = isoToYMD(value)
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  const pick = (dt: Date) => { onChange(fromDate(dt)); setOpen(false) }
  const isSame = (dt: Date) => value === fromDate(dt)

  return (
    <Popover open={open} onOpenChange={(v) => { if (v) setToday(new Date()); setOpen(v) }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className={cn('h-10 w-full justify-between px-3 text-base font-normal', className)}>
          <span className="flex min-w-0 items-center gap-2">
            <CalendarDays className="text-muted-foreground" />
            <span className="truncate">{ymd ? formatDay(ymdToSerial(ymd)) : 'Выберите дату'}</span>
          </span>
          <ChevronDown className={cn('text-muted-foreground transition-transform', open && 'rotate-180')} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-auto">
        <div className="mb-2 flex gap-2">
          {[{ label: 'Сегодня', date: today }, { label: 'Вчера', date: yesterday }].map(({ label, date }) => (
            <Button
              key={label}
              type="button"
              size="sm"
              variant={isSame(date) ? 'default' : 'secondary'}
              className="flex-1 rounded-full"
              onClick={() => pick(date)}
            >
              {label}
            </Button>
          ))}
        </div>
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected ?? today}
          onSelect={(dt) => dt && pick(dt)}
          required
        />
      </PopoverContent>
    </Popover>
  )
}
