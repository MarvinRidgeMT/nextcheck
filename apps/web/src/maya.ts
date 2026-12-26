import type { CauseId, Facts, Result } from 'engine'
import type { NewEvent } from './db'
import { dayOf } from './days'

// MAYA IS MADE UP, and so is everything here. She only exists in the demo, which has its own database.
// Her record is built from the same events a real one is, dated back from the moment the demo is opened.

export type PastEvent = NewEvent & { at: number }

const MINUTE = 60_000
const DAYS_LOGGED = 21
/** Nobody logged this day. Real records have gaps. */
const FORGOTTEN = 6
/** Days ago without a poop. The last three are still going on. */
const NO_STOOL = [19, 18, 10, 9, 3, 2, 1]
const SHORT_NIGHT = 12
const SHORT_NIGHT_HOURS = 5.5
const NIGHTS = [9, 9.5, 9, 8.5, 9, 10, 9]
const CLAIM = 30 * MINUTE
const BREAKFAST = 8

interface Upset {
  daysAgo: number
  hour: number
  facts: Facts
  painSigns: boolean
  /** In the order the app offered them. */
  tried: [cause: CauseId, result: Result][]
}

/** The last one ended calm if its last check helped. Otherwise somebody stopped the search. */
const UPSETS: Upset[] = [
  {
    daysAgo: 17, hour: 16, facts: { daysSinceStool: 3, hoursSinceMeal: 2 }, painSigns: true,
    tried: [['constipation', 'helped']],
  },
  {
    daysAgo: 14, hour: 15, facts: { hoursSinceMeal: 1 }, painSigns: true,
    tried: [['constipation', 'didntHelp'], ['fever', 'didntHelp'], ['teeth', 'didntHelp'], ['ear', 'helped']],
  },
  {
    daysAgo: 12, hour: 18, facts: { sleepHours: SHORT_NIGHT_HOURS }, painSigns: false,
    tried: [['constipation', 'didntHelp'], ['toilet', 'didntHelp'], ['hunger', 'didntHelp']],
  },
  {
    daysAgo: 8, hour: 17, facts: { daysSinceStool: 3, hoursSinceMeal: 1 }, painSigns: true,
    tried: [['constipation', 'helped']],
  },
]

/** Everything saved about Maya so far, oldest first. All of it is before `now`. */
export function mayasEvents(now: number): PastEvent[] {
  /** That time of day on this phone, so many days back. Counts days, not hours, because clocks go forward and back. */
  const on = (daysAgo: number, hour: number, minute = 0): number => {
    const day = new Date(now)
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() - daysAgo, hour, minute).getTime()
  }
  const dateOf = (daysAgo: number) => dayOf(on(daysAgo, 12))
  return [
    ...aboutMaya(dateOf(DAYS_LOGGED + 1)).map((event) => ({ ...event, at: on(DAYS_LOGGED + 1, 10) })),
    ...pastDays().flatMap((daysAgo) => dayTaps(daysAgo, dateOf(daysAgo)).map((event) => ({ ...event, at: on(daysAgo, 20) }))),
    ...breakfast(dateOf(0)).map((event) => ({ ...event, at: on(0, BREAKFAST) })),
    ...UPSETS.flatMap((upset) => search(upset, on(upset.daysAgo, upset.hour))),
  ].filter(({ at }) => at < now).sort((a, b) => a.at - b.at)
}

/** All that is in for today, once it is past breakfast. The rest is for whoever tries it. */
const breakfast = (date: string): NewEvent[] =>
  (['ate', 'drank'] as const).map((signal) => ({ type: 'dailyLogged', data: { date, signal, value: true } }))

const pastDays = () => Array.from({ length: DAYS_LOGGED }, (_, i) => DAYS_LOGGED - i).filter((daysAgo) => daysAgo !== FORGOTTEN)

function dayTaps(daysAgo: number, date: string): NewEvent[] {
  const wasUpset = UPSETS.some((upset) => upset.daysAgo === daysAgo)
  const sleepHours = daysAgo === SHORT_NIGHT ? SHORT_NIGHT_HOURS : NIGHTS[daysAgo % NIGHTS.length]!
  return [
    { type: 'dailyLogged', data: { date, signal: 'ate', value: true } },
    { type: 'dailyLogged', data: { date, signal: 'drank', value: true } },
    { type: 'dailyLogged', data: { date, signal: 'sleepHours', value: sleepHours } },
    { type: 'dailyLogged', data: { date, signal: 'stool', value: !NO_STOOL.includes(daysAgo) } },
    { type: 'dailyLogged', data: { date, signal: 'same', value: !wasUpset } },
  ]
}

/** One search, from the emergency signs to how it ended. A check takes 6 minutes, and "Still calm?" comes 10 later. */
function search({ daysAgo, facts, painSigns, tried }: Upset, start: number): PastEvent[] {
  const episodeId = `maya-${daysAgo}-days-ago`
  const checks = tried.flatMap(([causeId, result], i): PastEvent[] => {
    const at = start + (1 + i * 7) * MINUTE
    return [
      { type: 'checkClaimed', data: { episodeId, causeId, until: at + CLAIM }, at },
      { type: 'checkResult', data: { episodeId, causeId, result }, at: at + 6 * MINUTE },
    ]
  })
  const [last, result] = tried.at(-1)!
  const end = checks.at(-1)!.at + 10 * MINUTE
  const ending: PastEvent[] = result === 'helped'
    ? [
      { type: 'calmConfirmed', data: { episodeId, causeId: last, stillCalm: true }, at: end },
      { type: 'episodeEnded', data: { episodeId, reason: 'calm' }, at: end },
    ]
    : [{ type: 'episodeEnded', data: { episodeId, reason: 'stopped' }, at: end }]
  return [
    { type: 'episodeStarted', data: { episodeId, facts, painSigns }, at: start },
    { type: 'redFlagAnswered', data: { episodeId, flag: 'none' }, at: start },
    ...checks, ...ending,
  ]
}

function aboutMaya(date: string): NewEvent[] {
  return [
    { type: 'profileSet', data: { field: 'name', value: 'Maya' } },
    { type: 'profileSet', data: { field: 'pain', value: ['Goes quiet and holds her tummy', 'Pulls her knees up', 'Won’t let anyone touch the sore place'] } },
    { type: 'profileSet', data: { field: 'upset', value: ['Rocks and hums loudly', 'Pushes things away', 'Covers her ears'] } },
    { type: 'profileSet', data: { field: 'happy', value: ['Claps', 'Leans on you', 'Brings you her blue ball'] } },
    { type: 'profileSet', data: { field: 'helps', value: ['A quiet, dim room', 'Her blue blanket', 'The song about the bus'] } },
    { type: 'profileSet', data: { field: 'pastCauses', value: ['constipation'] } },
    { type: 'profileSet', data: { field: 'usual', value: { date, ate: true, drank: true, stool: false, sleepHours: 9 } } },
    { type: 'profileSet', data: { field: 'plan', value: 'In an emergency, call 911 first.\nThen call Mum, or Grandad if she doesn’t answer. Tell them what you tried.' } },
    { type: 'profileSet', data: { field: 'phones', value: ['Mum 202-555-0142', 'Grandad 202-555-0187'] } },
  ]
}
