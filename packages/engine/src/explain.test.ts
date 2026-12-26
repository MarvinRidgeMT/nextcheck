import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { explain } from './explain'
import { anyCause, anyFacts } from './testing'
import type { CauseId, Facts } from './types'

const plain = { painGuard: false, secondLook: false, painSigns: false }

describe('reasons', () => {
  it.each<[CauseId, Facts, string]>([
    ['constipation', { daysSinceStool: 3 }, 'No stool logged for 3 days.'],
    ['hunger', { hoursSinceMeal: 6.2 }, 'The last meal was about 6 hours ago.'],
    ['reflux', { hoursSinceMeal: 0.4 }, 'The last meal was less than an hour ago.'],
    ['reflux', { hoursSinceMeal: 1.2 }, 'The last meal was about 1 hour ago.'],
    ['toilet', { hoursSinceToilet: 5 }, 'The last toilet trip or change was about 5 hours ago.'],
    ['tired', { sleepHours: 4 }, 'They slept about 4 hours.'],
    ['fever', { feverC: 38.5 }, 'Their temperature was 38.5 °C (101.3 °F).'],
    ['noise', { loud: true }, 'It is loud where they are.'],
  ])('%s: %o', (cause, facts, sentence) => {
    expect(explain(cause, facts, plain)).toEqual([sentence])
  })

  it('never uses a fact that counts against the cause, or says nothing about it', () => {
    const facts: Facts = { daysSinceStool: 0, loud: true }
    expect(explain('constipation', facts, plain))
      .toEqual(['Nothing you entered points to this one. It’s our next best guess.'])
  })

  it('puts the fact that raised the cause most first', () => {
    expect(explain('urinary', { hoursSinceToilet: 9, feverC: 38.5 }, plain)).toEqual([
      'The last toilet trip or change was about 9 hours ago.',
      'Their temperature was 38.5 °C (101.3 °F).',
    ])
  })

  it('mentions pain signs for a pain check only, in order of how much they raised it', () => {
    const signs = { ...plain, painSigns: true }
    expect(explain('teeth', {}, signs)).toEqual(['Their signs of pain are showing.'])
    expect(explain('hunger', {}, signs)).toEqual(['Nothing you entered points to this one. It’s our next best guess.'])
    expect(explain('constipation', { daysSinceStool: 3 }, signs))
      .toEqual(['No stool logged for 3 days.', 'Their signs of pain are showing.'])
    expect(explain('ear', { feverC: 38.5 }, signs)[0]).toBe('Their signs of pain are showing.')
  })

  it('keeps both facts when there is also a note', () => {
    const reasons = explain('urinary', { hoursSinceToilet: 9, feverC: 38.5 }, { ...plain, secondLook: true })
    expect(reasons).toHaveLength(3)
  })

  it('always gives a reason, and never more than two facts plus one note', async () => {
    await fc.assert(fc.property(anyCause, anyFacts, fc.boolean(), fc.constantFrom('painGuard', 'secondLook', 'none'), (cause, facts, painSigns, note) => {
      const reasons = explain(cause, facts, { painSigns, painGuard: note === 'painGuard', secondLook: note === 'secondLook' })
      expect(reasons.length).toBeGreaterThanOrEqual(1)
      expect(reasons.length).toBeLessThanOrEqual(note === 'none' ? 2 : 3)
      expect(new Set(reasons).size).toBe(reasons.length)
    }))
  })
})
