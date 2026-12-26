import { ENOUGH_UPSETS, type Facts } from 'engine'
import { checkEvent, replay, type Event } from 'log'
import { describe, expect, it } from 'vitest'
import { changesNow, dayOf } from './days'
import { CHOICES } from './facts'
import { knownBefore, upsetsIn } from './history'
import { mayasEvents } from './maya'
import { questionFor } from './questions'
import { viewOf } from './search'
import { DAY, THIS_PHONE } from './testing'

const at = (...parts: [number, number, number, number, number]) => new Date(...parts).getTime()
const TIMES = {
  'in the afternoon': at(2026, 11, 26, 15, 0),
  'just after midnight': at(2026, 11, 26, 0, 1),
  'just before midnight': at(2026, 11, 26, 23, 59),
  'at new year': at(2027, 0, 1, 9, 0),
  'after the clocks went forward': at(2027, 2, 20, 9, 0),
  'after the clocks went back': at(2027, 10, 12, 9, 0),
}
const PAIN = ['ear', 'teeth', 'constipation', 'reflux', 'injury', 'fever', 'urinary']

const eventsAt = (now: number): Event[] => mayasEvents(now).map((event, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, circleId: THIS_PHONE, deviceId: THIS_PHONE,
  clock: `${String(event.at).padStart(15, '0')}:00000:${THIS_PHONE}`, type: event.type, data: event.data,
}))

describe.each(Object.entries(TIMES))('Maya’s made-up record, opened %s', (_, now) => {
  const events = eventsAt(now)
  const state = replay(events)
  const upsets = upsetsIn(state.episodes)

  it('is made of normal events, in order, and all of them count', () => {
    events.forEach((event) => expect(() => checkEvent(event)).not.toThrow())
    expect(state.ignored).toEqual([])
    expect(events.map(({ clock }) => clock)).toEqual(events.map(({ clock }) => clock).toSorted())
  })

  it('ends before now, so what is done in the demo comes after it', () => {
    expect(Math.max(...mayasEvents(now).map((event) => event.at))).toBeLessThan(now)
  })

  it('has about 3 weeks of daily logs up to yesterday, with a missing day like a real one', () => {
    const dates = state.daily.map(({ date }) => date).filter((date) => date !== dayOf(now))
    expect(dates.at(-1)).toBe(dayOf(new Date(now).setDate(new Date(now).getDate() - 1)))
    expect(dates[0]).toBe(dayOf(new Date(now).setDate(new Date(now).getDate() - 21)))
    expect(dates).toHaveLength(20)
  })

  it('has only breakfast in for today, and not before anyone would be up', () => {
    const today = state.daily.find(({ date }) => date === dayOf(now))
    expect(today).toEqual(new Date(now).getHours() < 8 ? undefined : { date: dayOf(now), ate: true, drank: true })
  })

  it('never puts anyone before 911 in the family’s plan', () => {
    expect(state.profile.plan).toMatch(/^In an emergency, call 911 first\./)
  })

  it('has everything about her filled in', () => {
    expect(Object.keys(state.profile).sort())
      .toEqual(['happy', 'helps', 'name', 'pain', 'pastCauses', 'phones', 'plan', 'upset', 'usual'])
    expect(state.profile.name).toBe('Maya')
    state.profile.phones!.forEach((phone) => expect(phone).toMatch(/555-01\d\d$/)) // numbers kept free for stories
  })

  it('has a few past searches, all finished, and different endings', () => {
    expect(state.openEpisode).toBeNull()
    expect(upsets.map(({ outcome }) => outcome)).toEqual(['calm', 'calm', 'noCause', 'calm'])
    expect(upsets.length).toBeLessThan(ENOUGH_UPSETS) // so Patterns says there isn't enough yet
  })

  it('follows the app’s own rule: a pain check within the first two completed ones', () => {
    for (const { tried } of upsets) {
      const done = tried.filter(({ result }) => result !== 'couldntTry').slice(0, 2)
      expect(done.some(({ cause }) => PAIN.includes(cause))).toBe(true)
    }
  })

  it('only tried what the app would have offered then, going by what it knew', () => {
    for (const { startedAt, tried, ...episode } of state.episodes) {
      const known = knownBefore(state, startedAt)
      tried.forEach(({ cause, at }, i) => {
        const before = { ...episode, startedAt, ended: undefined, tried: tried.slice(0, i), claims: [] }
        const view = viewOf(before as never, THIS_PHONE, at - 6 * 60_000, undefined, known)
        expect(view.name === 'offer' && view.options.map((one) => one.cause)).toContain(cause)
      })
    }
  })

  it('agrees with itself: upset days weren’t usual days, and the last poop is what the search said', () => {
    for (const episode of state.episodes) {
      const date = dayOf(episode.startedAt)
      expect(state.daily.find((day) => day.date === date)?.same).toBe(false)
      const { daysSinceStool } = episode.facts
      if (daysSinceStool === undefined) continue
      const last = state.daily.findLast((day) => day.date < date && day.stool)!.date
      expect((Date.parse(date) - Date.parse(last)) / DAY).toBe(daysSinceStool)
    }
  })

  it('only has facts in it that somebody could have tapped', () => {
    const FIELD = { hoursSinceMeal: 'meal', hoursSinceToilet: 'toilet', daysSinceStool: 'stool', sleepHours: 'sleep' } as const
    for (const { facts } of state.episodes) {
      for (const [fact, value] of Object.entries(facts)) {
        expect(CHOICES[FIELD[fact as keyof typeof FIELD]].map(([choice]) => Number(choice)), fact).toContain(value)
      }
    }
  })

  it('shows one thing that is different now, and a question for the doctor', () => {
    expect(changesNow(state, now).map(({ signal, days }) => [signal, days])).toEqual([['stool', 3]])
    expect(questionFor(state, now)).toMatchObject({ rule: 2, about: 'constipation' })
  })

  it('starts a new search from what helped her before, and is surer once somebody says when she last pooped', () => {
    const offerFor = (facts: Facts) => {
      const episode = { id: 'new', startedAt: now, facts, painSigns: false, tried: [], claims: [], redFlags: [] }
      return viewOf(episode, THIS_PHONE, now, undefined, knownBefore(state, now))
    }
    const before = 'They calmed down after this 2 times before.'
    expect(offerFor({})).toMatchObject({
      name: 'offer', sureness: 'close', options: [{ cause: 'constipation', reasons: [before] }, { cause: 'toilet' }],
    })
    expect(offerFor({ daysSinceStool: 3 })).toMatchObject({
      name: 'offer', sureness: 'good', options: [{ cause: 'constipation', reasons: ['No stool logged for 3 days or more.', before] }],
    })
  })
})
