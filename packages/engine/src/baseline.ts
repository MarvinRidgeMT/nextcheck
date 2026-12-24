import type { Change, Daily, Interview } from './types'

const DAY = 86_400_000
/** With fewer known days than this from before the change, compare with the interview instead. */
const ENOUGH_DAYS = 7
/** After this many days that all disagree with the interview, it is the interview that is out of date. Our guess. */
const INTERVIEW_LASTS = 14
const FAR = 2.5
const UNLIKELY = 0.1
/** Makes the median distance comparable to a standard deviation. */
const MAD_SCALE = 1.4826
/** The smallest spread we believe, so a very regular person isn't flagged for nothing: 1 hour or 1 day. Our guess. */
const FLOOR = 1

type Signal = Exclude<keyof Daily, 'date'>
type Value = number | boolean
/** One known day. A day nobody logged is simply not there. */
interface Known { day: number; value: Value }
interface Verdict { usually: Value | undefined; fromInterview: boolean }

const SIGNALS: Signal[] = ['ate', 'drank', 'sleepHours', 'stool', 'same']

/**
 * What is different today for this person, and for how many days in a row. Taps nobody made change nothing,
 * so if nobody has logged today yet, pass the newest day that was logged as `today`.
 */
export function changes(history: readonly Daily[], today: Daily, interview: Partial<Interview>): Change[] {
  const before = history.filter(entry => entry.date < today.date).toSorted((a, b) => (a.date < b.date ? -1 : 1))
  return SIGNALS.flatMap(signal => {
    const known = [...before, today].flatMap(entry => {
      const value = entry[signal]
      const isTypo = signal === 'sleepHours' && (value as number) > 24
      return value === undefined || isTypo ? [] : [{ day: Date.parse(entry.date) / DAY, value }]
    })
    const last = known.at(-1)
    if (last?.day !== Date.parse(today.date) / DAY) return []
    return findChange(signal, signal === 'stool' ? daysSinceStool(known) : known, usualFor(signal, interview))
  })
}

function findChange(signal: Signal, known: Known[], usual: Value | undefined): Change[] {
  const { value } = known.at(-1)!
  // The days of the change are kept out of what counts as normal. Otherwise a long change would hide itself.
  if (signal === 'stool') {
    const days = value as number
    // Earlier "no stool" days cut off by a missing day belong to the same change, so they aren't normal either.
    const normal = known.slice(0, known.findLastIndex((one, i) => i < known.length - days && one.value === 0) + 1)
    const verdict = days > 0 ? judge(signal, value, normal, usual) : null
    return verdict ? [{ signal, days, from: dateOf(known[normal.length]!), about: signal, text: describe(signal, value, days, verdict) }] : []
  }
  // Longest first. A missing day ends the count, but the unusual days before it still aren't what is normal.
  const found = known.flatMap((_, start) => {
    const [normal, stretch] = [known.slice(0, start), known.slice(start)]
    const verdict = judge(signal, value, normal, usual)
    return verdict && sameWay(stretch, verdict) && stretch.every(one => judge(signal, one.value, normal, usual))
      ? [{ length: stretch.length, verdict }] : []
  })
  const outdated = found.some(one => one.verdict.fromInterview && one.length > INTERVIEW_LASTS)
  const change = found.find(one => !(outdated && one.verdict.fromInterview))
  if (!change) return []
  const days = Math.min(change.length, daysInARow(known))
  const from = dateOf(known.at(-change.length)!)
  const about = signal === 'sleepHours' ? `${signal}:${lessOrMore(value, change.verdict)}` : signal
  return [{ signal, days, from, about, text: describe(signal, value, days, change.verdict) }]
}

const dateOf = ({ day }: Known): string => new Date(day * DAY).toISOString().slice(0, 10)
const lessOrMore = (value: Value, { usually }: Verdict) => ((value as number) < (usually as number) ? 'less' : 'more')

/** Is this value unusual, going by their own days, or by the interview while there are too few of those? */
function judge(signal: Signal, value: Value, normal: Known[], usual: Value | undefined): Verdict | null {
  if (signal === 'same' && value === true) return null
  const fromInterview = normal.length < ENOUGH_DAYS
  if (typeof value === 'number') {
    const values = fromInterview ? (usual === undefined ? [] : [usual as number]) : normal.map(one => one.value as number)
    if (values.length === 0) return null
    const usually = median(values)
    const spread = MAD_SCALE * median(values.map(one => Math.abs(one - usually))) + FLOOR
    const distance = signal === 'stool' ? value - usually : Math.abs(value - usually)
    return distance / spread >= FAR ? { usually, fromInterview } : null
  }
  if (fromInterview) return usual !== undefined && usual !== value ? { usually: usual, fromInterview } : null
  const share = normal.filter(one => one.value === value).length / normal.length
  return share < UNLIKELY ? { usually: !value, fromInterview } : null
}

/** What the interview says is normal, in the same units as the daily taps. */
function usualFor(signal: Signal, { usual }: Partial<Interview>): Value | undefined {
  if (signal === 'same') return true
  // "Yes" means a stool every day, so 0 days since. "No" doesn't say how often, so it stays unknown.
  if (signal === 'stool') return usual?.stool ? 0 : undefined
  // Not eating every day doesn't mean that a day with food is unusual.
  return usual?.[signal] || undefined
}

/** For each known day, how many days in a row up to then were logged as "no stool". A missing day starts the count again. */
function daysSinceStool(known: Known[]): Known[] {
  return known.reduce<Known[]>((counted, { day, value }) => {
    const previous = counted.at(-1)
    const soFar = previous?.day === day - 1 ? (previous.value as number) : 0
    return [...counted, { day, value: value ? 0 : soFar + 1 }]
  }, [])
}

/** How many days up to the last one were all logged. */
function daysInARow(known: Known[]): number {
  const gap = known.findLastIndex((one, i) => i > 0 && known[i - 1]!.day !== one.day - 1)
  return known.length - Math.max(0, gap)
}

/** All "no", or all "yes", or all on the same side of their usual. */
function sameWay(run: Known[], { usually }: Verdict): boolean {
  const side = ({ value }: Known) => (typeof value === 'number' ? value > (usually as number) : value)
  return run.every(one => side(one) === side(run.at(-1)!))
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

function describe(signal: Signal, value: Value, days: number, verdict: Verdict): string {
  const { usually, fromInterview } = verdict
  const what = {
    ate: value ? 'eating' : 'not eating',
    drank: value ? 'drinking' : 'not drinking',
    sleepHours: `${lessOrMore(value, verdict)} sleep than usual`,
    stool: 'no stool',
    same: 'not their usual self',
  }[signal]
  return [
    `This is different for them: ${what}${days > 1 ? `, ${days} days in a row` : ' today'}.`,
    ...(signal === 'sleepHours' ? [`The last was ${hours(value as number)}.`, `Usually it is about ${round(usually as number)}.`] : []),
    ...(fromInterview && signal !== 'same'
      ? [`This is compared with what the family said is usual, because there are under ${ENOUGH_DAYS} days of logs from before it.`] : []),
  ].join(' ')
}

const round = (value: number) => Math.round(value * 2) / 2
const hours = (value: number) =>
  value < 1 ? 'less than an hour' : `about ${round(value)} ${round(value) === 1 ? 'hour' : 'hours'}`
