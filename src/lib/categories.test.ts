import { describe, expect, it } from 'vitest'
import type { BudgetData, Category, Tx } from './budget'
import { categoryCells, categoryOpsCount, newCategoryRow, nextCategoryId, validateCategoryKinds, validateNewCategory } from './categories'

const cat = (over: Partial<Category> = {}): Category => ({
  row: 2, id: '1', enabled: true, forExpense: true, forIncome: false, name: 'Продукты', synonyms: [], limit: 0, ...over,
})

const tx = (kind: Tx['kind'], category: string): Tx => ({
  kind, row: 2, date: 46000, account: 'Карта', category, amount: 100, note: '', author: '', addedAt: 46000, currency: '₽',
})

describe('категории', () => {
  it('следующий ID считается по числовым ID', () => {
    expect(nextCategoryId([cat({ id: '65620' }), cat({ id: '65638' }), cat({ id: 'x' }), cat({ id: '' })])).toBe(65639)
    expect(nextCategoryId([])).toBe(1)
  })

  it('строка новой категории', () => {
    expect(newCategoryRow({ name: ' Кофе ', synonyms: ['кофе', 'латте'], forExpense: true, forIncome: false, limit: 3000 }, 65639))
      .toEqual([65639, 1, 1, 0, 'Кофе', 'кофе, латте', 3000])
    expect(newCategoryRow({ name: '+бонус', synonyms: [], forExpense: false, forIncome: true, limit: 0 }, 1))
      .toEqual([1, 1, 0, 1, "'+бонус", '', 0])
  })

  it('проверка названия', () => {
    const list = [cat({ name: 'Продукты' })]
    expect(validateNewCategory(list, '  ')).toBe('Введите название')
    expect(validateNewCategory(list, ' продукты')).toBe('Категория с таким названием уже есть')
    expect(validateNewCategory(list, 'Кофе')).toBeNull()
  })

  it('категория должна быть хотя бы в одном списке', () => {
    expect(validateCategoryKinds(false, false)).toBe('Отметьте, где показывать категорию: в расходах, доходах или в обоих')
    expect(validateCategoryKinds(true, false)).toBeNull()
  })

  it('число операций по категории', () => {
    const data: BudgetData = {
      accounts: [], categories: [],
      expenses: [tx('expense', 'Продукты'), tx('expense', 'Кафе')],
      incomes: [tx('income', 'Продукты'), tx('income', 'продукты')],
    }
    expect(categoryOpsCount(data, 'Продукты')).toBe(3)
    expect(categoryOpsCount(data, 'Кофе')).toBe(0)
  })

  it('ячейки для изменения категории', () => {
    expect(categoryCells({ row: 5, name: 'Кофе', enabled: false, forIncome: true, limit: 0, synonyms: ['кофе', 'латте'] }))
      .toEqual([{ cell: 'B5', value: 0 }, { cell: 'D5', value: 1 }, { cell: 'F5', value: 'кофе, латте' }, { cell: 'G5', value: 0 }])
    expect(categoryCells({ row: 5, name: 'Кофе' })).toEqual([])
  })
})
