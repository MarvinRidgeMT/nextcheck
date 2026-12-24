import * as fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PRIOR } from './catalog'
import { nextCheck, rankChecks, surenessFor } from './choose'
import {
  ALL, anyClaims, anyFacts, anyPrior, anyTried, catalogOf, episode, MINUTE, NOT_PAIN, oddsOf, PAIN, T0,
} from './testing'
import type { CauseId, Claim, Episode, Odds, Tried } from './types'

const SEED = 1
const later = (minutes: number) => T0 + minutes * MINUTE
const tried = (cause: CauseId, minute = 0, rest: Partial<Tried> = {}): Tried =>
  ({ cause, result: 'didntHelp', at: later(minute), ...rest })

afterEach(() => vi.restoreAllMocks())

describe('which check comes next', () => {
  it('is the one with the best chance of helping per minute', () => {
    const prior = oddsOf({ ear: 0.4, teeth: 0.3, injury: 0.3 })
    const catalog = catalogOf({
      ear: { minutes: 10, finds: 0.9 }, // 0.036 a minute: most likely, but slow
      teeth: { minutes: 3, finds: 0.2 }, // 0.020 a minute: quick, but usually misses
      injury: { minutes: 4, finds: 0.6 }, // 0.045 a minute
    })
    expect(nextCheck(prior, episode(), T0, SEED, catalog)).toMatchObject({ check: 'injury', runnerUp: 'ear' })
  })

  it('matches trying every possible order, on 3 causes with equal minutes', async () => {
    const causes: CauseId[] = ['ear', 'teeth', 'injury']
    const steps = 6
    const orders = Array.from({ length: 3 ** steps }, (_, n) =>
      Array.from({ length: steps }, (_, i) => causes[Math.floor(n / 3 ** i) % 3]!))
    const chance = fc.double({ min: 0.05, max: 0.95, noNaN: true })
    const three = fc.tuple(chance, chance, chance)

    await fc.assert(fc.property(three, three, (weights, finds) => {
      const sum = weights[0] + weights[1] + weights[2] + 0.2
      const p = Object.fromEntries(causes.map((c, i) => [c, weights[i]! / sum])) as Record<CauseId, number>
      const q = Object.fromEntries(causes.map((c, i) => [c, finds[i]!])) as Record<CauseId, number>
      // Chance it is fixed after each step, added up: higher means fixed sooner.
      const value = (order: CauseId[]) => {
        const missed = { ...p }
        let fixed = 0
        let score = 0
        for (const c of order) {
          fixed += missed[c] * q[c]
          missed[c] *= 1 - q[c]
          score += fixed
        }
        return score
      }

      const prior = oddsOf({ ...p, other: 0.2 / sum })
      const catalog = catalogOf(Object.fromEntries(causes.map(c => [c, { finds: q[c] }])))
      const chosen: CauseId[] = []
      for (let i = 0; i < steps; i++) {
        const ep = episode({ tried: chosen.map(c => tried(c)) })
        chosen.push(nextCheck(prior, ep, T0, SEED, catalog).check!)
      }

      expect(value(chosen)).toBeCloseTo(Math.max(...orders.map(value)), 9)
    }), { numRuns: 100 })
  })

  it('comes back for a second look when the check often misses', () => {
    const prior = oddsOf({ ear: 0.6, teeth: 0.2, injury: 0.2 })
    const catalog = catalogOf({ ear: { finds: 0.4 }, teeth: { finds: 0.4 }, injury: { finds: 0.4 } })
    const ep = episode({ tried: [tried('ear')] })
    expect(nextCheck(prior, ep, later(5), SEED, catalog).check).toBe('ear')
  })

  it('moves a cause to last when the check almost never misses', () => {
    const prior = oddsOf({ ear: 0.6, teeth: 0.2, injury: 0.2 })
    const catalog = catalogOf({ ear: { finds: 0.99 }, teeth: { finds: 0.4 }, injury: { finds: 0.4 } })
    const odds = { ...prior, ear: 0.6 * 0.01 }
    expect(rankChecks(odds, ['ear', 'teeth', 'injury'], catalog).at(-1)).toBe('ear')

    const decision = nextCheck(prior, episode({ tried: [tried('ear')] }), later(5), SEED, catalog)
    expect([decision.check, decision.runnerUp].sort()).toEqual(['injury', 'teeth'])
  })
})

