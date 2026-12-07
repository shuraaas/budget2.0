import { parseHidden } from './hidden'

export interface Settings {
  version: 1
  spreadsheet: { id: string; name: string } | null
  hidden: Record<string, string[]>
  updatedAt: number
}

export interface SettingsIO {
  load(): string | null
  save(raw: string | null): void
}

export interface SettingsDrive {
  read(): Promise<unknown>
  write(s: Settings): Promise<void>
}

interface Local {
  settings: Settings
  dirty: boolean
  migrated: boolean
}

export const emptySettings = (): Settings => ({ version: 1, spreadsheet: null, hidden: {}, updatedAt: 0 })

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

export function parseSettings(x: unknown): Settings | null {
  if (!isObject(x) || x.version !== 1) return null
  const sp = x.spreadsheet
  const spreadsheet = isObject(sp) && typeof sp.id === 'string' && sp.id
    ? { id: sp.id, name: typeof sp.name === 'string' ? sp.name : '' }
    : null
  const hidden: Record<string, string[]> = {}
  if (isObject(x.hidden)) {
    for (const [id, list] of Object.entries(x.hidden)) {
      if (!Array.isArray(list)) continue
      const names = list.filter((n): n is string => typeof n === 'string' && n !== '')
      if (names.length) hidden[id] = names
    }
  }
  const updatedAt = typeof x.updatedAt === 'number' && Number.isFinite(x.updatedAt) ? x.updatedAt : 0
  return { version: 1, spreadsheet, hidden, updatedAt }
}

const LEGACY_SPREADSHEET = 'budget.spreadsheet'
const LEGACY_HIDDEN = 'budget.hidden.'

export function readLegacy(get: (key: string) => string | null, keys: string[]): Settings | null {
  const s = emptySettings()
  let found = false
  try {
    const sp: unknown = JSON.parse(get(LEGACY_SPREADSHEET) ?? 'null')
    if (isObject(sp) && typeof sp.id === 'string' && sp.id) {
      s.spreadsheet = { id: sp.id, name: typeof sp.name === 'string' ? sp.name : '' }
      found = true
    }
  } catch { /* пусто */ }
  for (const key of keys) {
    if (!key.startsWith(LEGACY_HIDDEN)) continue
    const names = parseHidden(get(key))
    if (!names.length) continue
    s.hidden[key.slice(LEGACY_HIDDEN.length)] = names
    found = true
  }
  if (!found) return null
  s.updatedAt = Date.now()
  return s
}

export const legacyKeys = (keys: string[]) => keys.filter((k) => k === LEGACY_SPREADSHEET || k.startsWith(LEGACY_HIDDEN))

export function mergeSettings(remote: Settings, local: Settings): Settings {
  const hidden: Record<string, string[]> = { ...remote.hidden }
  for (const [id, names] of Object.entries(local.hidden)) {
    hidden[id] = [...new Set([...(hidden[id] ?? []), ...names])]
  }
  return {
    version: 1,
    spreadsheet: remote.spreadsheet ?? local.spreadsheet,
    hidden,
    updatedAt: Math.max(Date.now(), remote.updatedAt + 1, local.updatedAt + 1),
  }
}

export function createSettingsStore(io: SettingsIO, legacy: () => Settings | null = () => null) {
  const listeners = new Set<() => void>()
  let local = load()

  function load(): Local {
    try {
      const raw = io.load()
      if (raw) {
        const v: unknown = JSON.parse(raw)
        if (isObject(v)) {
          const settings = parseSettings(v.settings)
          if (settings) return { settings, dirty: v.dirty === true, migrated: v.migrated === true }
        }
      }
    } catch { /* пусто */ }
    const old = legacy()
    const next = old ? { settings: old, dirty: true, migrated: true } : { settings: emptySettings(), dirty: false, migrated: false }
    if (old) io.save(JSON.stringify(next))
    return next
  }

  function set(next: Local) {
    local = next
    io.save(JSON.stringify(next))
    listeners.forEach((fn) => fn())
  }

  return {
    get: () => local.settings,
    isDirty: () => local.dirty,
    isMigrated: () => local.migrated,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    update(fn: (s: Settings) => Settings) {
      const prev = local.settings
      const changed = fn(prev)
      if (changed === prev) return
      set({ ...local, settings: { ...changed, updatedAt: Math.max(Date.now(), prev.updatedAt + 1) }, dirty: true })
    },
    replace(settings: Settings, dirty: boolean) {
      set({ settings, dirty, migrated: false })
    },
    applyRemote(settings: Settings) {
      if (local.dirty) return
      set({ settings, dirty: false, migrated: false })
    },
    markClean(updatedAt: number) {
      if (local.settings.updatedAt !== updatedAt) return
      set({ ...local, dirty: false, migrated: false })
    },
    reset() {
      local = { settings: emptySettings(), dirty: false, migrated: false }
      io.save(null)
      listeners.forEach((fn) => fn())
    },
  }
}

export type SettingsStore = ReturnType<typeof createSettingsStore>

async function push(store: SettingsStore, drive: SettingsDrive) {
  const s = store.get()
  await drive.write(s)
  store.markClean(s.updatedAt)
}

export async function syncSettings(store: SettingsStore, drive: SettingsDrive): Promise<void> {
  if (store.isMigrated()) {
    const remote = parseSettings(await drive.read())
    if (remote) store.replace(mergeSettings(remote, store.get()), true)
    return push(store, drive)
  }
  if (store.isDirty()) return push(store, drive)
  const remote = parseSettings(await drive.read())
  if (remote) store.applyRemote(remote)
  else if (store.get().updatedAt > 0) await push(store, drive)
}
