import { type Cell, type Row, type Tx, parseExpenses, parseIncomes, sameTx } from './budget'
import { SHEETS } from './config'
import { readColumn, readRow } from './sheets'

export interface SheetReader {
  row: (sheet: string, row: number, lastCol: string) => Promise<Row>
  column: (sheet: string, col: string) => Promise<Cell[]>
}

const sheetReader: SheetReader = { row: readRow, column: readColumn }

export const sheetOf = (t: Tx) => (t.kind === 'expense' ? SHEETS.expenses : SHEETS.incomes)
const lastColOf = (t: Tx) => (t.kind === 'expense' ? 'J' : 'I')
const stampColOf = (t: Tx) => (t.kind === 'expense' ? 'I' : 'H')
const parseOne = (t: Tx, row: Row) => (t.kind === 'expense' ? parseExpenses([row]) : parseIncomes([row]))[0]

export async function locateTxRows(txs: Tx[], reader: SheetReader = sheetReader): Promise<number[]> {
  const stamps = new Map<string, Cell[]>()
  const taken = new Set<string>()
  const out: number[] = []
  const matches = async (t: Tx, row: number) =>
    !taken.has(`${sheetOf(t)}:${row}`) && sameTx(t, parseOne(t, await reader.row(sheetOf(t), row, lastColOf(t))))

  for (const t of txs) {
    let found = t.row >= 2 && (await matches(t, t.row)) ? t.row : 0
    if (!found) {
      const key = sheetOf(t)
      if (!stamps.has(key)) stamps.set(key, await reader.column(key, stampColOf(t)))
      const col = stamps.get(key) ?? []
      for (let i = 1; i < col.length && !found; i++) {
        if (Math.abs(Number(col[i]) - t.addedAt) < 1e-6 && (await matches(t, i + 1))) found = i + 1
      }
    }
    if (!found) throw new Error('Запись не найдена в таблице: возможно, её уже изменили или удалили. Данные обновлены.')
    taken.add(`${sheetOf(t)}:${found}`)
    out.push(found)
  }
  return out
}

export async function locateNamedRow(sheet: string, col: string, row: number, name: string, reader: SheetReader = sheetReader): Promise<number> {
  const idx = col.charCodeAt(0) - 65
  if (row >= 2) {
    const fresh = await reader.row(sheet, row, col)
    if (String(fresh[idx] ?? '').trim() === name) return row
  }
  const names = await reader.column(sheet, col)
  const i = names.findIndex((v, n) => n > 0 && String(v ?? '').trim() === name)
  if (i < 0) throw new Error(`«${name}» не найден в таблице: возможно, его уже изменили или удалили. Данные обновлены.`)
  return i + 1
}