describe('pain guard', () => {
  it('makes the second completed check a pain check if the first was not', async () => {
    await fc.assert(fc.property(anyPrior, anyFacts, fc.constantFrom(...NOT_PAIN), (prior, facts, first) => {
      const { check, runnerUp } = nextCheck(prior, episode({ facts, tried: [tried(first)] }), later(5), SEED)
      expect(PAIN).toContain(check)
      expect(PAIN).toContain(runnerUp) // on a "close call" the caregiver may pick this one
    }))
  })

  it('puts a pain check first when their pain signs are showing', async () => {
    await fc.assert(fc.property(anyPrior, anyFacts, (prior, facts) => {
      const { check, runnerUp } = nextCheck(prior, episode({ facts, painSigns: true }), T0, SEED)
      expect(PAIN).toContain(check)
      expect(PAIN).toContain(runnerUp)
    }))
  })

  it('stays on until a pain check is completed, whatever the history', async () => {
    await fc.assert(fc.property(anyPrior, anyFacts, anyTried, anyClaims, (prior, facts, results, claims) => {
      const completed = results.filter(r => r.result !== 'couldntTry')
      fc.pre(completed.length > 0 && !completed.some(r => PAIN.includes(r.cause)))
      const { check, runnerUp } = nextCheck(prior, episode({ facts, tried: results, claims }), later(90), SEED)
      if (check) expect(PAIN).toContain(check)
      if (runnerUp) expect(PAIN).toContain(runnerUp)
    }))
  })

  it('is not satisfied by a pain check that could not be tried', () => {
    const ep = episode({ tried: [tried('hunger'), tried('ear', 5, { result: 'couldntTry' })] })
    expect(PAIN).toContain(nextCheck(DEFAULT_PRIOR, ep, later(6), SEED).check)
  })

  it('lets go once a pain check is completed', () => {
    const prior = oddsOf({ hunger: 0.9, ear: 0.1 })
    const ep = episode({ painSigns: true, tried: [tried('ear')] })
    expect(nextCheck(prior, ep, later(5), SEED).check).toBe('hunger')
  })

  it('counts a non-pain check another helper has started, even after the claim runs out', () => {
    const ep = episode({ claims: [{ cause: 'tired', until: later(5) }] })
    expect(PAIN).toContain(nextCheck(DEFAULT_PRIOR, ep, later(1), SEED).check)
    expect(PAIN).toContain(nextCheck(DEFAULT_PRIOR, ep, later(8), SEED).check)
  })

  it('stops counting a started check once it turns out it could not be tried', () => {
    const prior = oddsOf({ hunger: 0.9, ear: 0.1 })
    const ep = episode({
      claims: [{ cause: 'tired', until: later(5) }],
      tried: [tried('tired', 2, { result: 'couldntTry' })],
    })
    expect(nextCheck(prior, ep, later(3), SEED).check).toBe('hunger')
  })

  it('offers nothing and says get help when every pain check is out of reach', () => {
    const ep = episode({ painSigns: true, tried: PAIN.map(c => tried(c, 0, { result: 'couldntTry' })) })
    expect(nextCheck(DEFAULT_PRIOR, ep, later(1), SEED)).toMatchObject({ check: null, runnerUp: null, getHelp: 'empty' })
  })

  it('holds when two helpers play out whole episodes, taking either suggestion', async () => {
    const move = fc.record({
      helper: fc.constantFrom(0, 1),
      takeRunnerUp: fc.boolean(),
      result: fc.constantFrom('helped' as const, 'didntHelp' as const, 'couldntTry' as const),
      minutes: fc.integer({ min: 0, max: 12 }),
    })
    await fc.assert(fc.property(anyPrior, anyFacts, fc.array(move, { minLength: 4, maxLength: 30 }), (prior, facts, moves) => {
      let now = T0
      let ep: Episode = episode({ facts })
      const busy: (CauseId | null)[] = [null, null]
      for (const { helper, takeRunnerUp, result, minutes } of moves) {
        now += minutes * MINUTE
        const doing = busy[helper]
        if (doing) {
          ep = { ...ep, tried: [...ep.tried, { cause: doing, result, at: now }] }
          busy[helper] = null
          continue
        }
        const decision = nextCheck(prior, ep, now, SEED)
        const next = takeRunnerUp ? decision.runnerUp : decision.check
        if (!next) continue
        ep = { ...ep, claims: [...ep.claims, { cause: next, until: now + 5 * MINUTE }] }
        busy[helper] = next
      }
      const completed = ep.tried.filter(t => t.result !== 'couldntTry')
      if (completed.length >= 2) {
        expect(completed.slice(0, 2).some(t => PAIN.includes(t.cause)), JSON.stringify(completed)).toBe(true)
      }
    }), { numRuns: 1000 })
  }, 30_000) // about 3 seconds alone, longer when every package tests at once
})

