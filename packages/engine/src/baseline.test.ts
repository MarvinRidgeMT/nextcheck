import { describe, expect, it } from 'vitest'
import { changes } from './baseline'
import type { Daily } from './types'

const date = (day: number) => new Date(Date.UTC(2026, 10, 1 + day)).toISOString().slice(0, 10)
/** One entry a day from day 0. null = nobody logged that day. */
const log = (days: (Omit<Daily, 'date'> | null)[]): Daily[] =>
  days.flatMap((taps, day) => (taps ? [{ date: date(day), ...taps }] : []))
const times = <T,>(count: number, value: T): T[] => Array.from({ length: count }, () => value)
/** The changes on the last day, given every day before it. */
const lastDay = (days: (Omit<Daily, 'date'> | null)[], interview = {}) => {
  const all = log(days)
  return changes(all.slice(0, -1), all.at(-1)!, interview)
}
const usual = { usual: { date: date(0), ate: true, drank: true, sleepHours: 8, stool: true } }

describe('yes or no taps', () => {
  it('flag what is under 10% likely for this person', () => {
    expect(lastDay([...times(10, { ate: true }), { ate: false }])).toMatchObject([{ signal: 'ate', days: 1 }])
  })

  it('leave alone what this person often does', () => {
    expect(lastDay([...times(9, { ate: true }), { ate: false }, { ate: false }, ...times(3, { ate: true }), { ate: false }])).toEqual([])
    // 1 day in 10 is exactly 10%, not under it.
    expect(lastDay([{ ate: false }, ...times(9, { ate: true }), { ate: false }])).toEqual([])
  })

  it('count the days in a row, without letting those days become the new normal', () => {
    expect(lastDay([...times(10, { drank: true }), ...times(4, { drank: false })])).toMatchObject([{ signal: 'drank', days: 4 }])
  })

  it('flag "not as usual", but never "as usual"', () => {
    expect(lastDay([...times(8, { same: true }), { same: false }])).toMatchObject([{ signal: 'same', days: 1 }])
    expect(lastDay([...times(8, { same: false }), { same: true }])).toEqual([])
  })
})

describe('hours of sleep', () => {
  const nights = [8, 7, 8, 9, 8, 7.5, 8.5, 8].map((sleepHours) => ({ sleepHours }))

  it('are flagged far from their middle value, either way', () => {
    expect(lastDay([...nights, { sleepHours: 3 }])).toMatchObject([{ signal: 'sleepHours', days: 1 }])
    expect(lastDay([...nights, { sleepHours: 13 }])).toMatchObject([{ signal: 'sleepHours', days: 1 }])
    expect(lastDay([...nights, { sleepHours: 6 }])).toEqual([])
  })

  it('need a bigger change for someone whose sleep varies a lot', () => {
    const uneven = [4, 11, 6, 9, 5, 10, 8, 8].map((sleepHours) => ({ sleepHours }))
    expect(lastDay([...uneven, { sleepHours: 3 }])).toEqual([])
  })

  it('flag exactly at 2.5 times the spread', () => {
    // Every night the same, so the spread is only the 1-hour floor.
    const same = times(7, { sleepHours: 8 })
    expect(lastDay([...same, { sleepHours: 5.5 }])).toHaveLength(1)
    expect(lastDay([...same, { sleepHours: 5.6 }])).toEqual([])
  })

  it('are described truthfully when the nights differ', () => {
    const text = (...hours: number[]) => lastDay([...nights, ...hours.map((sleepHours) => ({ sleepHours }))])[0]!.text
    expect(text(4, 3, 1)).toBe('This is different for them: less sleep than usual, 3 days in a row. The last was about 1 hour. Usually it is about 8.')
    expect(text(14)).toBe('This is different for them: more sleep than usual today. The last was about 14 hours. Usually it is about 8.')
    expect(text(0.2)).toContain('The last was less than an hour.')
  })

  it('over 24 are a typo, so they count as not logged', () => {
    expect(lastDay([...nights, { sleepHours: 80 }])).toEqual([])
  })

  it('do not join a short night to a long one', () => {
    expect(lastDay([...nights, { sleepHours: 2 }, { sleepHours: 14 }])).toMatchObject([{ days: 1 }])
  })
})

describe('stool', () => {
  it('is flagged when it is much later than usual, with the days since', () => {
    const daily = times(8, { stool: true })
    expect(lastDay([...daily, ...times(2, { stool: false })])).toEqual([])
    expect(lastDay([...daily, ...times(3, { stool: false })])).toMatchObject([{ signal: 'stool', days: 3 }])
  })

  it('waits longer for someone who usually goes every few days', () => {
    const everyFour = Array.from({ length: 16 }, (_, day) => ({ stool: day % 4 === 0 }))
    expect(lastDay([...everyFour, { stool: true }, ...times(4, { stool: false })])).toEqual([])
    expect(lastDay([...everyFour, { stool: true }, ...times(9, { stool: false })])).toMatchObject([{ signal: 'stool', days: 9 }])
  })

  it('is never flagged for having one', () => {
    expect(lastDay([...times(8, { stool: false }), { stool: true }])).toEqual([])
  })
})

