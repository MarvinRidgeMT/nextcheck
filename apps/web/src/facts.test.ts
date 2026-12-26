import { describe, expect, it } from 'vitest'
import { CAUSES, DEFAULT_PRIOR, startOdds, type CauseId, type Facts, type Odds } from 'engine'
import { CHOICES, factsFrom, readTemperature, UNKNOWN_ANSWERS } from './facts'
import { viewOf } from './search'
import { episode, START, THIS_PHONE } from './testing'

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

describe('the answers to tap', () => {
  const FIELD = { meal: 'hoursSinceMeal', toilet: 'hoursSinceToilet', stool: 'daysSinceStool', sleep: 'sleepHours' } as const
  type Field = keyof typeof FIELD
  const fields = Object.keys(FIELD) as Field[]
  const effectOf = (field: Field, value: number) => JSON.stringify(startOdds(DEFAULT_PRIOR, { [FIELD[field]]: value }))
  const saved = (field: Field, value: string) => factsFrom({ ...UNKNOWN_ANSWERS, [field]: value })!.facts[FIELD[field]]!

  it.each(fields)('reach everything the engine can tell apart: %s', (field) => {
    const possible = new Set(Array.from({ length: 24 * 4 + 1 }, (_, i) => effectOf(field, i / 4)))
    const reached = CHOICES[field].map(([value]) => effectOf(field, saved(field, value)))
    expect(new Set(reached)).toEqual(possible)
    expect(reached).toHaveLength(possible.size) // and no two answers do the same thing
  })

  /** What each answer covers, in whole hours or days. */
  const MEANT: Record<Field, Record<string, [from: number, to: number]>> = {
    meal: { '1 hour or less': [0, 1], 'About 2 hours': [2, 2], '3 or 4 hours': [3, 4], '5 hours or more': [5, 24] },
    toilet: {
      'Under 1 hour': [0, 0], '1 or 2 hours': [1, 2], 'About 3 hours': [3, 3],
      '4 to 7 hours': [4, 7], '8 hours or more': [8, 24],
    },
    stool: { Today: [0, 0], Yesterday: [1, 1], '2 days ago': [2, 2], '3 days ago or more': [3, 24] },
    sleep: { 'Under 5 hours': [0, 4], '5 or 6 hours': [5, 6], '7 or 8 hours': [7, 8], '9 hours or more': [9, 24] },
  }
  it.each(fields)('have one true answer for every whole number, which counts the same as the number: %s', (field) => {
    expect(CHOICES[field].map(([, label]) => label)).toEqual(Object.keys(MEANT[field]))
    for (let amount = 0; amount <= 24; amount++) {
      const fitting = CHOICES[field].filter(([, label]) => {
        const [from, to] = MEANT[field][label]!
        return from <= amount && amount <= to
      })
      expect(fitting, String(amount)).toHaveLength(1)
      expect(effectOf(field, saved(field, fitting[0]![0])), String(amount)).toBe(effectOf(field, amount))
    }
  })

  /** Why the app offers a check about this cause, through the real engine. */
  function reasonsFor(cause: CauseId, facts: Facts): string[] {
    const prior = { ...Object.fromEntries(CAUSES.map((one) => [one, 0.001])), [cause]: 0.9, other: 0.05 } as Odds
    const view = viewOf(episode({ facts }), THIS_PHONE, START, undefined, { prior, reasons: {} })
    if (view.name !== 'offer') throw new Error(`Expected an offer, got ${view.name}`)
    return view.options.find((option) => option.cause === cause)!.reasons
  }
  it.each<[Field, CauseId, string, string]>([
    ['meal', 'reflux', '1 hour or less', 'The last meal was 1 hour ago or less.'],
    ['meal', 'hunger', '3 or 4 hours', 'The last meal was 3 or 4 hours ago.'],
    ['meal', 'hunger', '5 hours or more', 'The last meal was 5 hours ago or more.'],
    ['toilet', 'toilet', 'About 3 hours', 'The last toilet trip or change was about 3 hours ago.'],
    ['toilet', 'toilet', '4 to 7 hours', 'The last toilet trip or change was 4 to 7 hours ago.'],
    ['toilet', 'urinary', '8 hours or more', 'The last toilet trip or change was 8 hours ago or more.'],
    ['stool', 'constipation', '2 days ago', 'No stool logged for 2 days.'],
    ['stool', 'constipation', '3 days ago or more', 'No stool logged for 3 days or more.'],
    ['sleep', 'tired', 'Under 5 hours', 'They slept less than 5 hours.'],
    ['sleep', 'tired', '5 or 6 hours', 'They slept 5 or 6 hours.'],
  ])('come back as what was tapped: %s, %s, "%s"', (field, cause, label, reason) => {
    const [value] = CHOICES[field].find(([, text]) => text === label)!
    expect(reasonsFor(cause, factsFrom({ ...UNKNOWN_ANSWERS, [field]: value })!.facts)).toContain(reason)
  })
  it('have no other answer that is given as a reason', () => {
    const given = fields.flatMap((field) => CHOICES[field].flatMap(([value, label]) =>
      (CAUSES.some((cause) => startOdds(DEFAULT_PRIOR, { [FIELD[field]]: saved(field, value) })[cause] / DEFAULT_PRIOR[cause]
        > startOdds(DEFAULT_PRIOR, { [FIELD[field]]: saved(field, value) }).other / DEFAULT_PRIOR.other + 1e-9) ? [`${field} ${label}`] : [])))
    expect(given).toEqual([
      'meal 1 hour or less', 'meal 3 or 4 hours', 'meal 5 hours or more',
      'toilet About 3 hours', 'toilet 4 to 7 hours', 'toilet 8 hours or more',
      'stool 2 days ago', 'stool 3 days ago or more', 'sleep Under 5 hours', 'sleep 5 or 6 hours',
    ])
  })
})
