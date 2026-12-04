import { describe, expect, it } from 'vitest'
import { parseAmount, sanitizeAmount } from './format'

describe('sanitizeAmount with sums', () => {
  it('keeps plus signs between terms', () => {
    expect(sanitizeAmount('139,98+397,96+127,47', true)).toBe('139,98+397,96+127,47')
    expect(sanitizeAmount('1.5+2.25', true)).toBe('1,5+2,25')
  })

  it('lets a trailing plus stay while typing', () => {
    expect(sanitizeAmount('100+', true)).toBe('100+')
  })

  it('drops a leading or doubled plus', () => {
    expect(sanitizeAmount('+100', true)).toBe('100')
    expect(sanitizeAmount('1++2', true)).toBe('1+2')
    expect(sanitizeAmount('+', true)).toBe('')
  })

  it('limits decimals in every term', () => {
    expect(sanitizeAmount('1,999+2,555', true)).toBe('1,99+2,55')
  })

  it('drops plus signs when sums are off', () => {
    expect(sanitizeAmount('1+2')).toBe('12')
  })
})

describe('parseAmount with sums', () => {
  it('adds the terms', () => {
    expect(parseAmount('139,98+397,96+127,47')).toBe(665.41)
    expect(parseAmount('0,1+0,2')).toBe(0.3)
  })

  it('ignores a trailing plus', () => {
    expect(parseAmount('100+')).toBe(100)
  })

  it('rejects an empty term in the middle', () => {
    expect(parseAmount('1++2')).toBeNull()
    expect(parseAmount('+')).toBeNull()
  })
})

describe('sanitizeAmount', () => {
  it('keeps digits and turns a dot into a comma', () => {
    expect(sanitizeAmount('125,50')).toBe('125,50')
    expect(sanitizeAmount('125.50')).toBe('125,50')
    expect(sanitizeAmount('.')).toBe(',')
  })

  it('drops spaces and letters', () => {
    expect(sanitizeAmount('12 500')).toBe('12500')
    expect(sanitizeAmount('12 500 ₽')).toBe('12500')
    expect(sanitizeAmount('1o0')).toBe('10')
    expect(sanitizeAmount('abc')).toBe('')
  })

  it('keeps only the first separator', () => {
    expect(sanitizeAmount('1,2,3')).toBe('1,23')
    expect(sanitizeAmount('1.2,3')).toBe('1,23')
  })

  it('keeps at most two digits after the comma', () => {
    expect(sanitizeAmount('10,555')).toBe('10,55')
    expect(sanitizeAmount('10.5')).toBe('10,5')
    expect(sanitizeAmount('1,2,3,4')).toBe('1,23')
  })

  it('allows a minus only at the start', () => {
    expect(sanitizeAmount('-300')).toBe('-300')
    expect(sanitizeAmount('−300')).toBe('-300')
    expect(sanitizeAmount('3-00')).toBe('300')
    expect(sanitizeAmount('-')).toBe('-')
  })

  it('lets a separator be typed first', () => {
    expect(sanitizeAmount(',')).toBe(',')
    expect(sanitizeAmount('')).toBe('')
  })
})
