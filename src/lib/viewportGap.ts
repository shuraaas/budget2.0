const MAX_GAP = 80

let gap = 0

function isStandaloneIPhone() {
  const nav = navigator as Navigator & { standalone?: boolean }
  return /iPhone/.test(navigator.userAgent) && (nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches)
}

function measure() {
  const portrait = window.matchMedia('(orientation: portrait)').matches
  const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)
  const diff = Math.round(full - window.innerHeight)
  return diff > 0 && diff <= MAX_GAP ? diff : 0
}

export function viewportGap() {
  return gap
}

export function watchViewportGap() {
  if (!isStandaloneIPhone()) return () => {}
  const root = document.documentElement
  const update = () => {
    const next = measure()
    if (next === gap) return
    gap = next
    if (gap) root.style.setProperty('--vb', `${gap}px`)
    else root.style.removeProperty('--vb')
    window.dispatchEvent(new Event('viewportgap'))
  }
  update()
  const timers = [100, 300, 700, 1500].map((ms) => window.setTimeout(update, ms))
  const events = ['resize', 'orientationchange', 'pageshow', 'focusout'] as const
  events.forEach((e) => window.addEventListener(e, update))
  window.visualViewport?.addEventListener('resize', update)
  const onVisible = () => { if (document.visibilityState === 'visible') update() }
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    timers.forEach((t) => window.clearTimeout(t))
    events.forEach((e) => window.removeEventListener(e, update))
    window.visualViewport?.removeEventListener('resize', update)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
