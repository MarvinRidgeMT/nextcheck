import { CATALOG, CAUSES, DEFAULT_PRIOR, type CauseId, type Tried } from 'engine'
import { describe, expect, it } from 'vitest'
import { app, oneCaregiver, twoCaregivers, type Searcher } from './caregivers'
import type { Person } from './world'

const person = (rest: Partial<Person> = {}): Person => ({
  cause: 'other', facts: {}, painSigns: false, clues: [null, null], finds: () => false, ...rest,
})

/** The first `count` checks when nothing helps. */
function firstChecks(searcher: Searcher, count: number): CauseId[] {
  return Array.from({ length: count }).reduce<Tried[]>((tried) => {
    const { check } = searcher(tried, tried.length * 5)
    return [...tried, { cause: check!, result: 'didntHelp', at: tried.length * 5 * 60_000 }]
  }, []).map((t) => t.cause)
}

describe('a sensible caregiver', () => {
  it('starts with the clue they can see', () => {
    expect(firstChecks(oneCaregiver(person({ clues: ['urinary', null] })), 1)).toEqual(['urinary'])
  })

  it('then follows the facts that stand out', () => {
    const facts = { daysSinceStool: 4, hoursSinceMeal: 6, loud: true }
    const checks = firstChecks(oneCaregiver(person({ facts, clues: ['wants', null] })), 4)
    expect(checks[0]).toBe('wants')
    expect(checks.slice(1).toSorted()).toEqual(['constipation', 'hunger', 'noise'])
  })

  it('does pain checks early when pain signs are showing', () => {
    const [first, second] = firstChecks(oneCaregiver(person({ painSigns: true, facts: { hoursSinceMeal: 6 } })), 2)
    expect([CATALOG[first!].group, CATALOG[second!].group]).toEqual(['pain', 'pain'])
  })

  it('goes through everything once, then looks again', () => {
    const checks = firstChecks(oneCaregiver(person()), 26)
    expect(checks.slice(0, 13).toSorted()).toEqual(CAUSES.toSorted())
    expect(checks.slice(13)).toEqual(checks.slice(0, 13))
  })

  it('has no rule for when to get help', () => {
    expect(oneCaregiver(person())([], 59).getHelp).toBe(false)
  })
})

describe('two caregivers', () => {
  it('start over after 4 checks, from what the second one sees', () => {
    const someone = person({ clues: ['wants', 'ear'] })
    const checks = firstChecks(twoCaregivers(someone), 6)
    expect(checks.slice(0, 4)).toEqual(firstChecks(oneCaregiver(someone), 4))
    expect(checks[4]).toBe('ear')
    expect(checks.slice(0, 4)).toContain(checks[5])
  })
})

describe('the app', () => {
  const beliefs = { prior: DEFAULT_PRIOR, catalog: CATALOG }

  it('does a pain check within the first two, and never sees the behaviour clue', () => {
    const checks = firstChecks(app(person({ clues: ['wants', 'wants'] }), beliefs), 8)
    expect(checks.slice(0, 2).some((cause) => CATALOG[cause].group === 'pain')).toBe(true)
    expect(checks).toEqual(firstChecks(app(person(), beliefs), 8))
  })

  it('says to get help at 30 minutes', () => {
    const search = app(person(), beliefs)
    expect(search([], 29).getHelp).toBe(false)
    expect(search([], 30).getHelp).toBe(true)
  })
})
