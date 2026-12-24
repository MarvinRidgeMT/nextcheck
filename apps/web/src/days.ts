import { changes, type Change, type Daily } from 'engine'
import type { State } from 'log'
import { shortName } from './profile'

const DAY = 86_400_000
/** Our guess. After this many days without a tap, nobody knows if a change is still going on. */
const LOG_LASTS = 3

export type Signal = Change['signal']
const SIGNALS: Exclude<Signal, 'date'>[] = ['ate', 'drank', 'sleepHours', 'stool', 'same']

/** The date on this phone, as in 2026-12-24. Not toISOString, which gives the date in London. */
export function dayOf(at: number): string {
  const date = new Date(at)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

/** As in "Dec 24". Takes a time or a saved date. */
export function dayText(day: number | string): string {
  return new Date(typeof day === 'string' ? `${day}T12:00` : day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/**
 * What is different for them now. Looks at each signal on the last day somebody logged it,
 * so a tap about food can't hide a change in something else.
 */
export function changesNow({ daily, profile }: Pick<State, 'daily' | 'profile'>, now: number): Change[] {
  const today = dayOf(now)
  return SIGNALS.flatMap((signal) => {
    const last = daily.findLast((day) => day[signal] !== undefined)
    if (!last || daysBetween(last, today) > LOG_LASTS) return []
    const isToday = last.date >= today // another phone can already be on tomorrow's date
    return changes(daily, last, profile)
      .filter((change) => change.signal === signal && (isToday || change.days > 1)) // one day's text says "today"
      .map((change) => ({
        ...change,
        text: withName(change.text, shortName(profile)) + (isToday ? '' : ` Last logged ${dayText(last.date)}.`),
      }))
  })
}

const daysBetween = ({ date }: Daily, today: string) => (Date.parse(today) - Date.parse(date)) / DAY

const withName = (text: string, name?: string) => (name ? text.replace('for them:', () => `for ${name}:`) : text)
