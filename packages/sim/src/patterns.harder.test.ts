import { expect, it } from 'vitest'
import { shareOfFalseAlarms } from './patterns'

// The same promise where it is harder to keep. In its own file so it runs at the same time as the other one.
const PEOPLE = { upsetDays: 45, runs: 1000, seed: 1 }

it('shows few links that are not there when upsets, and what comes before them, come in spells', () => {
  expect(shareOfFalseAlarms({ ...PEOPLE, inSpells: true })).toBeLessThanOrEqual(0.07)
}, 60_000)

it('shows few links that are not there when upsets go on for days and are why somebody does not eat', () => {
  expect(shareOfFalseAlarms({ ...PEOPLE, upsetDays: 120, runs: 500, longSpells: true })).toBeLessThanOrEqual(0.07)
}, 60_000)

it('shows few links that are not there when many taps are forgotten, most of all on upset days', () => {
  expect(shareOfFalseAlarms({ ...PEOPLE, forgotten: 0.3, forgottenWhenUpset: 0.5 })).toBeLessThanOrEqual(0.07)
}, 60_000)
