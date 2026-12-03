/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from './auth'
import { SHEETS } from './config'
import { type PickedFile, pickSpreadsheet } from './picker'
import { inspectSpreadsheet, setSpreadsheetId } from './sheets'

const STORAGE_KEY = 'budget.spreadsheet'

function readStored(): PickedFile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as PickedFile
    return typeof s.id === 'string' && s.id ? s : null
  } catch {
    return null
  }
}

function writeStored(s: PickedFile | null) {
  try {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* приватный режим */ }
}

setSpreadsheetId(readStored()?.id ?? '')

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
  const [sheet, setSheet] = useState<PickedFile | null>(readStored)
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
      writeStored(next)
      setSpreadsheetId(next.id)
      qc.removeQueries({ queryKey: ['budget'] })
      setSheet(next)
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
