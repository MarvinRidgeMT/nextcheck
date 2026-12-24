import { CATALOG, CAUSES, DEFAULT_PRIOR } from 'engine'
import { describe, expect, it } from 'vitest'
import { makePerson, wrongBeliefs, type Person } from './world'

// Tests use their own seed. Seed 1 is for tuning and seed 2 is the reported result.
const SEED = 99
const people = Array.from({ length: 20_000 }, (_, i) => makePerson(SEED, i))
const share = (some: Person[], is: (person: Person) => boolean) => some.filter(is).length / some.length

describe('the made-up people', () => {
  it('are the same for the same seed, and different for the next one', () => {
    const summary = (seed: number, index: number) => {
      const { cause, facts, painSigns, clues } = makePerson(seed, index)
      return JSON.stringify([cause, facts, painSigns, clues])
    }
    expect(summary(1, 7)).toBe(summary(1, 7))
    const seedOne = new Set(Array.from({ length: 500 }, (_, i) => summary(1, i)))
    const shared = Array.from({ length: 500 }, (_, i) => summary(2, i)).filter((person) => seedOne.has(person))
    expect(shared).toEqual([])
  })

  it('have a cause that is not on the list 15% of the time', () => {
    expect(share(people, (p) => p.cause === 'other')).toBeCloseTo(0.15, 1.7)
  })

  it('have each listed cause about as often as the engine starts out believing', () => {
    for (const cause of CAUSES) {
      expect(Math.abs(share(people, (p) => p.cause === cause) - DEFAULT_PRIOR[cause]), cause).toBeLessThan(0.01)
    }
  })

  it('have some facts nobody knows, left out rather than guessed', () => {
    for (const fact of ['hoursSinceMeal', 'hoursSinceToilet', 'daysSinceStool', 'sleepHours', 'feverC'] as const) {
      const known = share(people, (p) => fact in p.facts)
      expect(known, fact).toBeGreaterThan(0.2)
      expect(known, fact).toBeLessThan(0.9)
    }
  })

  it('show pain signs more often when the cause is a pain', () => {
    const isPain = (p: Person) => p.cause !== 'other' && CATALOG[p.cause].group === 'pain'
    expect(share(people.filter(isPain), (p) => p.painSigns)).toBeGreaterThan(0.4)
    expect(share(people.filter((p) => !isPain(p)), (p) => p.painSigns)).toBeLessThan(0.25)
  })
})

describe('looking for the cause', () => {
  it('only ever works on the real cause, about as often as the catalog says', () => {
    const constipated = people.filter((p) => p.cause === 'constipation')
    expect(share(constipated, (p) => p.finds('constipation', 1))).toBeCloseTo(CATALOG.constipation.finds, 1)
    expect(share(constipated, (p) => p.finds('ear', 1))).toBe(0)
    expect(share(people.filter((p) => p.cause === 'other'), (p) => CAUSES.some((cause) => p.finds(cause, 1)))).toBe(0)
  })

  it('gives the same answer for the same look, whoever asks, and a new chance on the next look', () => {
    const constipated = people.filter((p) => p.cause === 'constipation')
    for (const p of constipated.slice(0, 50)) expect(p.finds('constipation', 1)).toBe(p.finds('constipation', 1))
    const missed = constipated.filter((p) => !p.finds('constipation', 1))
    expect(share(missed, (p) => p.finds('constipation', 2))).toBeCloseTo(CATALOG.constipation.finds, 1)
  })
})

describe('wrongBeliefs', () => {
  it('are exactly the shipped numbers when wrong by 0', () => {
    const { prior, catalog } = wrongBeliefs(SEED, 1, 0)
    for (const cause of CAUSES) {
      expect(prior[cause]).toBeCloseTo(DEFAULT_PRIOR[cause], 12)
      expect(catalog[cause].minutes).toBeCloseTo(CATALOG[cause].minutes, 12)
      expect(catalog[cause].finds).toBeCloseTo(CATALOG[cause].finds, 12)
    }
  })

  it('get further from the truth as wrongness grows, and stay possible', () => {
    const distance = (wrongness: number) => {
      const all = Array.from({ length: 200 }, (_, i) => wrongBeliefs(SEED, i, wrongness))
      for (const { prior, catalog } of all) {
        expect(Object.values(prior).reduce((sum, p) => sum + p, 0)).toBeCloseTo(1, 9)
        for (const cause of CAUSES) {
          expect(catalog[cause].finds).toBeGreaterThan(0)
          expect(catalog[cause].finds).toBeLessThan(1)
          expect(catalog[cause].group).toBe(CATALOG[cause].group)
        }
      }
      return all.reduce((sum, { catalog }) => sum + Math.abs(Math.log(catalog.ear.minutes / CATALOG.ear.minutes)), 0)
    }
    expect(distance(0.4)).toBeGreaterThan(0)
    expect(distance(0.8)).toBeCloseTo(2 * distance(0.4), 6)
  })
})
