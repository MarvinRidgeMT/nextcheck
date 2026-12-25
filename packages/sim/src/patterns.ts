import { findPatterns, type PatternDay, type Suspect } from 'engine'
import { streamOf } from './random'

// A MADE-UP WORLD for the pattern finder. Every number here is our guess, not patient data.

export interface PatternWorld {
  /** Days with an upset. */
  upsetDays: number
  /** Made-up people in each group: one group has a real link, one has none. */
  runs: number
  seed: number
  /** Share of the taps that nobody made. */
  forgotten?: number
  /** The same, for what came before an upset. */
  forgottenWhenUpset?: number
  /** Upsets come in bad spells, and what comes before them also lasts longer. */
  inSpells?: boolean
  /** Every upset goes on for days, and often leads to each of the suspects the day after. */
  longSpells?: boolean
  /** How many days back the suspect with the link looks. The app uses 2 for "no poop for 2 days" and 1 for the rest. */
  daysBack?: number
}

/** One line of the results. SIMULATED. Every share is a number from 0 to 1. */
export interface PatternRow {
  upsetDays: number
  forgotten: number
  inSpells: boolean
  runs: number
  /** Of the people with a link, how many had it found. */
  found: number
  /** Of the people with no link, how many were shown one. */
  falseAlarms: number
}

const LINK = 'link'
const SUSPECTS: Suspect[] = [LINK, 'b', 'c', 'd'].map((id) => ({ id, text: id }))
const suspectsIn = ({ daysBack = 1 }: PatternWorld): Suspect[] => SUSPECTS.map((one) => (one.id === LINK ? { ...one, daysBack } : one))
/** A strong link: it is behind this share of the upsets. The rest come at any time. */
const BEHIND = 0.5
const DAYS_PER_UPSET = 4
/** How often each suspect happens, and how likely it is to go on to the next day. */
const HAPPENS = 0.2
const LASTS = { usual: 0.5, inSpells: 0.8 }
const NEXT_IN_SPELL = 0.6
const FORGOTTEN = 0.05
const LONG_SPELL = 6
/** How often an upset leads to each suspect the day after, in long spells. */
const LEADS_TO = 0.5
const STREAM = { linked: 11, notLinked: 12 }

interface Days { upsets: PatternDay[]; calm: PatternDay[] }

export function runPatterns(world: PatternWorld): PatternRow {
  const { upsetDays, runs, forgotten = FORGOTTEN, inSpells = false } = world
  return { upsetDays, forgotten, inSpells, runs, found: shareFound(world), falseAlarms: shareOfFalseAlarms(world) }
}

export const shareFound = (world: PatternWorld): number =>
  shareOf(world, (run) => linksIn(world, makeDays(world, streamOf(world.seed, run, STREAM.linked), true)).includes(LINK))

export const shareOfFalseAlarms = (world: PatternWorld): number =>
  shareOf(world, (run) => linksIn(world, makeDays(world, streamOf(world.seed, run, STREAM.notLinked), false)).length > 0)

/** Of the people with no link, how many were shown one at least once if somebody looks after every upset. */
export const shareOfFalseAlarmsEver = (world: PatternWorld): number =>
  shareOf(world, (run) => {
    const { upsets, calm } = makeDays(world, streamOf(world.seed, run, STREAM.notLinked), false)
    return upsets.some(({ day: today }, i) =>
      linksIn(world, { upsets: upsets.slice(0, i + 1), calm: calm.filter(({ day }) => day <= today) }).length > 0)
  })

const shareOf = ({ runs }: PatternWorld, isTrue: (run: number) => boolean): number =>
  Array.from({ length: runs }, (_, run) => run).filter(isTrue).length / runs

function linksIn(world: PatternWorld, { upsets, calm }: Days): string[] {
  const found = findPatterns(upsets, calm, suspectsIn(world), 1)
  return found === 'notEnough' ? [] : found.map(({ suspect }) => suspect)
}

function makeDays(world: PatternWorld, random: () => number, isLinked: boolean): Days {
  const { upsetDays, forgotten = FORGOTTEN, forgottenWhenUpset = forgotten, inSpells = false, longSpells = false } = world
  const length = upsetDays * DAYS_PER_UPSET
  const byItself = SUSPECTS.map(() => comesAndGoes(length, inSpells ? LASTS.inSpells : LASTS.usual, random))
  const upsetOn = longSpells ? pickLongSpells(upsetDays, random) : pickUpsets(upsetDays, byItself[0]!, { inSpells, isLinked }, random)
  const happened = longSpells
    ? byItself.map((days) => days.map((did, day) => did || (upsetOn.has(day - 1) && random() < LEADS_TO)))
    : byItself
  const days = Array.from({ length }, (_, day) => day)
  const log = (day: number, lost: number): PatternDay => ({
    day, seen: Object.fromEntries(SUSPECTS.flatMap(({ id }, i) => (random() < lost ? [] : [[id, happened[i]![day]!]]))),
  })
  return {
    upsets: days.filter((day) => upsetOn.has(day)).map((day) => log(day, forgottenWhenUpset)),
    calm: days.filter((day) => !upsetOn.has(day) && random() >= forgotten).map((day) => log(day, forgotten)),
  }
}

/** Whether something happened each day. It tends to go on for a few days, like a stool that doesn't come. */
function comesAndGoes(length: number, lasts: number, random: () => number): boolean[] {
  const starts = (HAPPENS * (1 - lasts)) / (1 - HAPPENS)
  return Array.from({ length }).reduce<boolean[]>((days) =>
    [...days, random() < (days.length === 0 ? HAPPENS : days.at(-1) ? lasts : starts)], [])
}

/** One spell in each stretch of days, starting at any time in it. */
function pickLongSpells(count: number, random: () => number): Set<number> {
  const stretch = LONG_SPELL * DAYS_PER_UPSET
  return new Set(Array.from({ length: Math.floor(count / LONG_SPELL) }, (_, n) => {
    const start = n * stretch + Math.floor(random() * (stretch - LONG_SPELL))
    return Array.from({ length: LONG_SPELL }, (_, i) => start + i)
  }).flat())
}

function pickUpsets(
  count: number, link: boolean[], { inSpells, isLinked }: { inSpells: boolean; isLinked: boolean }, random: () => number,
): Set<number> {
  const picked = new Set<number>()
  let last: number | undefined
  while (picked.size < count) {
    const free = link.map((_, day) => day).filter((day) => !picked.has(day))
    const nearLast = free.filter((day) => last !== undefined && Math.abs(day - last) <= 2)
    const afterLink = free.filter((day) => link[day])
    const from = isLinked && random() < BEHIND && afterLink.length > 0 ? afterLink
      : inSpells && nearLast.length > 0 && random() < NEXT_IN_SPELL ? nearLast
      : free
    last = from[Math.floor(random() * from.length)]!
    picked.add(last)
  }
  return picked
}
