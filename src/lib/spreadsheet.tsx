/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from './auth'
import { SHEETS } from './config'
import { type PickedFile, pickSpreadsheet } from './picker'
import { inspectSpreadsheet, setSpreadsheetId } from './sheets'
import { settingsStore } from '@/hooks/useSettings'

const current = () => settingsStore.get().spreadsheet

setSpreadsheetId(current()?.id ?? '')
settingsStore.subscribe(() => setSpreadsheetId(current()?.id ?? ''))

interface SpreadsheetState {
  sheet: PickedFile | null
  choosing: boolean
  error: string | null
  choose: () => Promise<string | null>
}

const SpreadsheetContext = createContext<SpreadsheetState | null>(null)

export function SpreadsheetProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const qc = useQueryClient()
  const sheet = useSyncExternalStore(settingsStore.subscribe, current)
  const [choosing, setChoosing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const choose = useCallback(async () => {
    if (!token) return null
    setError(null)
    setChoosing(true)
    try {
      const picked = await pickSpreadsheet(token)
      if (!picked) return null
      const info = await inspectSpreadsheet(picked.id)
      if (info.missing.length) {
        const msg = `В таблице «${info.title}» нет листов: ${info.missing.join(', ')}. Нужна таблица бюджета с листами ${Object.values(SHEETS).join(', ')}.`
        setError(msg)
        return msg
      }
      const next = { id: picked.id, name: info.title }
      qc.removeQueries({ queryKey: ['budget'] })
      settingsStore.update((s) => ({ ...s, spreadsheet: next }))
      return null
    } catch (e) {
      const msg = (e as Error).message
      setError(msg)
      return msg
    } finally {
      setChoosing(false)
    }
  }, [token, qc])

  const value = useMemo(() => ({ sheet, choosing, error, choose }), [sheet, choosing, error, choose])
  return <SpreadsheetContext.Provider value={value}>{children}</SpreadsheetContext.Provider>
}

export function useSpreadsheet() {
  const ctx = useContext(SpreadsheetContext)
  if (!ctx) throw new Error('useSpreadsheet вне SpreadsheetProvider')
  return ctx
}

export const spreadsheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`
