import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { del, get, set } from 'idb-keyval'

export const PERSIST_MAX_AGE = 30 * 24 * 60 * 60 * 1000

export const persister = createAsyncStoragePersister({
  key: 'budget.cache',
  storage: {
    getItem: async (key) => (await get<string>(key)) ?? null,
    setItem: (key, value: string) => set(key, value),
    removeItem: (key) => del(key),
  },
})
