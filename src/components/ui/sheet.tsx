/**
 * Sheet (shadcn) на Radix Dialog. На телефоне выезжает снизу, на широком экране — по центру.
 */
import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { viewportGap } from '@/lib/viewportGap'
import { lockPage, unlockPage } from '@/lib/pageLock'
import { revealField } from '@/lib/sheetFocus'

const Sheet = DialogPrimitive.Root
const SheetTrigger = DialogPrimitive.Trigger
const SheetClose = DialogPrimitive.Close

function useSwipeToClose(node: HTMLDivElement | null, closeRef: React.RefObject<HTMLButtonElement | null>) {
  React.useEffect(() => {
    if (!node) return
    const el = node
    const mobile = window.matchMedia('(max-width: 639.98px)')
    let state: 'idle' | 'pending' | 'drag' = 'idle'
    let fromHandle = false
    let startX = 0
    let startY = 0
    let lastY = 0
    let lastT = 0
    let speed = 0
    let offset = 0

    const place = (y: number, animate: boolean) => {
      el.style.transition = animate ? 'transform 200ms ease-out, bottom 250ms ease-out, max-height 250ms ease-out' : 'none'
      el.style.transform = y > 0 ? `translate3d(0, ${y}px, 0)` : ''
    }

    const onStart = (e: TouchEvent) => {
      state = 'idle'
      if (!mobile.matches || e.touches.length !== 1) return
      const t = e.touches[0]
      fromHandle = !!(e.target as Element | null)?.closest?.('[data-sheet-handle]')
      if (!fromHandle && el.scrollTop > 0) return
      startX = t.clientX
      startY = lastY = t.clientY
      lastT = e.timeStamp
      speed = 0
      offset = 0
      state = 'pending'
    }

    const onMove = (e: TouchEvent) => {
      if (state === 'idle') return
      const t = e.touches[0]
      const dx = t.clientX - startX
      const dy = t.clientY - startY
      if (state === 'pending') {
        if (dy < 0 || (Math.abs(dx) > 10 && Math.abs(dx) > dy) || (!fromHandle && el.scrollTop > 0)) {
          state = 'idle'
          return
        }
        if (e.cancelable) e.preventDefault()
        if (dy < 8) return
        state = 'drag'
        startY = lastY = t.clientY
        lastT = e.timeStamp
      }
      if (e.cancelable) e.preventDefault()
      offset = Math.max(0, t.clientY - startY)
      const dt = e.timeStamp - lastT
      if (dt > 0) speed = (t.clientY - lastY) / dt
      lastY = t.clientY
      lastT = e.timeStamp
      place(offset, false)
    }

    const onEnd = () => {
      const dragged = state === 'drag'
      state = 'idle'
      if (!dragged) return
      if (offset > el.offsetHeight * 0.25 || (speed > 0.5 && offset > 24)) {
        el.style.transition = ''
        closeRef.current?.click()
        requestAnimationFrame(() => {
          if (el.isConnected && el.dataset.state === 'open') place(0, true)
        })
      } else {
        place(0, true)
      }
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [node, closeRef])
}

function useFitVisualViewport(node: HTMLDivElement | null) {
  React.useEffect(() => {
    const vv = window.visualViewport
    if (!node || !vv) return
    const el = node
    const mobile = window.matchMedia('(max-width: 639.98px)')
    let timer = 0
    const settle = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (vv.offsetTop > 1 && vv.scale === 1) window.scrollTo({ top: window.scrollY, behavior: 'instant' })
        revealField(el)
      }, 300)
    }
    const update = () => {
      settle()
      if (!mobile.matches) {
        el.style.removeProperty('--sheet-bottom')
        el.style.removeProperty('--sheet-vh')
        el.style.removeProperty('--sheet-safe')
        return
      }
      const bottom = Math.round(window.innerHeight - vv.height)
      el.style.setProperty('--sheet-bottom', `${bottom > 0 ? bottom + viewportGap() : 0}px`)
      el.style.setProperty('--sheet-vh', `${Math.round(vv.height)}px`)
      if (bottom > 0) el.style.setProperty('--sheet-safe', '0px')
      else el.style.removeProperty('--sheet-safe')
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    mobile.addEventListener('change', update)
    window.addEventListener('viewportgap', update)
    el.addEventListener('focusin', settle)
    return () => {
      window.clearTimeout(timer)
      el.removeEventListener('focusin', settle)
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      mobile.removeEventListener('change', update)
      window.removeEventListener('viewportgap', update)
    }
  }, [node])
}

function SheetContent({ className, children, ref, full = false, ...props }: React.ComponentProps<typeof DialogPrimitive.Content> & { full?: boolean }) {
  const [node, setNode] = React.useState<HTMLDivElement | null>(null)
  const closeRef = React.useRef<HTMLButtonElement>(null)
  useSwipeToClose(node, closeRef)
  useFitVisualViewport(node)
  React.useEffect(() => {
    if (!node) return
    lockPage()
    return unlockPage
  }, [node])
  const setRef = React.useCallback(
    (n: HTMLDivElement | null) => {
      setNode(n)
      if (typeof ref === 'function') ref(n)
      else if (ref) ref.current = n
    },
    [ref],
  )
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50" />
      <DialogPrimitive.Content
        ref={setRef}
        data-slot="sheet-content"
        className={cn(
          'bg-background fixed z-50 flex flex-col gap-4 shadow-lg outline-none transition-[bottom,max-height] duration-250 ease-out',
          'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=open]:duration-300',
          // мобильный: снизу
          'inset-x-0 bottom-[max(calc(var(--sheet-bottom,0px)-var(--vb,0px)),calc(var(--vb-shift,0px)*-1))] rounded-t-2xl border-t pb-[max(var(--sheet-safe,env(safe-area-inset-bottom)),1rem)] data-[state=closed]:slide-out-to-bottom',
          full
            ? 'max-sm:top-[calc(env(safe-area-inset-top)+0.5rem)] max-sm:shadow-[0_50vh_0_0_var(--background)] data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-8'
            : 'max-h-[calc(var(--sheet-vh,100dvh)*0.92)] data-[state=open]:slide-in-from-bottom',
          // десктоп: по центру
          'sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:pb-6 sm:data-[state=closed]:slide-out-to-bottom-0 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:zoom-in-95',
          className,
        )}
        {...props}
      >
        <div data-sheet-handle className="-mb-2 flex shrink-0 touch-none justify-center pt-2 pb-2 sm:hidden">
          <div className="h-1.5 w-10 rounded-full bg-muted" />
        </div>
        {children}
        <DialogPrimitive.Close ref={closeRef} className="absolute top-3 right-3 rounded-full p-2 opacity-70 transition-opacity hover:opacity-100 focus:outline-hidden">
          <XIcon className="size-5" />
          <span className="sr-only">Закрыть</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="sheet-header" className={cn('flex flex-col gap-1 px-5', className)} {...props} />
}
function SheetTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="sheet-title" className={cn('text-lg font-semibold', className)} {...props} />
}
function SheetDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description data-slot="sheet-description" className={cn('text-muted-foreground text-sm', className)} {...props} />
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetDescription }
