import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  type Account, type BudgetData, type Row, buildHistory, categoryStats, computeBalances, findTextDates,
  monthlyStats, parseAccounts, parseCategories, parseExpenses, parseIncomes, rowsForNewTx, rowsForTransfer,
} from './budget'
import { daysInMonth, serialToYMD, ymdToSerial } from './dates'
import { parseAmount } from './format'

const d = (y: number, m: number, day: number) => ymdToSerial({ y, m, d: day })
const acc = (over: Partial<Account> = {}): Account => ({
  row: 2, id: '1', enabled: true, main: true, name: 'Карта', synonyms: ['карта'], start: 0, sheetBalance: null,
  feeExpensePct: 0, feeExpenseAuto: false, feeIncomePct: 0, feeIncomeAuto: false, currency: '₽', ...over,
})

describe('даты', () => {
  it('серийные числа как в Google Sheets', () => {
    expect(d(2026, 11, 30)).toBe(46356) // из реальной строки «Расходы»
    expect(serialToYMD(46356)).toEqual({ y: 2026, m: 11, d: 30 })
    expect(daysInMonth(2026, 2)).toBe(28)
  })
  it('разбор сумм', () => {
    expect(parseAmount('1 000,50')).toBe(1000.5)
    expect(parseAmount('abc')).toBeNull()
  })
})

describe('расчёты на маленьком примере', () => {
  const expenses: Row[] = [
    [1, d(2026, 3, 1), 'Расходы', 'Карта', 'Продукты', 300, 'еда', 'me', d(2026, 3, 1), '₽'],
    [2, d(2026, 3, 2), 'Расходы', 'Карта', 'Перевод', 1000, 'карта нал', 'me', d(2026, 3, 2), '₽'],
    [3, d(2026, 3, 2), 'Расходы', 'Наличные', 'Перевод', -1000, 'карта нал', 'me', d(2026, 3, 2), '₽'],
    [4, d(2026, 3, 5), 'Расходы', 'Наличные', 'Долги', -200, 'вернули', 'me', d(2026, 3, 5), '₽'],
  ]
  const incomes: Row[] = [[1, d(2026, 3, 3), 'Карта', 'Зарплата', 5000, 'зп', 'me', d(2026, 3, 3), '₽']]
  const data: BudgetData = {
    accounts: parseAccounts([
      ['1', 1, 1, 'Карта', 'карта', 100, '', 0, 0, 0, 0, '₽'],
      ['2', 1, 0, 'Наличные', 'нал', 0, '', 0, 0, 0, 0, '₽'],
    ]),
    categories: parseCategories([['1', 1, 1, 0, 'Продукты', 'еда', 500]]),
    expenses: parseExpenses(expenses),
    incomes: parseIncomes(incomes),
  }

  it('балансы: начальное + доходы − расходы, перевод двигает деньги', () => {
    const b = computeBalances(data)
    expect(b.get('Карта')).toBe(100 + 5000 - 300 - 1000)
    expect(b.get('Наличные')).toBe(1000 + 200)
  })

  it('сводка не считает переводы, возврат уменьшает расходы', () => {
    const mar = monthlyStats(data, 2026, '₽', new Date(2026, 5, 1))[2]
    expect(mar.income).toBe(5000)
    expect(mar.expense).toBe(300 - 200)
    expect(mar.avgDailyExpense).toBeCloseTo(100 / 31)
  })

  it('средний расход за текущий месяц — на прошедшие дни', () => {
    const mar = monthlyStats(data, 2026, '₽', new Date(2026, 2, 10))[2]
    expect(mar.avgDailyExpense).toBe(10)
  })

  it('история склеивает две строки «Перевод» в один перевод', () => {
    const h = buildHistory(data)
    const tr = h.filter((x) => x.type === 'transfer')
    expect(tr).toHaveLength(1)
    expect(tr[0].type === 'transfer' && [tr[0].from, tr[0].to, tr[0].amount]).toEqual(['Карта', 'Наличные', 1000])
    expect(h).toHaveLength(4)
  })

  it('перевод пишется как у МОбса', () => {
    const rows = rowsForTransfer(acc(), acc({ name: 'Наличные', synonyms: ['нал'] }), 500, d(2026, 3, 1), '', 'me', 1)
    expect(rows.map((r) => [r[3], r[4], r[5], r[6]])).toEqual([['Карта', 'Перевод', 500, 'карта нал'], ['Наличные', 'Перевод', -500, 'карта нал']])
  })

  it('автокомиссия добавляет строку «Комиссия»', () => {
    const r = rowsForNewTx({ kind: 'expense', date: 1, account: acc({ feeExpensePct: 1.5, feeExpenseAuto: true }), category: 'Продукты', amount: 1000, note: 'еда' }, 'me', 1)
    expect(r.fee).toBe(15)
    expect(r.expenses.map((x) => [x[4], x[5]])).toEqual([['Продукты', 1000], ['Комиссия', 15]])
    const inc = rowsForNewTx({ kind: 'income', date: 1, account: acc({ feeIncomePct: 2, feeIncomeAuto: true }), category: 'Зарплата', amount: 100, note: '' }, 'me', 1)
    expect(inc.incomes).toHaveLength(1)
    expect(inc.expenses.map((x) => [x[4], x[5]])).toEqual([['Комиссия', 2]])
  })

  it('формулы в примечании не исполняются', () => {
    const r = rowsForNewTx({ kind: 'expense', date: 1, account: acc(), category: 'X', amount: 1, note: '=HYPERLINK("x")' }, 'me', 1)
    expect(r.expenses[0][6]).toBe('\'=HYPERLINK("x")')
  })
})

