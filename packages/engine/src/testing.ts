// Helpers for the tests only. Not exported from index.ts.
import * as fc from 'fast-check'
import type { Catalog, CheckInfo } from './catalog'
import type { CauseId, Claim, Episode, Facts, Odds, Tried } from './types'

export const MINUTE = 60_000
export const T0 = Date.UTC(2026, 11, 23, 18, 0)

// Written out here, not read from the catalog, so a cause in the wrong group fails a test.
export const PAIN: CauseId[] = ['ear', 'teeth', 'constipation', 'reflux', 'injury', 'fever', 'urinary']
export const NOT_PAIN: CauseId[] = ['hunger', 'toilet', 'tired', 'wants', 'temperature', 'noise']
export const ALL: CauseId[] = [...PAIN, ...NOT_PAIN]

export const total = (odds: Odds): number => Object.values(odds).reduce((sum, p) => sum + p, 0)

/** Odds with only the named causes possible. */
export function oddsOf(some: Partial<Odds>): Odds {
  const zero = Object.fromEntries([...ALL, 'other'].map(c => [c, 0])) as Odds
  return { ...zero, ...some }
}

/** A catalog where every check takes 5 minutes and works half the time, apart from the changes given. */
export function catalogOf(changes: Partial<Record<CauseId, Partial<CheckInfo>>> = {}): Catalog {
  return Object.fromEntries(ALL.map(c => [c, {
    group: PAIN.includes(c) ? 'pain' : 'need', minutes: 5, finds: 0.5, ...changes[c],
  }])) as Catalog
}

export function episode(changes: Partial<Episode> = {}): Episode {
  return { startedAt: T0, facts: {}, painSigns: false, tried: [], claims: [], ...changes }
}

export const anyFacts: fc.Arbitrary<Facts> = fc.record({
  hoursSinceMeal: fc.double({ min: 0, max: 48 }),
  hoursSinceToilet: fc.double({ min: 0, max: 48 }),
  daysSinceStool: fc.integer({ min: 0, max: 30 }),
  sleepHours: fc.double({ min: 0, max: 24 }),
  feverC: fc.double({ min: 34, max: 42 }),
  loud: fc.boolean(),
}, { requiredKeys: [] })

export const anyCause = fc.constantFrom(...ALL)

export const anyTried: fc.Arbitrary<Tried[]> = fc.array(fc.record({
  cause: anyCause,
  result: fc.constantFrom('helped' as const, 'didntHelp' as const, 'couldntTry' as const),
  at: fc.integer({ min: 0, max: 90 }).map(m => T0 + m * MINUTE),
  stillCalm: fc.boolean(),
}, { requiredKeys: ['cause', 'result', 'at'] }), { maxLength: 40 })

export const anyClaims: fc.Arbitrary<Claim[]> = fc.array(fc.record({
  cause: anyCause,
  until: fc.integer({ min: 0, max: 95 }).map(m => T0 + m * MINUTE),
}), { maxLength: 4 })

export const anyPrior: fc.Arbitrary<Odds> = fc
  .array(fc.double({ min: 0.001, max: 1, noNaN: true }), { minLength: 14, maxLength: 14 })
  .map(weights => {
    const sum = weights.reduce((a, b) => a + b, 0)
    return Object.fromEntries([...ALL, 'other'].map((c, i) => [c, weights[i]! / sum])) as Odds
  })