describe('pain signs', () => {
  it('keep pain checks ahead after the first one, not only first', () => {
    const odds = oddsOf({ ear: 0.3, teeth: 0.3, hunger: 0.4 })
    const next = (painSigns: boolean) => nextCheck(odds, episode({ painSigns, tried: [tried('ear')] }), T0, SEED, catalogOf()).check
    expect(next(false)).toBe('hunger')
    expect(next(true)).toBe('teeth')
  })

  it('also count when it works out how sure to sound', () => {
    // Without the signs in the shaken runs, hunger would win most of them, and this would sound like a close call.
    const odds = oddsOf({ teeth: 0.4, hunger: 0.6 })
    const ep = episode({ painSigns: true, tried: [tried('ear')] })
    const { check, sureness } = nextCheck(odds, ep, T0, SEED, catalogOf())
    expect(check).toBe('teeth')
    expect(sureness).not.toBe('close')
  })
})

describe('checks that are not offered', () => {
  const prior = oddsOf({ ear: 0.8, teeth: 0.2 })

  it('hides a check that could not be tried for 15 minutes', () => {
    const ep = episode({ tried: [tried('ear', 0, { result: 'couldntTry' })] })
    expect(nextCheck(prior, ep, later(15) - 1, SEED).check).toBe('teeth')
    expect(nextCheck(prior, ep, later(15), SEED).check).toBe('ear')
  })

  it('hides a claimed check until the claim runs out', () => {
    const ep = episode({ claims: [{ cause: 'ear', until: later(5) }] })
    expect(nextCheck(prior, ep, later(5) - 1, SEED).check).toBe('teeth')
    expect(nextCheck(prior, ep, later(5), SEED).check).toBe('ear')
  })

  it('does not suggest again what helped, unless the calm did not last', () => {
    const helped = (stillCalm?: boolean) => episode({ tried: [tried('ear', 0, { result: 'helped', stillCalm })] })
    expect(nextCheck(prior, helped(), later(5), SEED).check).toBe('teeth')
    expect(nextCheck(prior, helped(true), later(20), SEED).check).toBe('teeth')
    expect(nextCheck(prior, helped(false), later(20), SEED).check).toBe('ear')
  })

  it('never suggests the same check twice in one answer, or a hidden one', async () => {
    await fc.assert(fc.property(anyPrior, anyFacts, fc.boolean(), anyTried, anyClaims, (odds, facts, painSigns, results, claims) => {
      const now = later(45)
      const hidden = new Set<CauseId>([
        ...claims.filter((c: Claim) => c.until > now).map(c => c.cause),
        ...results.filter(r => r.result === 'couldntTry' && now - r.at < 15 * MINUTE).map(r => r.cause),
      ])
      const { check, runnerUp } = nextCheck(odds, episode({ facts, painSigns, tried: results, claims }), now, SEED)
      if (check) expect(hidden).not.toContain(check)
      if (runnerUp) {
        expect(hidden).not.toContain(runnerUp)
        expect(runnerUp).not.toBe(check)
      }
    }))
  })
})

describe('get help', () => {
  const calmPrior = oddsOf({ ear: 0.9, other: 0.1 })

  it('is off at the start, even when every known fact is normal', () => {
    const facts = { hoursSinceMeal: 1, hoursSinceToilet: 0.5, daysSinceStool: 0, sleepHours: 10, feverC: 36.8, loud: false }
    expect(nextCheck(DEFAULT_PRIOR, episode({ facts }), T0, SEED).getHelp).toBeNull()
  })

  it('comes on at 30 minutes, and the search stays open', () => {
    expect(nextCheck(calmPrior, episode(), later(30) - 1, SEED).getHelp).toBeNull()
    expect(nextCheck(calmPrior, episode(), later(30), SEED)).toMatchObject({ getHelp: 'time', check: 'ear' })
  })

  it('comes on when "something else" reaches 30%, and the search stays open', () => {
    expect(nextCheck(oddsOf({ ear: 0.701, other: 0.299 }), episode(), T0, SEED).getHelp).toBeNull()
    expect(nextCheck(oddsOf({ ear: 0.7, other: 0.3 }), episode(), T0, SEED)).toMatchObject({ getHelp: 'other', check: 'ear' })
  })

  it('comes on as checks fail, because "something else" grows', () => {
    const catalog = catalogOf({ ear: { finds: 0.9 } })
    const ep = episode({ tried: [tried('ear')] })
    expect(nextCheck(calmPrior, ep, later(5), SEED, catalog).getHelp).toBe('other')
  })

  it('comes on when there is nothing left to try', () => {
    const ep = episode({ tried: ALL.map(c => tried(c, 0, { result: 'couldntTry' })) })
    expect(nextCheck(DEFAULT_PRIOR, ep, later(1), SEED)).toMatchObject({ check: null, reasons: [], getHelp: 'empty' })
  })
})