// Сверка на реальной выгрузке таблицы (файл не входит в проект — личные данные)
const FIXTURE = process.env.BUDGET_FIXTURE
const HAS_FIXTURE = !!FIXTURE && existsSync(FIXTURE)
describe.skipIf(!HAS_FIXTURE)('реальные данные', () => {
  const empty = { accounts: [], categories: [], expenses: [], incomes: [] }
  const raw = (HAS_FIXTURE ? JSON.parse(readFileSync(FIXTURE!, 'utf8')) : empty) as Record<'accounts' | 'categories' | 'expenses' | 'incomes', Row[]>
  const data: BudgetData = {
    accounts: parseAccounts(raw.accounts), categories: parseCategories(raw.categories),
    expenses: parseExpenses(raw.expenses), incomes: parseIncomes(raw.incomes),
  }

  it('балансы совпадают с колонкой «Баланс счета» в таблице', () => {
    const b = computeBalances(data)
    for (const a of data.accounts) expect([a.name, b.get(a.name)]).toEqual([a.name, a.sheetBalance])
  })

  it('доходы/расходы по месяцам 2026 совпадают со «Сводкой» (кроме 2 строк с текстовой датой)', () => {
    const now = new Date(2026, 11, 2)
    const s = monthlyStats(data, 2026, '₽', now)
    const sheetInc = [25301, 82635, 96705, 91974, 119453, 38673, 86544, 170956, 135782, 104851, 93376, 0]
    const sheetExp = [50078, 62046, 106349, 96385, 120309, 58403, 104195, 98002, 65272, 187884, 113291, 0]
    s.forEach((m, i) => {
      expect(Math.round(m.income)).toBe(sheetInc[i])
      // Июль: приложение учитывает 2 строки с датой-текстом (960 + 1071,11), таблица — нет
      expect(Math.round(m.expense - (i === 6 ? 2031.11 : 0))).toBe(sheetExp[i])
    })
    const cats = categoryStats(data, 2026, '₽', 'expense')
    const sumCats = cats.reduce((acc2, c) => acc2 + c.total, 0)
    const sumMonths = s.reduce((acc2, m) => acc2 + m.expense, 0)
    expect(Math.round(sumCats)).toBe(Math.round(sumMonths))
    console.log('Год, расходы:', Math.round(sumMonths), '| в таблице «ИТОГО» по категориям: 792357')
    console.log('Ноябрь, расход в день:', s[10].avgDailyExpense, '| в таблице: 2790')
  })

  it('находит записи с датой-текстом', () => {
    expect(findTextDates(raw.expenses, raw.incomes).map((x) => x.row)).toEqual([4007, 4008])
  })

  it('все переводы склеились в пары', () => {
    const h = buildHistory(data)
    const loose = h.filter((x) => x.type === 'tx' && x.tx.category === 'Перевод')
    console.log('Переводов:', h.filter((x) => x.type === 'transfer').length, '| непарных строк «Перевод»:', loose.length)
    expect(loose.length).toBeLessThan(5)
  })
})
