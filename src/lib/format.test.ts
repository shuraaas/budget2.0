import { describe, expect, it } from 'vitest'
import { sanitizeAmount } from './format'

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
