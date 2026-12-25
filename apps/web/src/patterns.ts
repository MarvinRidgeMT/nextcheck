import type { Daily, PatternDay, Suspect } from 'engine'
import type { State } from 'log'
import { dayOf } from './days'
import { upsetsIn, type Upset } from './history'
import { hours } from './screens/Pick'

const DAY = 86_400_000
/** This many hours less than their usual night is a short one. Our guess. */
const LESS_SLEEP = 2
/** An upset that starts before this hour may be why the night was short, instead of the other way round. Our guess. */
const NIGHT_ENDS_AT = 6
/** The same on every phone, so phones in the same time zone find the same links. */
const SEED = 1

export interface PatternInput {
  /** Days with an upset. One that goes on overnight has more than one. */
  episodes: PatternDay[]
  /** Days when somebody said they were their usual self, and no upset was saved. */
  calmDays: PatternDay[]
  suspects: Suspect[]
  seed: number
  /** Links that somebody acted on, and when. Only later days count for those. */
  actedOn: { id: string; at: number }[]
}

/** What the pattern finder compares, from the shared record. A tap nobody made stays unknown. */
export function patternInput({ daily, episodes, questions }: Pick<State, 'daily' | 'episodes' | 'questions'>, now: number): PatternInput {
  const logged = new Map(daily.map((day) => [day.date, day]))
  const shortNight = shortNightFor(daily)
  const suspects = [
    ...(shortNight === undefined ? [] : [{ id: 'shortNight', text: `a night with ${hours(shortNight)} of sleep or less` }]),
    { id: 'noStool', text: 'no poop for 2 days or more', daysBack: 2 },
    { id: 'noFood', text: 'a day without eating' },
    { id: 'noDrink', text: 'a day without drinking' },
  ]
  const actedOn = suspects.flatMap(({ id }) => {
    const times = questions.filter((one) => one.rule === 1 && one.about === id && one.answer === 'yes').map((one) => one.actedAt ?? one.raisedAt)
    return times.length > 0 ? [{ id, at: Math.max(...times) }] : []
  })
  const toDay = (date: string, isNightUpset = false): PatternDay => {
    const before = whatCameBefore(date, logged, isNightUpset ? undefined : shortNight)
    const isNew = (id: string) => actedOn.every((one) => one.id !== id || date > dayOf(one.at))
    return { day: dayNumber(date), seen: Object.fromEntries(Object.entries(before).filter(([id, value]) => value !== undefined && isNew(id))) }
  }

  const upsets = upsetsIn(episodes)
  const startedInNight = new Set(upsets.filter(({ startedAt }) => new Date(startedAt).getHours() < NIGHT_ENDS_AT).map(({ startedAt }) => dayOf(startedAt)))
  const upsetDates = new Set(upsets.flatMap(datesOf))
  const today = dayOf(now)
  return {
    episodes: [...upsetDates].map((date) => toDay(date, startedInNight.has(date))),
    calmDays: daily
      .filter(({ date, same }) => same === true && date < today && !upsetDates.has(date))
      .map(({ date }) => toDay(date)),
    suspects, seed: SEED, actedOn,
  }
}

/** Every date they were upset on, as far as anybody saved. */
function datesOf({ startedAt, endedAt, tried, outcome, wasStopped }: Upset): string[] {
  // "Still calm?" can be answered the next morning. That isn't when the upset ended, so go by the last check.
  const seenUntil = endedAt !== undefined && (wasStopped || outcome === 'gotHelp') ? endedAt : tried.at(-1)?.at ?? startedAt
  const [first, last] = [startedAt, Math.max(startedAt, seenUntil)].map((at) => dayNumber(dayOf(at))) as [number, number]
  return Array.from({ length: last - first + 1 }, (_, i) => dateOf(first + i))
}

/**
 * Only things from before the day itself, because an upset can be why somebody doesn't eat, drink or poop.
 * The pattern finder also leaves out what came right after another upset, for the same reason.
 * Last night's sleep is saved under the day they woke up, so that one is from the same date.
 */
function whatCameBefore(date: string, logged: ReadonlyMap<string, Daily>, shortNight: number | undefined): Record<string, boolean | undefined> {
  const [dayBefore, twoBefore] = [1, 2].map((days) => logged.get(dateOf(dayNumber(date) - days)))
  const slept = realSleep(logged.get(date))
  return {
    shortNight: slept === undefined || shortNight === undefined ? undefined : slept <= shortNight,
    noStool: dayBefore?.stool === false ? not(twoBefore?.stool) : not(dayBefore?.stool),
    noFood: not(dayBefore?.ate),
    noDrink: not(dayBefore?.drank),
  }
}

const not = (value: boolean | undefined): boolean | undefined => (value === undefined ? undefined : !value)
const dayNumber = (date: string): number => Date.parse(date) / DAY
const dateOf = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10)

/** A night longer than a day is a typo. */
const realSleep = (day: Daily | undefined): number | undefined =>
  (day?.sleepHours !== undefined && day.sleepHours <= 24 ? day.sleepHours : undefined)

/** How many hours or less make a short night for them, going by every night that was logged. */
function shortNightFor(daily: readonly Daily[]): number | undefined {
  const nights = daily.flatMap((day) => realSleep(day) ?? []).toSorted((a, b) => a - b)
  const usual = nights[nights.length >> 1]
  return usual !== undefined && usual > LESS_SLEEP ? usual - LESS_SLEEP : undefined
}
