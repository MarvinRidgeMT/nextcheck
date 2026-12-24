import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { applyTried, soften, startOdds } from './belief'
import { DEFAULT_PRIOR } from './catalog'
import { ALL, anyFacts, anyPrior, anyTried, catalogOf, NOT_PAIN, oddsOf, PAIN, T0, total } from './testing'
import type { CauseId, Facts, Odds, Tried } from './types'

const tried = (cause: CauseId, rest: Partial<Tried> = {}): Tried => ({ cause, result: 'didntHelp', at: T0, ...rest })

function expectSameOdds(actual: Odds, expected: Odds) {
  for (const cause of [...ALL, 'other'] as const) expect(actual[cause], cause).toBeCloseTo(expected[cause], 9)
}

describe('odds', () => {
  it('always add to 1 and are never negative, for any facts and results', async () => {
    await fc.assert(fc.property(anyPrior, anyFacts, anyTried, (prior, facts, results) => {
      const start = startOdds(prior, facts)
      for (const odds of [start, applyTried(start, results)]) {
        expect(Math.abs(total(odds) - 1)).toBeLessThan(1e-9)
        expect(Math.min(...Object.values(odds))).toBeGreaterThanOrEqual(0)
      }
    }), { numRuns: 1000 })
  })

  it('fall back to "something else" when nothing on the list is possible', () => {
    expectSameOdds(startOdds(oddsOf({}), {}), oddsOf({ other: 1 }))
  })
})

describe('soften', () => {
  it('raises a strength to the power 0.7', () => {
    expect(soften(1)).toBe(1)
    expect(soften(4)).toBeCloseTo(2.639, 3)
    expect(soften(0.25)).toBeCloseTo(0.3789, 4)
  })

  it('limits a strength to between 1/6 and 6 first', () => {
    expect(soften(1000)).toBeCloseTo(3.505, 3)
    expect(soften(0)).toBeCloseTo(0.2853, 4)
  })
})

describe('startOdds', () => {
  it('leaves the prior unchanged when nothing is known', async () => {
    await fc.assert(fc.property(anyPrior, prior => expectSameOdds(startOdds(prior, {}), prior)))
  })

  it('treats explicitly undefined and impossible readings as unknown', () => {
    const readings: Facts[] = [
      { daysSinceStool: undefined, loud: undefined },
      { hoursSinceMeal: NaN }, { hoursSinceToilet: -3 }, { daysSinceStool: Infinity },
      { sleepHours: 30 }, { feverC: 0 }, { feverC: 101 },
    ]
    for (const facts of readings) expectSameOdds(startOdds(DEFAULT_PRIOR, facts), DEFAULT_PRIOR)
  })

  it.each<[string, Facts, CauseId, Facts]>([
    ['no stool for days', { daysSinceStool: 3 }, 'constipation', { daysSinceStool: 0 }],
    ['a long time since a meal', { hoursSinceMeal: 6 }, 'hunger', { hoursSinceMeal: 0.5 }],
    ['a long time since the toilet', { hoursSinceToilet: 5 }, 'toilet', { hoursSinceToilet: 0.5 }],
    ['little sleep', { sleepHours: 4 }, 'tired', { sleepHours: 10 }],
    ['a high temperature', { feverC: 38.5 }, 'fever', { feverC: 36.8 }],
    ['a loud place', { loud: true }, 'noise', { loud: false }],
  ])('%s raises its cause, and the opposite lowers it', (_, raises, cause, lowers) => {
    expect(startOdds(DEFAULT_PRIOR, raises)[cause]).toBeGreaterThan(DEFAULT_PRIOR[cause] * 1.2)
    expect(startOdds(DEFAULT_PRIOR, lowers)[cause]).toBeLessThan(DEFAULT_PRIOR[cause] * 0.8)
  })
})

describe('applyTried', () => {
  const prior = oddsOf({ ear: 0.5, teeth: 0.3, other: 0.2 })
  const catalog = catalogOf({ ear: { finds: 0.4 } })

  it('lowers a cause that was checked without helping, and raises the rest, including "something else"', () => {
    // 0.5 x (1 - 0.4) = 0.3, so everything is rescaled by 1 / 0.8
    expectSameOdds(applyTried(prior, [tried('ear')], catalog), oddsOf({ ear: 0.375, teeth: 0.375, other: 0.25 }))
  })

  it('counts every failed look at the same cause', () => {
    // 0.5 x 0.6 x 0.6 = 0.18, so everything is rescaled by 1 / 0.68
    expectSameOdds(
      applyTried(prior, [tried('ear'), tried('ear')], catalog),
      oddsOf({ ear: 0.18 / 0.68, teeth: 0.3 / 0.68, other: 0.2 / 0.68 }),
    )
  })

  it('changes nothing when a check could not be tried', () => {
    expectSameOdds(applyTried(prior, [tried('ear', { result: 'couldntTry' })], catalog), prior)
  })

  it('treats "helped" that did not last the same as "didn\'t help"', async () => {
    await fc.assert(fc.property(anyPrior, fc.constantFrom(...ALL), (odds, cause) => {
      expectSameOdds(
        applyTried(odds, [tried(cause, { result: 'helped', stillCalm: false })]),
        applyTried(odds, [tried(cause)]),
      )
      expect(applyTried(odds, [tried(cause)])[cause]).toBeLessThan(odds[cause])
    }))
  })

  it('changes nothing while "helped" is waiting for "Still calm?", or once it is confirmed', () => {
    expectSameOdds(applyTried(prior, [tried('ear', { result: 'helped' })], catalog), prior)
    expectSameOdds(applyTried(prior, [tried('ear', { result: 'helped', stillCalm: true })], catalog), prior)
  })
})

describe('pain signs', () => {
  const plain = startOdds(DEFAULT_PRIOR, {})
  const showing = startOdds(DEFAULT_PRIOR, {}, true)

  it('make every pain cause 3 times as likely against everything else', () => {
    for (const cause of PAIN) expect(showing[cause] / showing.other, cause).toBeCloseTo((3 * plain[cause]) / plain.other, 2)
    for (const cause of NOT_PAIN) expect(showing[cause] / showing.other, cause).toBeCloseTo(plain[cause] / plain.other, 9)
    expect(total(showing)).toBeCloseTo(1, 9)
  })

  it('change nothing when nobody has seen any, because that is not proof of no pain', () => {
    expectSameOdds(startOdds(DEFAULT_PRIOR, {}, false), DEFAULT_PRIOR)
  })
})
