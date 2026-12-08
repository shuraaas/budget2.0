import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useBudget, useSyncing } from '@/hooks/useBudget'
import { useCanWrite, useSending } from '@/hooks/useOutbox'

const TRIGGER = 64
const MAX = 110

export function PullToRefresh() {
  const { refetch, isFetching } = useBudget()
  const writing = useSyncing()
  const sending = useSending()
  const canWrite = useCanWrite()
  const [pull, setPull] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const blocked = isFetching || writing || sending || !canWrite
  const latest = useRef({ blocked, refetch })
  useEffect(() => {
    latest.current = { blocked, refetch }
  })

  useEffect(() => {
    let state: 'idle' | 'pending' | 'pull' = 'idle'
    let startX = 0
    let startY = 0
    let current = 0

    const onStart = (e: TouchEvent) => {
      state = 'idle'
      if (e.touches.length !== 1 || window.scrollY > 0) return
      if (document.body.hasAttribute('data-scroll-locked')) return
      if ((e.target as Element | null)?.closest?.('[role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]')) return
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
      current = 0
      state = 'pending'
    }

    const onMove = (e: TouchEvent) => {
      if (state === 'idle') return
      const t = e.touches[0]
      const dx = t.clientX - startX
      const dy = t.clientY - startY
      if (state === 'pending') {
        if (dy < 0 || window.scrollY > 0 || (Math.abs(dx) > 10 && Math.abs(dx) > dy)) {
          state = 'idle'
          return
        }
        if (dy < 6) return
        state = 'pull'
        startY = t.clientY
        setDragging(true)
      }
      if (e.cancelable) e.preventDefault()
      const d = Math.max(0, t.clientY - startY)
      current = Math.min(MAX, d * 0.5)
      setPull(current)
    }

    const onEnd = () => {
      if (state !== 'pull') {
        state = 'idle'
        return
      }
      state = 'idle'
      setDragging(false)
      setPull(0)
      if (current >= TRIGGER && !latest.current.blocked) {
        setRefreshing(true)
        void latest.current.refetch().finally(() => setRefreshing(false))
      }
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  const visible = pull > 0 || refreshing
  const ready = pull >= TRIGGER
  const offset = pull > 0 ? pull : refreshing ? TRIGGER * 0.75 : 0

  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center',
        !dragging && 'transition-[transform,opacity] duration-200 ease-out',
      )}
      style={{
        transform: `translateY(calc(env(safe-area-inset-top) + ${offset - 40}px))`,
        opacity: visible ? Math.min(1, Math.max(pull / TRIGGER, refreshing ? 1 : 0)) : 0,
      }}
    >
      <div className={cn('bg-background grid size-10 place-items-center rounded-full border shadow-md', ready && 'text-primary')}>
        <RefreshCw
          className={cn('size-5', refreshing && pull === 0 && 'animate-spin')}
          style={pull > 0 ? { transform: `rotate(${pull * 3}deg)` } : undefined}
        />
      </div>
    </div>
  )
}
