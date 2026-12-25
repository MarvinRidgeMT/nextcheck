import { findPatterns, type Daily, type PatternDay } from 'engine'
import type { EpisodeRecord, State } from 'log'
import { describe, expect, it } from 'vitest'
import { dayOf } from './days'
import { patternInput } from './patterns'
import { DAY, episode, MINUTE, START, stateWith } from './testing'

const NOW = START
const date = (daysAgo: number) => dayOf(NOW - daysAgo * DAY)
const log = (daysAgo: number, rest: Partial<Daily> = {}): Daily => ({ date: date(daysAgo), same: true, ...rest })
const upset = (daysAgo: number, rest: Partial<EpisodeRecord> = {}): EpisodeRecord => {
  const startedAt = new Date(`${date(daysAgo)}T15:00`).getTime()
  return episode({ id: `upset-${daysAgo}`, startedAt, ended: { at: startedAt + 30 * MINUTE, reason: 'stopped' }, ...rest })
}
const input = (state: Partial<State>) => patternInput(stateWith(state), NOW)
const daysAgo = ({ day }: PatternDay) => Date.parse(date(0)) / DAY - day
const only = (days: PatternDay[]) => {
  expect(days).toHaveLength(1)
  return days[0]!.seen
}

describe('which days are compared', () => {
  it('uses each upset day once, however many upsets there were', () => {
    const { startedAt } = upset(5)
    const later = startedAt + 5 * 60 * MINUTE
    const again = episode({ id: 'again', startedAt: later, ended: { at: later + MINUTE, reason: 'stopped' } })
    expect(input({ episodes: [upset(5), again, upset(2)] }).episodes.map(daysAgo)).toEqual([5, 2])
  })

  it('leaves out an upset that was picked by mistake', () => {
    expect(input({ episodes: [upset(5, { ended: { at: NOW, reason: 'mistake' } })] }).episodes).toEqual([])
  })

  it('takes a day as calm only if somebody said they were their usual self', () => {
    const daily = [log(6), log(5, { same: false }), { date: date(4), ate: true }, log(3)]
    expect(input({ daily }).calmDays.map(daysAgo)).toEqual([6, 3])
  })

  it('never takes a day with an upset as calm, or today, which isn’t over', () => {
    const overnight = upset(4)
    const ended = { at: overnight.startedAt + DAY, reason: 'stopped' }
    const { calmDays } = input({ daily: [log(5), log(4), log(3), log(0)], episodes: [{ ...overnight, ended }] })
    expect(calmDays.map(daysAgo)).toEqual([5])
  })
})

it('keeps the next day as calm when somebody only told the app in the morning that it was over', () => {
  const evening = upset(5)
  const morning = evening.startedAt + 17 * 60 * MINUTE
  const tried = [{ cause: 'noise' as const, result: 'helped' as const, at: evening.startedAt + MINUTE, stillCalm: true }]
  for (const reason of ['calm', 'leftOpen'] as const) {
    const { calmDays } = input({ daily: [log(4)], episodes: [{ ...evening, tried, ended: { at: morning, reason } }] })
    expect(calmDays.map(daysAgo)).toEqual([4])
  }
})

it('finds nothing when the upsets are why somebody didn’t eat', () => {
  // 20 spells of 6 days. They don't eat while they are upset, and eat on every other day.
  const isUpset = (ago: number) => ago % 12 < 6
  const all = Array.from({ length: 240 }, (_, i) => 240 - i)
  const { episodes, calmDays, suspects, seed } = input({
    daily: all.map((ago) => log(ago, { same: !isUpset(ago), ate: !isUpset(ago), drank: true, stool: true })),
    episodes: all.filter(isUpset).map((ago) => upset(ago)),
  })
  expect(findPatterns(episodes, calmDays, suspects, seed)).toEqual([])
})

describe('what came before a day', () => {
  const beforeCalm = (daily: Daily[]) => input({ daily: [...daily, log(1)].toSorted((a, b) => (a.date < b.date ? -1 : 1)) }).calmDays.find((one) => daysAgo(one) === 1)!.seen

  it('is food and drink on the day before, because on the day itself the upset may be why', () => {
    expect(beforeCalm([log(2, { ate: false, drank: true })])).toMatchObject({ noFood: true, noDrink: false })
    expect(only(input({ daily: [log(5, { ate: false })], episodes: [upset(5)] }).episodes)).toEqual({})
  })

  it('is no stool on both of the 2 days before', () => {
    expect(beforeCalm([log(3, { stool: false }), log(2, { stool: false })])).toMatchObject({ noStool: true })
    expect(beforeCalm([log(3, { stool: true }), log(2, { stool: false })])).toMatchObject({ noStool: false })
    expect(beforeCalm([log(2, { stool: true })])).toMatchObject({ noStool: false })
  })

  it('stays unknown when nobody logged it', () => {
    expect(beforeCalm([])).toEqual({})
    expect(beforeCalm([log(2, { stool: false })])).not.toHaveProperty('noStool')
    expect(beforeCalm([log(3, { stool: false }), log(2)])).not.toHaveProperty('noStool')
  })
})

describe('a short night', () => {
  const nights = [8, 8, 9, 8, 7].map((sleepHours, i) => log(10 + i, { sleepHours })).reverse()

  it('is 2 hours less than their own usual, and the text says how long that is', () => {
    const { calmDays, suspects } = input({ daily: [...nights, log(6, { sleepHours: 6 }), log(5, { sleepHours: 7 }), log(4)] })
    const seen = Object.fromEntries(calmDays.map((one) => [daysAgo(one), one.seen.shortNight]))
    expect(seen).toMatchObject({ 6: true, 5: false, 4: undefined })
    expect(suspects.find(({ id }) => id === 'shortNight')!.text).toContain('6 hours')
  })

  it('isn’t looked at when nobody logged sleep', () => {
    expect(input({ daily: [log(4)] }).suspects.map(({ id }) => id)).toEqual(['noStool', 'noFood', 'noDrink'])
  })

  it('stays unknown when the upset was in the night, because the upset may be why', () => {
    const at = new Date(`${date(5)}T03:00`).getTime()
    const daily = [...nights, log(5, { sleepHours: 3 })]
    expect(only(input({ daily, episodes: [upset(5)] }).episodes)).toMatchObject({ shortNight: true })
    expect(only(input({ daily, episodes: [upset(5, { startedAt: at, ended: { at: at + MINUTE, reason: 'stopped' } })] }).episodes)).toEqual({})
  })

  it('ignores a night longer than a day', () => {
    expect(input({ daily: [...nights, log(5, { sleepHours: 80 })] }).calmDays.at(-1)!.seen).toEqual({})
  })
})

it('counts again from the day somebody acted, but only for that link', () => {
  const daily = [9, 8, 7, 4, 3, 2].map((ago) => log(ago, { stool: false, ate: true }))
  const question = { id: 'q', rule: 1 as const, about: 'noStool', text: '?', raisedAt: NOW - 6 * DAY, answer: 'yes' as const, actedAt: NOW - 5 * DAY }
  const { calmDays, actedOn } = input({ daily, questions: [question] })
  const known = (id: string) => calmDays.filter(({ seen }) => seen[id] !== undefined).map(daysAgo)
  expect(known('noStool')).toEqual([2])
  expect(known('noFood')).toEqual([8, 7, 3, 2])
  expect(actedOn).toEqual([{ id: 'noStool', at: NOW - 5 * DAY }])
})
