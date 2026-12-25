import { seededRandom } from './random'
import type { Pattern } from './types'

/** Something that may lead to upsets. `text` fits after "Upsets may be linked to". */
export interface Suspect {
  id: string
  text: string
  /** How many days before a day are looked at. 1 if missing. An upset on any of them could be the reason for what was seen. */
  daysBack?: number
}

/** One day. `seen` says which suspects came before it. A missing one means nobody knows, never "no". */
export interface PatternDay {
  /** Any whole number that goes up by one each day. */
  day: number
  seen: Readonly<Partial<Record<string, boolean>>>
}

/** With fewer upsets than this, no answer. */
export const ENOUGH_UPSETS = 12
/** An upset day closer than this to the last counted one isn't counted. Without this, bad spells look like links. */
export const SPELL_DAYS = 4
/** Each one more makes a real link harder to see. */
const MOST_SUSPECTS = 4
const MOST_CALM_DAYS = 8
const NEARBY_DAYS = 14
const SHUFFLES = 2000
const CHANCE_LIMIT = 0.05
/** So a tie isn't decided by rounding. */
const TINY = 1e-9

/** An upset, and the calm days it is compared with. */
interface Match { upset: PatternDay; calm: PatternDay[] }
/** One suspect in every match where it can be compared. */
interface Compared {
  suspect: Suspect
  matches: {
    /** Which upset, so every suspect is shuffled the same way. */
    upset: number
    /** Whether it came before each day: the upset first, then the calm days. */
    before: boolean[]
    share: number
  }[]
  /** How much the strength of a link would move by chance alone. */
  spread: number
}

/**
 * Links between upsets and what came before them, strongest first. Each upset is compared with calm days near it.
 * Then we shuffle which day "was" the upset, and keep a link only if it beats the strongest link of any suspect
 * in 95% of the shuffles. A link is something to ask about. It doesn't show what causes the upsets.
 */
export function findPatterns(
  episodes: readonly PatternDay[], calmDays: readonly PatternDay[], suspects: readonly Suspect[], seed: number,
): Pattern[] | 'notEnough' {
  if (suspects.length > MOST_SUSPECTS) throw new RangeError(`At most ${MOST_SUSPECTS} suspects`)
  const upsetDays = new Set(episodes.map(({ day }) => day))
  const matches = match(episodes, calmDays, upsetDays)
  const compared = suspects.map((suspect) => compare(suspect, matches, upsetDays)).filter((one) => one.matches.length >= ENOUGH_UPSETS)
  if (compared.length === 0) return 'notEnough'

  const tested = compared.filter(({ spread }) => spread > 0) // one that always or never happens says nothing
  const strongestByChance = shuffledStrengths(tested, matches.length, seed)
  return tested.map((one) => {
    const strength = strengthOf(one, () => 0)
    const asStrong = strongestByChance.filter((other) => other >= strength - TINY).length
    return { one, strength, chance: (asStrong + 1) / (SHUFFLES + 1) }
  })
    .filter(({ chance }) => chance <= CHANCE_LIMIT)
    .toSorted((a, b) => b.strength - a.strength)
    .map(({ one, chance }) => ({ suspect: one.suspect.id, episodes: one.matches.length, chance, text: describe(one) }))
}

/** Gives every upset its nearest calm days. No calm day is used twice: sharing them makes false links more common. */
function match(episodes: readonly PatternDay[], calmDays: readonly PatternDay[], upsetDays: ReadonlySet<number>): Match[] {
  const upsets = farEnoughApart(episodes)
  const free = new Set(byDay(calmDays).filter(({ day }) => !upsetDays.has(day)))
  const calm = upsets.map((): PatternDay[] => [])
  // One each per round, so an early upset can't take them all.
  for (let round = 0; round < MOST_CALM_DAYS; round++) {
    upsets.forEach(({ day }, i) => {
      const nearest = nearestTo(day, free)
      if (!nearest) return
      free.delete(nearest)
      calm[i]!.push(nearest)
    })
  }
  return upsets.map((upset, i) => ({ upset, calm: calm[i]! }))
}

const byDay = (days: readonly PatternDay[]): PatternDay[] => days.toSorted((a, b) => a.day - b.day)

/** How many of these days count. The ones too close to the last counted one don't. */
export const countUpsets = (episodes: readonly PatternDay[]): number => farEnoughApart(episodes).length

function farEnoughApart(episodes: readonly PatternDay[]): PatternDay[] {
  return byDay(episodes).reduce<PatternDay[]>((counted, one) => {
    const last = counted.at(-1)
    return last && one.day - last.day < SPELL_DAYS ? counted : [...counted, one]
  }, [])
}

/** The earlier one, if two are as near. */
function nearestTo(day: number, free: ReadonlySet<PatternDay>): PatternDay | undefined {
  let nearest: PatternDay | undefined
  for (const one of free) {
    const distance = Math.abs(one.day - day)
    if (distance <= NEARBY_DAYS && (!nearest || distance < Math.abs(nearest.day - day))) nearest = one
  }
  return nearest
}

function compare(suspect: Suspect, all: Match[], upsetDays: ReadonlySet<number>): Compared {
  const matches = all.flatMap(({ upset, calm }, i) => {
    const beforeUpset = cameBefore(upset, suspect, upsetDays)
    const beforeCalm = calm.flatMap((day) => cameBefore(day, suspect, upsetDays) ?? [])
    if (beforeUpset === undefined || beforeCalm.length === 0) return []
    const before = [beforeUpset, ...beforeCalm]
    return [{ upset: i, before, share: before.filter(Boolean).length / before.length }]
  })
  return { suspect, matches, spread: Math.sqrt(matches.reduce((sum, { share }) => sum + share * (1 - share), 0)) }
}

/**
 * Right after another upset, nobody can tell. That upset may be why they didn't eat or sleep.
 * Without this, long bad spells look like links nearly every time.
 */
function cameBefore({ day, seen }: PatternDay, { id, daysBack = 1 }: Suspect, upsetDays: ReadonlySet<number>): boolean | undefined {
  const isAfterUpset = Array.from({ length: daysBack }, (_, i) => day - i - 1).some((before) => upsetDays.has(before))
  return isAfterUpset ? undefined : seen[id]
}

/** How much more often it came before the upset than expected, in units of chance. `pick` says which day was the upset. */
function strengthOf({ matches, spread }: Compared, pick: (upset: number, days: number) => number): number {
  return matches.reduce((sum, { upset, before, share }) =>
    sum + (before[pick(upset, before.length)] ? 1 : 0) - share, 0) / spread
}

/** For each shuffle, the strongest link of any suspect. That corrects for looking at several of them. */
function shuffledStrengths(tested: Compared[], upsets: number, seed: number): number[] {
  const random = seededRandom(seed)
  return Array.from({ length: SHUFFLES }, () => {
    // One draw for each upset, used for every suspect, because they all came before the same day.
    const draws = Array.from({ length: upsets }, random)
    return Math.max(...tested.map((one) => strengthOf(one, (upset, days) => Math.floor(draws[upset]! * days))))
  })
}

function describe({ suspect, matches }: Compared): string {
  const calm = matches.flatMap(({ before }) => before.slice(1))
  const upsets = matches.filter(({ before }) => before[0]).length
  return `Upsets may be linked to ${suspect.text}: it came before ${upsets} of ${matches.length} upset days, `
    + `compared with ${calm.filter(Boolean).length} of ${calm.length} calm days nearby. `
    + `Only upset days ${SPELL_DAYS} or more days apart are counted.`
}
