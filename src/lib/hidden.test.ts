import { describe, expect, it } from 'vitest'
import { hiddenKey, isHidden, parseHidden, withHidden } from './hidden'

describe('hiddenKey', () => {
  it('is scoped to the spreadsheet', () => {
    expect(hiddenKey('abc')).toBe('budget.hidden.abc')
  })
})

describe('parseHidden', () => {
  it('reads a stored list of names', () => {
    expect(parseHidden('["Баллы плюса","Альфа"]')).toEqual(['Баллы плюса', 'Альфа'])
  })

  it('returns an empty list for missing or broken data', () => {
    expect(parseHidden(null)).toEqual([])
    expect(parseHidden('{oops')).toEqual([])
    expect(parseHidden('{"a":1}')).toEqual([])
    expect(parseHidden('[1,"Альфа",""]')).toEqual(['Альфа'])
  })
})

describe('withHidden', () => {
  it('adds a name once', () => {
    expect(withHidden(['Альфа'], 'Сбер', true)).toEqual(['Альфа', 'Сбер'])
    expect(withHidden(['Альфа'], 'Альфа', true)).toEqual(['Альфа'])
  })

  it('removes a name', () => {
    expect(withHidden(['Альфа', 'Сбер'], 'Альфа', false)).toEqual(['Сбер'])
    expect(withHidden(['Сбер'], 'Альфа', false)).toEqual(['Сбер'])
  })
})

describe('isHidden', () => {
  const set = new Set(['Альфа'])

  it('hides a disabled account from the list', () => {
    expect(isHidden({ name: 'Альфа', enabled: false }, set)).toBe(true)
  })

  it('never hides an enabled account', () => {
    expect(isHidden({ name: 'Альфа', enabled: true }, set)).toBe(false)
  })

  it('keeps other disabled accounts visible', () => {
    expect(isHidden({ name: 'Сбер', enabled: false }, set)).toBe(false)
  })
})
