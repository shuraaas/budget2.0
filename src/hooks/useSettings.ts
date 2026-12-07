import { useEffect, useSyncExternalStore } from 'react'
import { onlineManager } from '@tanstack/react-query'
import { useAuth } from '@/lib/auth'
import { driveSettings, forgetDriveFile } from '@/lib/drive'
import { createSettingsStore, legacyKeys, readLegacy, syncSettings } from '@/lib/settings'
import { AuthError, NetworkError } from '@/lib/sheets'

const STORAGE_KEY = 'budget.settings'

function storageKeys(): string[] {
  try {
    return Object.keys(localStorage)
  } catch {
    return []
  }
}

function migrateLegacy() {
  const keys = legacyKeys(storageKeys())
  const s = readLegacy((k) => localStorage.getItem(k), keys)
  if (s) keys.forEach((k) => localStorage.removeItem(k))
  return s
}

export const settingsStore = createSettingsStore(
  {
    load: () => {
      try {
        return localStorage.getItem(STORAGE_KEY)
      } catch {
        return null
      }
    },
    save: (raw) => {
      try {
        if (raw) localStorage.setItem(STORAGE_KEY, raw)
        else localStorage.removeItem(STORAGE_KEY)
      } catch { /* приватный режим */ }
    },
  },
  () => {
    try {
      return migrateLegacy()
    } catch {
      return null
    }
  },
)

let loaded = false
const loadedListeners = new Set<() => void>()
function setLoaded() {
  if (loaded) return
  loaded = true
  loadedListeners.forEach((fn) => fn())
}

let running: Promise<void> | null = null
let again = false

export function runSettingsSync(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      try {
        await syncSettings(settingsStore, driveSettings)
      } catch (e) {
        if (!(e instanceof NetworkError || e instanceof AuthError)) console.warn('Настройки в Drive:', e)
        break
      }
    } while (again)
  })().finally(() => {
    running = null
    setLoaded()
  })
  return running
}

export function resetSettings() {
  settingsStore.reset()
  forgetDriveFile()
  loaded = false
  loadedListeners.forEach((fn) => fn())
}

export function useSettings() {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get)
}

export function useSettingsLoaded() {
  return useSyncExternalStore((fn) => {
    loadedListeners.add(fn)
    return () => { loadedListeners.delete(fn) }
  }, () => loaded)
}

export function useSettingsSync() {
  const { token } = useAuth()

  useEffect(() => {
    if (token) void runSettingsSync()
  }, [token])

  useEffect(() => {
    if (!token) return
    let timer = 0
    const schedule = () => {
      window.clearTimeout(timer)
      if (settingsStore.isDirty()) timer = window.setTimeout(() => void runSettingsSync(), 800)
    }
    const offStore = settingsStore.subscribe(schedule)
    const offOnline = onlineManager.subscribe((online) => { if (online) void runSettingsSync() })
    const onVisible = () => { if (document.visibilityState === 'visible') void runSettingsSync() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      offStore()
      offOnline()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [token])
}
