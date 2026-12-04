import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { hiddenKey, parseHidden, withHidden } from '@/lib/hidden'
import { useSpreadsheet } from '@/lib/spreadsheet'

const listeners = new Set<() => void>()

function subscribe(fn: () => void) {
  listeners.add(fn)
  window.addEventListener('storage', fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', fn)
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, names: string[]): boolean {
  try {
    if (names.length) localStorage.setItem(key, JSON.stringify(names))
    else localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function useHiddenAccounts() {
  const { sheet } = useSpreadsheet()
  const key = sheet ? hiddenKey(sheet.id) : null
  const raw = useSyncExternalStore(subscribe, () => (key ? read(key) : null))
  const hidden = useMemo(() => new Set(parseHidden(raw)), [raw])

  const setHidden = useCallback((name: string, hide: boolean) => {
    if (!key) return
    if (write(key, withHidden(parseHidden(read(key)), name, hide))) listeners.forEach((fn) => fn())
  }, [key])

  return { hidden, setHidden }
}
