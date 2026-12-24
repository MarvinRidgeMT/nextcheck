import { describe, expect, it } from 'vitest'
import { CATALOG, CAUSES, DEFAULT_PRIOR } from './catalog'
import { ALL, NOT_PAIN, PAIN, total } from './testing'

describe('starting numbers', () => {
  it('covers all 13 causes, in the right groups', () => {
    expect([...CAUSES].sort()).toEqual([...ALL].sort())
    expect(PAIN.filter(c => CATALOG[c]?.group !== 'pain')).toEqual([])
    expect(NOT_PAIN.filter(c => CATALOG[c]?.group === 'pain')).toEqual([])
  })

  it('starts with 15% on "something else" and adds to 1', () => {
    expect(DEFAULT_PRIOR.other).toBe(0.15)
    expect(total(DEFAULT_PRIOR)).toBeCloseTo(1, 9)
  })

  it('never treats a check as instant, useless or perfect', () => {
    const wrong = ALL.filter(c => {
      const info = CATALOG[c]
      return !info || info.minutes <= 0 || info.finds <= 0 || info.finds >= 1
    })
    expect(wrong).toEqual([])
  })
})
