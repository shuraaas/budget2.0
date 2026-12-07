import { useCallback, useMemo } from 'react'
import { withHidden } from '@/lib/hidden'
import { useSpreadsheet } from '@/lib/spreadsheet'
import { settingsStore, useSettings } from '@/hooks/useSettings'

const EMPTY: string[] = []

export function useHiddenAccounts() {
  const { sheet } = useSpreadsheet()
  const id = sheet?.id ?? null
  const list = useSettings().hidden[id ?? ''] ?? EMPTY
  const hidden = useMemo(() => new Set(list), [list])

  const setHidden = useCallback((name: string, hide: boolean) => {
    if (!id) return
    settingsStore.update((s) => {
      const prev = s.hidden[id] ?? []
      const next = withHidden(prev, name, hide)
      if (next.length === prev.length && next.every((n, i) => n === prev[i])) return s
      const all = { ...s.hidden }
      if (next.length) all[id] = next
      else delete all[id]
      return { ...s, hidden: all }
    })
  }, [id])

  return { hidden, setHidden }
}
