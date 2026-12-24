import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PRIOR } from './catalog'
import { personalPrior } from './personal'
import { ALL, anyCause, T0, total } from './testing'

const DAY = 86_400_000
const confirmed = (cause: (typeof ALL)[number], daysAgo = 0) => ({ cause, at: T0 - daysAgo * DAY })
/** How much a cause gained against "something else", which nothing here ever adds to. */
const gain = (odds: ReturnType<typeof personalPrior>) => odds.constipation / odds.other - DEFAULT_PRIOR.constipation / DEFAULT_PRIOR.other

describe('personalPrior', () => {
  it('is the default odds for someone with no history', () => {
    const odds = personalPrior({}, [], T0)
    for (const cause of [...ALL, 'other'] as const) expect(odds[cause]).toBeCloseTo(DEFAULT_PRIOR[cause], 12)
  })

  it('raises a confirmed cause, but by less than 10 points for one', () => {
    for (const cause of ALL) {
      const moved = personalPrior({}, [confirmed(cause)], T0)[cause] - DEFAULT_PRIOR[cause]
      expect(moved).toBeGreaterThan(0)
      expect(moved).toBeLessThan(0.1)
    }
  })

  it('counts a confirmation as 0.8 of an episode against defaults worth 10', () => {
    expect(personalPrior({}, [confirmed('constipation')], T0).constipation).toBeCloseTo((1 + 0.8) / 10.8, 12)
  })

  it('counts a confirmation from 180 days ago half as much as one from today, and 360 days a quarter', () => {
    const today = gain(personalPrior({}, [confirmed('constipation')], T0))
    expect(gain(personalPrior({}, [confirmed('constipation', 180)], T0))).toBeCloseTo(today / 2, 12)
    expect(gain(personalPrior({}, [confirmed('constipation', 360)], T0))).toBeCloseTo(today / 4, 12)
  })

  it('does not let a phone with a fast clock count a confirmation for more than one from today', () => {
    expect(personalPrior({}, [confirmed('ear', -400)], T0)).toEqual(personalPrior({}, [confirmed('ear')], T0))
  })

  it('counts a past cause from the interview like one confirmation from today, however often it is listed', () => {
    expect(personalPrior({ pastCauses: ['ear', 'ear'] }, [], T0)).toEqual(personalPrior({}, [confirmed('ear')], T0))
  })

  it('always adds up to 1 and never rules anything out', async () => {
    const history = fc.array(fc.record({ cause: anyCause, at: fc.integer({ min: -900, max: 30 }).map((d) => T0 + d * DAY) }), { maxLength: 60 })
    await fc.assert(fc.property(history, fc.array(anyCause), (events, pastCauses) => {
      const odds = personalPrior({ pastCauses }, events, T0)
      expect(total(odds)).toBeCloseTo(1, 9)
      expect(Math.min(...Object.values(odds))).toBeGreaterThan(0)
    }))
  })
})
