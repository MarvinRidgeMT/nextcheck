import { expect, it } from 'vitest'
import { runPatterns, shareFound, shareOfFalseAlarms } from './patterns'

// Task 8's two promises. Everything here is made up. Seed 1, so the saved results (seed 2) aren't what it was tuned on.
const PEOPLE = { upsetDays: 45, runs: 1000, seed: 1 }

it('shows a link that is not there at most 7% of the time', () => {
  expect(shareOfFalseAlarms(PEOPLE)).toBeLessThanOrEqual(0.07)
}, 60_000)

it('finds a strong link at least 70% of the time at 45 upset days', () => {
  expect(shareFound(PEOPLE)).toBeGreaterThanOrEqual(0.7)
}, 60_000)

it('gives the same results for the same seed', () => {
  const small = { upsetDays: 30, runs: 60, seed: 5 }
  expect(runPatterns(small)).toEqual(runPatterns(small))
  expect(runPatterns(small)).not.toEqual(runPatterns({ ...small, seed: 6 }))
})
