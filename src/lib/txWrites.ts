import type { Tx } from './budget'
import { SHEETS } from './config'
import { locateTxRows, sheetOf } from './locate'
import { deleteRows } from './sheets'

export async function deleteTxs(txs: Tx[]) {
  for (const sheet of [SHEETS.expenses, SHEETS.incomes]) {
    const part = txs.filter((t) => sheetOf(t) === sheet)
    if (part.length) await deleteRows(sheet, await locateTxRows(part))
  }
}