describe('how sure it sounds', () => {
  const label = (prior: Odds, seed = SEED) => nextCheck(prior, episode(), T0, seed, catalogOf()).sureness

  it('uses 80% and 50% as the cut-offs', () => {
    expect([64, 52, 51, 32, 31, 0].map(wins => surenessFor(wins, 64)))
      .toEqual(['best', 'best', 'good', 'good', 'close', 'close'])
  })

  it('is "best" for a clear winner, "good" for a likely one and "close" for a three-way tie', () => {
    expect(label(oddsOf({ ear: 0.9, teeth: 0.1 }))).toBe('best')
    expect(label(oddsOf({ ear: 0.58, teeth: 0.42 }))).toBe('good')
    expect(label(oddsOf({ ear: 0.34, teeth: 0.33, injury: 0.33 }))).toBe('close')
  })

  it('also shakes what earlier answers did to the odds', () => {
    // One cause left, so only the shaken numbers for a failed check could ever change the winner.
    const catalog = catalogOf({ ear: { finds: 0.97 } })
    const prior = oddsOf({ ear: 0.93, teeth: 0.07 })
    expect(nextCheck(prior, episode(), T0, SEED, catalog).sureness).toBe('best')
    expect(nextCheck(prior, episode({ tried: [tried('ear')] }), later(5), SEED, catalog).sureness).not.toBe('best')
  })

  it('gives the same answer for the same seed', async () => {
    await fc.assert(fc.property(anyPrior, anyFacts, anyTried, fc.integer(), (prior, facts, results, seed) => {
      const ep = episode({ facts, tried: results })
      expect(nextCheck(prior, ep, later(90), seed)).toEqual(nextCheck(prior, ep, later(90), seed))
    }))
  })

  it('really uses the seed', () => {
    const borderline = oddsOf({ ear: 0.51, teeth: 0.49 })
    const labels = new Set(Array.from({ length: 40 }, (_, seed) => label(borderline, seed)))
    expect(labels.size).toBeGreaterThan(1)
  })
})

describe('a pure function', () => {
  it('never reads the clock or Math.random, and never changes what it is given', () => {
    vi.spyOn(Date, 'now').mockImplementation(() => { throw new Error('read the clock') })
    vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('used Math.random') })
    const facts = Object.freeze({ daysSinceStool: 3 })
    const ep = Object.freeze({
      startedAt: T0, painSigns: false, facts,
      tried: Object.freeze([Object.freeze(tried('hunger'))]) as unknown as Tried[],
      claims: Object.freeze([Object.freeze({ cause: 'ear', until: later(5) })]) as unknown as Claim[],
    }) as Episode
    expect(nextCheck(Object.freeze({ ...DEFAULT_PRIOR }), ep, later(4), SEED).check).toBe('constipation')
  })
})

describe('why it said that', () => {
  it('gives the facts behind the check it picked', () => {
    const { check, reasons } = nextCheck(DEFAULT_PRIOR, episode({ facts: { daysSinceStool: 4 }, painSigns: true }), T0, SEED)
    expect(check).toBe('constipation')
    expect(reasons).toContain('No stool logged for 4 days.')
  })

  it('says so when the pain guard, not the odds, made the choice', () => {
    const guard = 'A pain check always comes early.'
    const forced = nextCheck(DEFAULT_PRIOR, episode({ tried: [tried('hunger')] }), later(5), SEED)
    expect(forced.reasons).toContain(guard)
    const free = nextCheck(oddsOf({ ear: 0.9, hunger: 0.1 }), episode({ painSigns: true }), T0, SEED)
    expect(free.reasons).not.toContain(guard)
  })

  it('says so when it is a second look, but not after "couldn\'t try"', () => {
    const second = 'It was tried before. It can take more than one try.'
    const prior = oddsOf({ ear: 0.9, teeth: 0.1 })
    expect(nextCheck(prior, episode({ tried: [tried('ear')] }), later(5), SEED).reasons).toContain(second)
    const skipped = episode({ tried: [tried('ear', 0, { result: 'couldntTry' })] })
    expect(nextCheck(prior, skipped, later(20), SEED).reasons).not.toContain(second)
  })
})
