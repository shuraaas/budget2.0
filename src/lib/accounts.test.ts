import { describe, expect, it } from 'vitest'
import type { Account, BudgetData, Tx } from './budget'
import { balanceFormula, mainChanges, newAccountRow, nextAccountId, opsCount, validateNewAccount } from './accounts'

const acc = (over: Partial<Account> = {}): Account => ({
  row: 2, id: '1', enabled: true, main: false, name: 'Карта', synonyms: [], start: 0, sheetBalance: null,
  feeExpensePct: 0, feeExpenseAuto: false, feeIncomePct: 0, feeIncomeAuto: false, currency: '₽', ...over,
})

const tx = (kind: Tx['kind'], account: string): Tx => ({
  kind, row: 2, date: 46000, account, category: 'Продукты', amount: 100, note: '', author: '', addedAt: 46000, currency: '₽',
})

describe('счета', () => {
  it('следующий ID считается по числовым ID', () => {
    expect(nextAccountId([acc({ id: '27850' }), acc({ id: '44799' }), acc({ id: 'abc' }), acc({ id: '' })])).toBe(44800)
    expect(nextAccountId([])).toBe(1)
  })

  it('формула баланса для строки', () => {
    expect(balanceFormula(14)).toBe("=F14+SUMIFS('Доходы'!$E$2:$E;'Доходы'!$C$2:$C;D14)-SUMIFS('Расходы'!$F$2:$F;'Расходы'!$D$2:$D;D14)")
  })

  it('строка нового счёта', () => {
    expect(newAccountRow({ name: 'Новый', synonyms: ['а', 'б'], start: 150.5, currency: '$' }, 44800))
      .toEqual([44800, 1, 0, 'Новый', 'а, б', 150.5, '', 0, 0, 0, 0, '$'])
    expect(newAccountRow({ name: '=x', synonyms: [], start: 0, currency: '₽' }, 1)[3]).toBe("'=x")
  })

  it('проверка названия', () => {
    const list = [acc({ name: 'Наличные' })]
    expect(validateNewAccount(list, ' ')).toBe('Введите название')
    expect(validateNewAccount(list, ' наличные ')).toBe('Счёт с таким названием уже есть')
    expect(validateNewAccount(list, 'Сбер')).toBeNull()
  })

  it('назначение основным снимает отметку с прежнего и включает счёт', () => {
    const old = acc({ row: 2, name: 'Старый', main: true })
    const target = acc({ row: 5, name: 'Новый', enabled: false })
    expect(mainChanges([old, target, acc({ row: 7, name: 'Другой' })], target)).toEqual([
      { row: 5, name: 'Новый', enabled: true, main: true },
      { row: 2, name: 'Старый', main: false },
    ])
  })

  it('число операций по счёту', () => {
    const data: BudgetData = {
      accounts: [], categories: [],
      expenses: [tx('expense', 'Карта'), tx('expense', 'Нал')],
      incomes: [tx('income', 'Карта'), tx('income', 'карта')],
    }
    expect(opsCount(data, 'Карта')).toBe(2)
    expect(opsCount(data, 'Сбер')).toBe(0)
  })
})
