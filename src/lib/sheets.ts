/**
 * Тонкий клиент Google Sheets API v4. Запросы идут из браузера напрямую в Google
 * с OAuth-токеном пользователя — своего сервера нет.
 */
import { SHEETS } from './config'
import type { Cell, Row } from './budget'

const BASE = 'https://sheets.googleapis.com/v4/spreadsheets'

export class AuthError extends Error {}
export class NetworkError extends Error {}

type TokenSource = () => Promise<string | null>
let getToken: TokenSource = async () => null
let renewToken: TokenSource = async () => null

let spreadsheetId = ''

export function setAuthHandlers(token: TokenSource, renew: TokenSource) {
  getToken = token
  renewToken = renew
}

export function setSpreadsheetId(id: string) {
  if (id !== spreadsheetId) sheetIds = null
  spreadsheetId = id
}

async function send(url: string, init: RequestInit, token: string): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
    })
  } catch {
    throw new NetworkError('Нет связи с Google')
  }
}

async function call<T>(url: string, init: RequestInit, sheetHint: boolean): Promise<T> {
  const token = await getToken()
  if (!token) throw new AuthError('Нужно войти')
  let res = await send(url, init, token)
  if (res.status === 401) {
    const fresh = await renewToken()
    if (!fresh) throw new AuthError('Сессия истекла, войдите снова')
    res = await send(url, init, fresh)
    if (res.status === 401) throw new AuthError('Сессия истекла, войдите снова')
  }
  if (!res.ok) {
    let msg = `Ошибка ${res.status}`
    try {
      msg = ((await res.json()) as { error?: { message?: string } }).error?.message ?? msg
    } catch { /* пусто */ }
    if (sheetHint && (res.status === 403 || res.status === 404)) msg = `Нет доступа к таблице. Выберите её заново в настройках. ${msg}`
    throw new Error(msg)
  }
  return res.json() as Promise<T>
}

const api = <T>(url: string, init: RequestInit = {}) => call<T>(url, init, true)

export const googleApi = <T>(url: string, init: RequestInit = {}) => call<T>(url, init, false)

function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!spreadsheetId) throw new Error('Таблица не выбрана')
  return api<T>(`${BASE}/${spreadsheetId}${path}`, init)
}

export async function inspectSpreadsheet(id: string): Promise<{ title: string; missing: string[] }> {
  const meta = await api<{ properties: { title: string }; sheets: { properties: { title: string } }[] }>(
    `${BASE}/${id}?fields=${encodeURIComponent('properties.title,sheets.properties.title')}`,
  )
  const titles = new Set(meta.sheets.map((s) => s.properties.title))
  return { title: meta.properties.title, missing: Object.values(SHEETS).filter((t) => !titles.has(t)) }
}

const q = (sheet: string) => `'${sheet.replace(/'/g, "''")}'`
const enc = encodeURIComponent

export interface RawData {
  accounts: Row[]
  categories: Row[]
  expenses: Row[]
  incomes: Row[]
}

/** Все четыре листа одним запросом. Числа и даты — «как есть» (серийные числа). */
export async function fetchAll(): Promise<RawData> {
  const ranges = [
    `${q(SHEETS.accounts)}!A2:L`,
    `${q(SHEETS.categories)}!A2:G`,
    `${q(SHEETS.expenses)}!A2:J`,
    `${q(SHEETS.incomes)}!A2:I`,
  ]
  const params = ranges.map((r) => `ranges=${enc(r)}`).join('&')
  const data = await request<{ valueRanges: { values?: Row[] }[] }>(
    `/values:batchGet?${params}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  )
  const [accounts, categories, expenses, incomes] = data.valueRanges.map((v) => v.values ?? [])
  return { accounts, categories, expenses, incomes }
}

export async function readStampColumns(): Promise<{ expenses: Row[]; incomes: Row[] }> {
  const params = [`${q(SHEETS.expenses)}!H2:I`, `${q(SHEETS.incomes)}!G2:H`].map((r) => `ranges=${enc(r)}`).join('&')
  const data = await request<{ valueRanges: { values?: Row[] }[] }>(
    `/values:batchGet?${params}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  )
  const [expenses, incomes] = data.valueRanges.map((v) => v.values ?? [])
  return { expenses, incomes }
}

/** Добавить строки в конец листа (Google сам вставит новые строки) */
export async function appendRows(sheet: string, rows: Row[]): Promise<number[]> {
  if (!rows.length) return []
  const used = await request<{ values?: Row[] }>(`/values/${enc(`${q(sheet)}!A:B`)}`)
  const lastRow = Math.max(1, used.values?.length ?? 0)
  const res = await request<{ updates?: { updatedRange?: string } }>(
    `/values/${enc(`${q(sheet)}!A${lastRow}`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: rows }) },
  )
  // «'Расходы'!A5023:J5024» → [5023, 5024] — нужно для кнопки «Отменить»
  const m = /!A(\d+):[A-Z]+(\d+)$/.exec(res.updates?.updatedRange ?? '')
  if (!m) return []
  const out: number[] = []
  for (let r = +m[1]; r <= +m[2]; r++) out.push(r)
  return out
}

/** Перезаписать одну строку целиком (колонка A с формулой ID тоже передаётся) */
export async function updateRow(sheet: string, rowNumber: number, row: Row) {
  const lastCol = String.fromCharCode(64 + row.length)
  await request(
    `/values/${enc(`${q(sheet)}!A${rowNumber}:${lastCol}${rowNumber}`)}?valueInputOption=USER_ENTERED`,
    { method: 'PUT', body: JSON.stringify({ values: [row] }) },
  )
}

export async function writeCells(cells: { sheet: string; cell: string; value: Cell }[]) {
  if (!cells.length) return
  const data = cells.map((c) => ({ range: `${q(c.sheet)}!${c.cell}`, values: [[c.value]] }))
  await request('/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }) })
}

/** Прочитать одну строку — для проверки перед удалением/изменением */
export async function readRow(sheet: string, rowNumber: number, lastCol: string): Promise<Row> {
  const data = await request<{ values?: Row[] }>(
    `/values/${enc(`${q(sheet)}!A${rowNumber}:${lastCol}${rowNumber}`)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  )
  return data.values?.[0] ?? []
}

export async function readColumn(sheet: string, col: string): Promise<Cell[]> {
  const data = await request<{ values?: Row[] }>(
    `/values/${enc(`${q(sheet)}!${col}:${col}`)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  )
  return (data.values ?? []).map((r) => r[0] ?? '')
}

let sheetIds: Record<string, number> | null = null
async function getSheetId(title: string): Promise<number> {
  if (!sheetIds) {
    const meta = await request<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
      `?fields=${enc('sheets.properties(sheetId,title)')}`,
    )
    sheetIds = Object.fromEntries(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]))
  }
  const id = sheetIds[title]
  if (id === undefined) throw new Error(`Лист «${title}» не найден`)
  return id
}

/** Удалить строки (номера 1-based). Удаляем снизу вверх, чтобы номера не съезжали. */
export async function deleteRows(sheet: string, rowNumbers: number[]) {
  const sheetId = await getSheetId(sheet)
  const requests = [...rowNumbers]
    .sort((a, b) => b - a)
    .map((r) => ({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: r - 1, endIndex: r } } }))
  await request(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests }) })
}
