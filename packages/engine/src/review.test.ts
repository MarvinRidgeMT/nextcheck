// Cases found by trying to break the engine. Each one failed, or was not covered, before.
import { describe, expect, it } from 'vitest'
import { applyTried, startOdds } from './belief'
import { DEFAULT_PRIOR } from './catalog'
import { nextCheck, rankChecks } from './choose'
import { explain } from './explain'
import { catalogOf, episode, MINUTE, oddsOf, PAIN, T0, total } from './testing'
import type { CauseId, Episode, Facts, Tried } from './types'

const later = (minutes: number) => T0 + minutes * MINUTE
const tried = (cause: CauseId, minute: number, rest: Partial<Tried> = {}): Tried =>
  ({ cause, result: 'didntHelp', at: later(minute), ...rest })
const pick = (ep: Partial<Episode>, minute: number, prior = DEFAULT_PRIOR) =>
  nextCheck(prior, episode(ep), later(minute), 1)
const hungry = oddsOf({ hunger: 0.9, ear: 0.1 })

describe('pain guard with two helpers', () => {
  const twice = [{ cause: 'toilet' as const, until: later(5) }, { cause: 'toilet' as const, until: later(5) }]

  it('stays on when one of two helpers on the same check could not try it', () => {
    expect(PAIN).toContain(pick({ claims: twice, tried: [tried('toilet', 2, { result: 'couldntTry' })] }, 2).check)
  })

  it('lets go when neither of them could', () => {
    const couldnt = { result: 'couldntTry' as const }
    expect(pick({ claims: twice, tried: [tried('toilet', 2, couldnt), tried('toilet', 3, couldnt)] }, 3, hungry).check).toBe('hunger')
  })

  it('is not switched off by an older "couldn\'t try" on the same check', () => {
    const ep = { claims: [{ cause: 'tired' as const, until: later(21) }], tried: [tried('tired', 0, { result: 'couldntTry' })] }
    expect(pick(ep, 17, hungry).check).toBe('ear')
  })
})

describe('what helped is not offered again', () => {
  const prior = oddsOf({ ear: 0.95, teeth: 0.05 })

  it('when another helper then could not try it', () => {
    const ep = { tried: [tried('ear', 7, { result: 'helped', stillCalm: true }), tried('ear', 8, { result: 'couldntTry' })] }
    expect(pick(ep, 24, prior).check).toBe('teeth')
  })

  it('when it helped a second time after a first calm that did not last', () => {
    const ep = { tried: [tried('ear', 0, { result: 'helped', stillCalm: false }), tried('ear', 12, { result: 'helped' })] }
    expect(pick(ep, 13, prior).check).toBe('teeth')
  })
})

describe('odds', () => {
  it('multiply every known fact, each softened', () => {
    const both = startOdds(DEFAULT_PRIOR, { hoursSinceMeal: 6, daysSinceStool: 3 })
    expect(both.hunger / both.other).toBeCloseTo((0.11 / 0.15) * 5 ** 0.7, 9)
    expect(both.constipation / both.other).toBeCloseTo((0.1 / 0.15) * 5 ** 0.7, 9)
    const same = startOdds(DEFAULT_PRIOR, { hoursSinceToilet: 9, feverC: 38.5 })
    expect(same.urinary / same.other).toBeCloseTo((0.04 / 0.15) * (3 * 2) ** 0.7, 9)
  })

  it('go to "something else" when a perfect check rules out the only cause', () => {
    const odds = applyTried(oddsOf({ ear: 1 }), [tried('ear', 0)], catalogOf({ ear: { finds: 1 } }))
    expect(odds).toMatchObject({ ear: 0, other: 1 })
    expect(total(odds)).toBe(1)
  })

  it.each<[CauseId, Facts[]]>([
    ['constipation', [{ daysSinceStool: 0 }, { daysSinceStool: 1 }, { daysSinceStool: 2 }, { daysSinceStool: 3 }]],
    ['hunger', [{ hoursSinceMeal: 1 }, { hoursSinceMeal: 2 }, { hoursSinceMeal: 4 }, { hoursSinceMeal: 6 }]],
    ['toilet', [{ hoursSinceToilet: 0.5 }, { hoursSinceToilet: 2 }, { hoursSinceToilet: 3 }, { hoursSinceToilet: 5 }]],
    ['tired', [{ sleepHours: 10 }, { sleepHours: 8 }, { sleepHours: 6 }, { sleepHours: 4 }]],
    ['ear', [{ feverC: 36.8 }, { feverC: 38.5 }]],
  ])('%s rises at every step as its reading gets worse', (cause, readings) => {
    const share = readings.map(facts => { const odds = startOdds(DEFAULT_PRIOR, facts); return odds[cause] / odds.other })
    for (let i = 1; i < share.length; i++) expect(share[i]).toBeGreaterThan(share[i - 1]!)
  })

  it('that tie keep the catalog order, on every phone', () => {
    for (const facts of [{}, { daysSinceStool: 3 }, { hoursSinceMeal: 6 }, { loud: true }] as Facts[]) {
      expect(rankChecks(startOdds(DEFAULT_PRIOR, facts), ['ear', 'injury', 'wants'])).toEqual(['ear', 'injury', 'wants'])
    }
  })
})

describe('reasons are true', () => {
  it('only calls it a second look when this check was the one tried', () => {
    expect(pick({ tried: [tried('hunger', 0)] }, 5).reasons).toEqual(['A pain check always comes early.'])
  })

  it('does not blame the pain guard when the better check was only claimed', () => {
    const ep = { painSigns: true, claims: [{ cause: 'ear' as const, until: later(5) }] }
    expect(pick(ep, 1, oddsOf({ ear: 0.6, teeth: 0.4 })).reasons)
      .toEqual(['Of the checks open now, it looks like the best use of time.'])
  })

  it('drops a fact once the check that changes it has been done', () => {
    const prior = oddsOf({ hunger: 0.99, ear: 0.01 })
    const ep = { facts: { hoursSinceMeal: 6 }, tried: [tried('ear', 0), tried('hunger', 5, { result: 'helped', stillCalm: false })] }
    expect(pick(ep, 20, prior)).toMatchObject({ check: 'hunger', reasons: ['It was tried before. It can take more than one try.'] })
  })

  it('never overstates days without stool, or says "0 hours" of sleep', () => {
    const plain = { painGuard: false, secondLook: false }
    expect(explain('constipation', { daysSinceStool: 2.9 }, plain)).toEqual(['No stool logged for 2 days.'])
    expect(explain('tired', { sleepHours: 0.4 }, plain)).toEqual(['They slept less than an hour.'])
  })
})
