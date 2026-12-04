import type { Account } from './budget'

export const hiddenKey = (spreadsheetId: string) => `budget.hidden.${spreadsheetId}`

export function parseHidden(raw: string | null): string[] {
  if (!raw) return []
  try {
    const v: unknown = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []
  } catch {
    return []
  }
}

export function withHidden(list: string[], name: string, hide: boolean): string[] {
  if (hide) return list.includes(name) ? list : [...list, name]
  return list.filter((n) => n !== name)
}

export const isHidden = (a: Pick<Account, 'name' | 'enabled'>, hidden: ReadonlySet<string>) => !a.enabled && hidden.has(a.name)
