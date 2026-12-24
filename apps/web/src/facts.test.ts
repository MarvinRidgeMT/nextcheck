import { describe, expect, it } from 'vitest'
import { factsFrom, readTemperature, UNKNOWN_ANSWERS } from './facts'

describe('readTemperature', () => {
  it.each([['37', 37], ['38,5', 38.5], ['98.6', 37], ['101.3', 38.5], [' 36.7 ', 36.7]])('reads %s as %d °C', (typed, celsius) => {
    expect(readTemperature(typed)).toBeCloseTo(celsius, 2)
  })

  it.each(['', '  '])('treats an empty box as not known', (typed) => expect(readTemperature(typed)).toBeUndefined())

  it.each(['abc', '9', '60', '986', '-37'])('rejects %s', (typed) => expect(readTemperature(typed)).toBeNull())
})

describe('factsFrom', () => {
  it('leaves out everything that is not known, so it never becomes "no" or zero', () => {
    expect(factsFrom(UNKNOWN_ANSWERS)).toEqual({ facts: {}, painSigns: false })
    expect(Object.keys(factsFrom(UNKNOWN_ANSWERS)!.facts)).toEqual([])
  })

  it('keeps every answer that is known, including "today" and "no"', () => {
    const answers = { meal: '13', toilet: '0.5', stool: '0', sleep: '6', temperature: '98.1', loud: 'no', pain: 'yes' }
    const { facts, painSigns } = factsFrom(answers)!
    expect(facts).toEqual({
      hoursSinceMeal: 13, hoursSinceToilet: 0.5, daysSinceStool: 0, sleepHours: 6,
      feverC: expect.closeTo(36.72, 2), loud: false,
    })
    expect(painSigns).toBe(true)
  })

  it('is null when the temperature cannot be right', () => {
    expect(factsFrom({ ...UNKNOWN_ANSWERS, temperature: '986' })).toBeNull()
  })
})
