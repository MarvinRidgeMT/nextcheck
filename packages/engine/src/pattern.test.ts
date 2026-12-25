import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ENOUGH_UPSETS, findPatterns, type PatternDay, type Suspect } from './pattern'

const SHORT_NIGHT: Suspect = { id: 'sleep', text: 'a short night' }
const NO_STOOL: Suspect = { id: 'stool', text: 'no stool for 2 days' }
const BOTH = [SHORT_NIGHT, NO_STOOL]
const SEED = 1

type Seen = PatternDay['seen']
/** An upset every 5 days, with 4 calm days in between. `seen` says what came before each day. */
function record(upsets: number, before: (n: number) => Seen, calm: (day: number) => Seen = () => ({ sleep: false, stool: false })) {
  const episodes = Array.from({ length: upsets }, (_, n) => ({ day: n * 5, seen: before(n) }))
  const calmDays = Array.from({ length: upsets * 5 }, (_, day) => ({ day, seen: calm(day) })).filter(({ day }) => day % 5 !== 0)
  return { episodes, calmDays }
}
const find = ({ episodes, calmDays }: ReturnType<typeof record>, suspects = BOTH, seed = SEED) =>
  findPatterns(episodes, calmDays, suspects, seed)

const LINKED = record(20, () => ({ sleep: true, stool: false }), (day) => ({ sleep: day % 7 === 1, stool: day % 6 === 1 }))

describe('when there is not enough to go on', () => {
  it('says so at 11 upsets, and looks at 12', () => {
    const linked = (n: number) => record(n, () => ({ sleep: true, stool: false }))
    expect(ENOUGH_UPSETS).toBe(12)
    expect(find(linked(11))).toBe('notEnough')
    expect(find(linked(12))).toHaveLength(1)
  })

  it('counts upset days close together once, because one bad spell is not many upsets', () => {
    const { calmDays } = record(40, () => ({}))
    const inARow = Array.from({ length: 40 }, (_, day) => ({ day: 60 + day, seen: { sleep: true, stool: false } }))
    expect(findPatterns(inARow, calmDays, BOTH, SEED)).toBe('notEnough')
  })

  it('says so when nobody logged calm days near the upsets', () => {
    const { episodes, calmDays } = LINKED
    expect(findPatterns(episodes, [], BOTH, SEED)).toBe('notEnough')
    const farAway = calmDays.map((one) => ({ ...one, day: one.day + 200 }))
    expect(findPatterns(episodes, farAway, BOTH, SEED)).toBe('notEnough')
  })

  it('says so when nobody knows what came before the upsets', () => {
    expect(find(record(30, () => ({})))).toBe('notEnough')
    expect(find(record(30, (n) => (n < 11 ? { sleep: true } : {})))).toBe('notEnough')
  })
})

describe('a link', () => {
  it('is found when something came before most upsets and few calm days', () => {
    const found = find(LINKED)
    expect(found).toMatchObject([{ suspect: 'sleep', episodes: 20 }])
    const [pattern] = found as Exclude<typeof found, 'notEnough'>
    expect(pattern!.chance).toBeGreaterThan(0)
    expect(pattern!.chance).toBeLessThanOrEqual(0.05)
    expect(pattern!.text).toMatch(/a short night.* 20 of 20 upset days.* of \d+ calm days/)
  })

  it('is not made of something that comes before upsets less often', () => {
    expect(find(record(30, () => ({ sleep: false, stool: false }), () => ({ sleep: true, stool: false })))).toEqual([])
  })

  it('is not made of something that always or never happens', () => {
    expect(find(record(30, () => ({ sleep: true, stool: false }), () => ({ sleep: true, stool: false })))).toEqual([])
  })

  it('leaves out what nobody knows, and never reads it as "no"', () => {
    const { episodes } = LINKED
    const calmDays = LINKED.calmDays.filter(({ day }) => day % 5 !== 1) // the day after an upset is never compared
    const known = findPatterns(episodes, calmDays, [SHORT_NIGHT], SEED)
    const text = (known as Exclude<typeof known, 'notEnough'>)[0]!.text
    const calmUnknown = calmDays.map((one, i) => (i % 2 ? one : { ...one, seen: {} }))
    const partly = findPatterns(episodes, calmUnknown, [SHORT_NIGHT], SEED)
    const total = (from: string) => Number(/of (\d+) calm/.exec(from)![1])
    expect(total(text)).toBe(calmDays.length)
    expect(total((partly as Exclude<typeof partly, 'notEnough'>)[0]!.text)).toBe(calmDays.length / 2)
  })

  it('never uses a day with an upset as a calm one, even one that was not counted', () => {
    const { episodes, calmDays } = LINKED
    const more = [...episodes, ...episodes.map(({ day }) => ({ day: day + 1, seen: { sleep: true, stool: false } }))]
    // Day 2 is out as well: what came before it could be from the upset on day 1.
    expect(findPatterns(more, calmDays, BOTH, SEED))
      .toEqual(findPatterns(episodes, calmDays.filter(({ day }) => day % 5 > 2), BOTH, SEED))
  })

  it('is not made of what an upset did, like not eating on every day of a long bad spell', () => {
    const spells = Array.from({ length: 20 }, (_, n) => Array.from({ length: 6 }, (_, i) => ({ day: n * 12 + i, seen: { sleep: i > 0 } }))).flat()
    const calmDays = Array.from({ length: 240 }, (_, day) => ({ day, seen: { sleep: false } })).filter(({ day }) => day % 12 > 5)
    expect(findPatterns(spells, calmDays, [SHORT_NIGHT], SEED)).toEqual([])
  })

  it('can look back more than 1 day for an earlier upset', () => {
    const { episodes, calmDays } = LINKED
    const twoDays = { ...SHORT_NIGHT, daysBack: 2 }
    expect(findPatterns(episodes, calmDays, [twoDays], SEED))
      .toEqual(findPatterns(episodes, calmDays.filter(({ day }) => day % 5 > 2), [SHORT_NIGHT], SEED))
  })
})

it('gives every phone the same answer, whatever order the days are in', () => {
  const any = record(16, (n) => ({ sleep: n % 3 > 0, stool: n % 4 === 0 }), (day) => ({ sleep: day % 3 === 0, stool: day % 5 === 1 }))
  const expected = find(any)
  fc.assert(fc.property(
    fc.shuffledSubarray(any.episodes, { minLength: 16 }), fc.shuffledSubarray(any.calmDays, { minLength: any.calmDays.length }),
    (episodes, calmDays) => { expect(findPatterns(episodes, calmDays, BOTH, SEED)).toEqual(expected) },
  ), { numRuns: 20 })
})

it('looks at no more than 4 suspects, because each one more makes a real link harder to see', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, text: id }))
  expect(() => findPatterns([], [], five, SEED)).toThrow('4')
})

it('says what was seen, never what it means', () => {
  const found = find(LINKED) as Exclude<ReturnType<typeof find>, 'notEnough'>
  expect(found[0]!.text).toContain('Only upset days 4 or more days apart are counted.')
  expect(found[0]!.text).not.toMatch(/caus|because|diagnos|medicine|proof|prove|\bno link\b/i)
})
