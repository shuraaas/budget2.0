import { describe, expect, it, vi } from 'vitest'
import { createSettingsStore, parseSettings, readLegacy, syncSettings, type Settings, type SettingsIO } from './settings'

const memoryIO = (initial: string | null = null): SettingsIO & { raw: string | null } => {
  const io = {
    raw: initial,
    load: () => io.raw,
    save: (raw: string | null) => { io.raw = raw },
  }
  return io
}

const remote = (over: Partial<Settings> = {}): Settings => ({
  version: 1, spreadsheet: { id: 'r', name: 'Remote' }, hidden: { r: ['A'] }, updatedAt: 500, ...over,
})

const fakeDrive = (file: unknown = null) => {
  const drive = {
    file,
    read: vi.fn(async () => drive.file),
    write: vi.fn(async (s: Settings) => { drive.file = s }),
  }
  return drive
}

describe('parseSettings', () => {
  it('accepts a valid file', () => {
    expect(parseSettings(remote())).toEqual(remote())
  })

  it('drops garbage', () => {
    expect(parseSettings(null)).toBeNull()
    expect(parseSettings('x')).toBeNull()
    expect(parseSettings({ version: 2 })).toBeNull()
    expect(parseSettings({ version: 1, spreadsheet: { id: 5 }, hidden: { a: ['X', 1, ''], b: 'no' }, updatedAt: 'z' })).toEqual({
      version: 1, spreadsheet: null, hidden: { a: ['X'] }, updatedAt: 0,
    })
  })
})

describe('readLegacy', () => {
  it('collects the spreadsheet and hidden accounts from old keys', () => {
    const data: Record<string, string> = {
      'budget.spreadsheet': '{"id":"s1","name":"Бюджет"}',
      'budget.hidden.s1': '["Альфа"]',
      'budget.hidden.s2': '[]',
      'budget.other': 'x',
    }
    const s = readLegacy((k) => data[k] ?? null, Object.keys(data))
    expect(s?.spreadsheet).toEqual({ id: 's1', name: 'Бюджет' })
    expect(s?.hidden).toEqual({ s1: ['Альфа'] })
  })

  it('returns null when there is nothing to migrate', () => {
    expect(readLegacy(() => null, ['budget.other'])).toBeNull()
  })
})

describe('createSettingsStore', () => {
  it('marks local changes dirty and persists them', () => {
    const io = memoryIO()
    const store = createSettingsStore(io)
    const fn = vi.fn()
    store.subscribe(fn)
    store.update((s) => ({ ...s, hidden: { x: ['A'] } }))
    expect(store.isDirty()).toBe(true)
    expect(store.get().hidden).toEqual({ x: ['A'] })
    expect(fn).toHaveBeenCalled()
    expect(createSettingsStore(io).get().hidden).toEqual({ x: ['A'] })
  })

  it('keeps dirty when the local copy changed after the write started', () => {
    const store = createSettingsStore(memoryIO())
    store.update((s) => ({ ...s, hidden: { x: ['A'] } }))
    const written = store.get().updatedAt
    store.update((s) => ({ ...s, hidden: { x: ['B'] } }))
    store.markClean(written)
    expect(store.isDirty()).toBe(true)
    store.markClean(store.get().updatedAt)
    expect(store.isDirty()).toBe(false)
  })

  it('reset forgets everything', () => {
    const io = memoryIO()
    const store = createSettingsStore(io)
    store.update((s) => ({ ...s, hidden: { x: ['A'] } }))
    store.reset()
    expect(store.get().hidden).toEqual({})
    expect(store.isDirty()).toBe(false)
    expect(io.raw).toBeNull()
  })
})

describe('syncSettings', () => {
  it('writes dirty local settings without reading', async () => {
    const store = createSettingsStore(memoryIO())
    store.update((s) => ({ ...s, hidden: { x: ['A'] } }))
    const drive = fakeDrive(remote())
    await syncSettings(store, drive)
    expect(drive.read).not.toHaveBeenCalled()
    expect(drive.write).toHaveBeenCalledWith(store.get())
    expect(store.isDirty()).toBe(false)
  })

  it('takes the remote file when nothing changed locally', async () => {
    const store = createSettingsStore(memoryIO())
    await syncSettings(store, fakeDrive(remote()))
    expect(store.get()).toEqual(remote())
    expect(store.isDirty()).toBe(false)
  })

  it('merges migrated settings with an existing remote file', async () => {
    const store = createSettingsStore(memoryIO(), () => ({
      version: 1, spreadsheet: { id: 'l', name: 'Local' }, hidden: { r: ['B'], l: ['C'] }, updatedAt: 100,
    }))
    const drive = fakeDrive(remote())
    await syncSettings(store, drive)
    expect(store.get().spreadsheet).toEqual({ id: 'r', name: 'Remote' })
    expect(store.get().hidden).toEqual({ r: ['A', 'B'], l: ['C'] })
    expect(drive.write).toHaveBeenCalledWith(store.get())
    expect(store.isDirty()).toBe(false)
  })

  it('uploads migrated settings when there is no remote file', async () => {
    const store = createSettingsStore(memoryIO(), () => ({
      version: 1, spreadsheet: { id: 'l', name: 'Local' }, hidden: {}, updatedAt: 100,
    }))
    const drive = fakeDrive(null)
    await syncSettings(store, drive)
    expect(drive.write).toHaveBeenCalledWith(store.get())
    expect(store.get().spreadsheet?.id).toBe('l')
  })

  it('writes nothing for an untouched device without a remote file', async () => {
    const store = createSettingsStore(memoryIO())
    const drive = fakeDrive(null)
    await syncSettings(store, drive)
    expect(drive.write).not.toHaveBeenCalled()
  })

  it('stays dirty when the write fails', async () => {
    const store = createSettingsStore(memoryIO())
    store.update((s) => ({ ...s, hidden: { x: ['A'] } }))
    const drive = fakeDrive()
    drive.write.mockRejectedValueOnce(new Error('offline'))
    await expect(syncSettings(store, drive)).rejects.toThrow('offline')
    expect(store.isDirty()).toBe(true)
  })
})