describe('missing days', () => {
  it('are not "no": a day nobody logged ends the count', () => {
    expect(lastDay([...times(8, { stool: true }), { stool: false }, { stool: false }, null, { stool: false }])).toEqual([])
    expect(lastDay([...times(10, { ate: true }), { ate: false }, null, { ate: false }])).toMatchObject([{ days: 1 }])
  })

  it('do not hide a change that was already going on', () => {
    expect(lastDay([...times(30, { ate: true }), ...times(5, { ate: false }), null, { ate: false }])).toMatchObject([{ signal: 'ate', days: 1 }])
    expect(lastDay([...times(10, { ate: true }), ...times(2, { ate: false }), null, ...times(5, { ate: false })])).toMatchObject([{ signal: 'ate', days: 5 }])
    expect(lastDay([...times(8, { sleepHours: 8 }), ...times(9, { sleepHours: 3 }), null, { sleepHours: 3 }])).toMatchObject([{ signal: 'sleepHours', days: 1 }])
    expect(lastDay([...times(8, { stool: true }), ...times(12, { stool: false }), null, ...times(3, { stool: false })])).toMatchObject([{ signal: 'stool', days: 3 }])
  })

  it('are not "no": a tap nobody made is not a change', () => {
    expect(lastDay([...times(10, { ate: true, drank: true, sleepHours: 8, stool: true }), {}], usual)).toEqual([])
  })

  it('do not count towards the 7 days', () => {
    // 10 days logged, but sleep on only 3 of them.
    const days = [...times(7, { ate: true }), ...times(3, { ate: true, sleepHours: 4 }), { sleepHours: 4 }]
    expect(lastDay(days, usual)).toMatchObject([{ signal: 'sleepHours', text: expect.stringContaining('what the family said is usual') }])
  })
})

describe('under 7 days of logs', () => {
  it('compares with the interview, and says so', () => {
    const found = lastDay([...times(3, { ate: true }), { ate: false, sleepHours: 4 }], usual)
    expect(found.map((change) => change.signal)).toEqual(['ate', 'sleepHours'])
    for (const { text } of found) expect(text).toContain('what the family said is usual')
  })

  it('stops using the interview once there are 7 days from before the change', () => {
    // The interview says they always eat. Their own week says otherwise.
    const week = [false, true, false, true, false, false, true].map((ate) => ({ ate }))
    expect(lastDay([...week, { ate: false }], usual)).toEqual([])
    const [change] = lastDay([...times(7, { ate: true }), { ate: false }], usual)
    expect(change!.text).not.toContain('what the family said is usual')
  })

  it('does not drop a change just because it has lasted into the second week', () => {
    for (const daysWithout of [2, 3, 4, 8]) {
      expect(lastDay([...times(4, { ate: true }), ...times(daysWithout, { ate: false })], usual))
        .toMatchObject([{ signal: 'ate', days: daysWithout, text: expect.stringContaining('what the family said is usual') }])
    }
  })

  it('stops believing the interview after 14 days that all disagree with it', () => {
    const nights = (count: number) => lastDay(times(count, { sleepHours: 5 }), usual)
    expect(nights(14)).toMatchObject([{ signal: 'sleepHours', days: 14 }])
    expect(nights(15)).toEqual([])
    expect(nights(60)).toEqual([])
  })

  it('says nothing when the interview has no answer either', () => {
    expect(lastDay([{ ate: true }, { ate: false, drank: false, sleepHours: 2, stool: false }])).toEqual([])
  })

  it('believes "not as usual" from the first day', () => {
    expect(lastDay([{ same: false }])).toMatchObject([{ signal: 'same', days: 1 }])
  })
})

describe('the history given', () => {
  it('may include today, later days, or be out of order', () => {
    const all = log([...times(10, { ate: true }), { ate: false }, { ate: false }])
    const today = all[10]!
    expect(changes(all.toReversed(), today, {})).toEqual(changes(all.slice(0, 10), today, {}))
  })

  it('is not changed', () => {
    const all = Object.freeze(log([{ ate: true }, { ate: true }]).toReversed()) as Daily[]
    expect(() => changes(all, { date: date(5), ate: true }, {})).not.toThrow()
  })
})

it('says it is different for them, in plain words', () => {
  const texts = lastDay([
    ...times(8, { ate: true, drank: true, sleepHours: 8, stool: true, same: true }),
    ...times(3, { ate: false, drank: false, sleepHours: 3, stool: false, same: false }),
  ]).map((change) => change.text)
  expect(texts).toEqual([
    'This is different for them: not eating, 3 days in a row.',
    'This is different for them: not drinking, 3 days in a row.',
    'This is different for them: less sleep than usual, 3 days in a row. The last was about 3 hours. Usually it is about 8.',
    'This is different for them: no stool, 3 days in a row.',
    'This is different for them: not their usual self, 3 days in a row.',
  ])
  expect(lastDay([...times(8, { ate: true }), { ate: false }])[0]!.text).toBe('This is different for them: not eating today.')
})

it('does not flag eating or drinking when the family said it is not every day', () => {
  const sometimes = { usual: { date: date(0), ate: false, drank: false } }
  expect(lastDay(times(4, { ate: true, drank: true }), sometimes)).toEqual([])
})

describe('the first day of a change', () => {
  it('stays the same when a day in the middle was not logged', () => {
    for (const [normal, odd] of [[{ ate: true }, { ate: false }], [{ stool: true }, { stool: false }]]) {
      const change = (missing: null | object) => lastDay([...times(8, normal!), ...times(3, odd!), missing, ...times(3, odd!)])
      expect(change(odd!)).toMatchObject([{ days: 7, from: date(8) }])
      expect(change(null)).toMatchObject([{ days: 3, from: date(8) }])
    }
  })
})

it('keeps less sleep and more sleep apart', () => {
  const sleep = (hours: number) => lastDay([...times(8, { sleepHours: 8 }), { sleepHours: hours }])[0]!.about
  expect(sleep(2)).not.toBe(sleep(15))
  expect(lastDay([...times(8, { ate: true }), { ate: false }])[0]!.about).toBe('ate')
})
