let locks = 0
let saved = 0

export function lockPage() {
  if (locks++ > 0) return
  saved = window.scrollY
  const s = document.body.style
  s.setProperty('position', 'fixed', 'important')
  s.setProperty('top', `-${saved}px`)
  s.setProperty('left', '0')
  s.setProperty('right', '0')
  s.setProperty('bottom', '0')
}

export function unlockPage() {
  if (locks === 0 || --locks > 0) return
  const s = document.body.style
  for (const p of ['position', 'top', 'left', 'right', 'bottom']) s.removeProperty(p)
  window.scrollTo({ top: saved, behavior: 'instant' })
}
