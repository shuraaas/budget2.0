const SHEET = '[data-slot="sheet-content"]'
const NO_KEYBOARD = new Set(['checkbox', 'radio', 'range', 'color', 'file', 'image', 'button', 'submit', 'reset'])

export function isTextField(el: unknown): el is HTMLInputElement | HTMLTextAreaElement {
  return (el instanceof HTMLInputElement && !NO_KEYBOARD.has(el.type)) || el instanceof HTMLTextAreaElement
}

export function keepPageStillOnFocus() {
  const focus = HTMLElement.prototype.focus
  HTMLElement.prototype.focus = function (options?: FocusOptions) {
    focus.call(this, isTextField(this) && this.closest(SHEET) ? { ...options, preventScroll: true } : options)
  }

  document.addEventListener('blur', (e) => {
    const from = e.target
    if (!(from instanceof HTMLElement) || document.activeElement === from) return
    const sheet = from.closest<HTMLElement>(SHEET)
    if (!sheet) return
    const to = e.relatedTarget
    if (isTextField(to) && sheet.contains(to)) to.focus()
    else if (!to && isTextField(from)) sheet.focus({ preventScroll: true })
  }, true)
}

export function revealField(sheet: HTMLElement) {
  const field = document.activeElement
  if (!isTextField(field) || !sheet.contains(field)) return
  const box = sheet.getBoundingClientRect()
  const bar = sheet.querySelector('[data-submit-bar]')
  const top = box.top
  const bottom = box.bottom - (bar && !bar.contains(field) ? bar.getBoundingClientRect().height : 0)
  const rect = field.getBoundingClientRect()
  if (rect.top >= top && rect.bottom <= bottom) return
  sheet.scrollBy({ top: rect.top + rect.height / 2 - (top + bottom) / 2, behavior: 'smooth' })
}
