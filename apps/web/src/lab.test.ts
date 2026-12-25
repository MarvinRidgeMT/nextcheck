import { expect, it } from 'vitest'
import saved from '../public/sim.json'
import { inWords, percent, readResults, verdict } from './lab'

it('says who did better, and calls a gap under 2 points about the same', () => {
  expect(verdict(0.42, 0.48)).toBe('lost')
  expect(verdict(0.58, 0.53)).toBe('won')
  expect(verdict(0.46, 0.45)).toBe('about the same')
})

it('says out loud where the app lost, in the results we saved', () => {
  const text = inWords(readResults(saved)).join(' ')
  expect(text).toContain('Within 30 minutes, the app solved 42%. One caregiver solved 48%, and two solved 55%. The app lost to both.')
  expect(text).toContain('When it was pain, the app solved 41% within 30 minutes. One caregiver solved 45%, and two solved 53%. The app lost to both.')
  expect(text).toContain('Within 60 minutes, the app solved 58%. One caregiver solved 53%, and two solved 64%. The app won against one, but lost to two.')
})

it('refuses results that aren’t labelled as simulated', () => {
  expect(() => readResults({ ...saved, simulated: false })).toThrow()
  expect(() => readResults(null)).toThrow()
  expect(() => readResults({ ...saved, patterns: { ...saved.patterns, twoDays: [] } })).toThrow()
  expect(() => readResults({ simulated: true, rows: [] })).toThrow()
})

it('never rounds up to all of them, or down to none', () => {
  expect([0, 0.002, 0.42, 0.995, 1].map(percent)).toEqual(['0%', 'under 1%', '42%', 'over 99%', '100%'])
})
