import { CATALOG, type CauseId, type Tried } from 'engine'
import { app, MINUTE, oneCaregiver, twoCaregivers, type Searcher } from './caregivers'
import { makePerson, wrongBeliefs, type Person } from './world'

export interface SimOptions { episodes: number; wrongness: number; seed: number }

const SEARCHERS = ['oneCaregiver', 'twoCaregivers', 'app'] as const
type SearcherName = (typeof SEARCHERS)[number]

/** One line of the results. SIMULATED. Every share is a number from 0 to 1. */
export interface Row {
  searcher: SearcherName
  /** How far off the app's beliefs were. null for people, who don't use them. */
  wrongness: number | null
  seed: number
  episodes: number
  /** Shares of every episode, including the ones nobody can fix because the cause isn't on the list. */
  fixedBy15: number
  fixedBy30: number
  fixedBy60: number
  painEpisodes: number
  /** Share of the episodes whose cause was a pain or illness on the list. */
  painFixedBy30: number
  unlistedEpisodes: number
  /** The middle value, over episodes whose cause isn't on the list. null for people: they have no such rule. */
  minutesToGetHelp: number | null
}

/** Minutes from the start. null = it didn't happen within the hour. */
export interface Outcome { fixedAt: number | null; helpAt: number | null }
export type Game = { cause: Person['cause'] } & Record<SearcherName, Outcome>

const LAST_MINUTE = 60
/** The engine's time limit can pass in the middle of a check, and the app shows it straight away. */
const TIME_LIMIT = 30

export function runSim(opts: SimOptions): Row[] {
  return toRows(opts, playAll(opts, 0, opts.episodes))
}

/** Plays episodes `from` up to (not including) `to`, so a run can be split between workers. */
export function playAll({ seed, wrongness }: SimOptions, from: number, to: number): Game[] {
  return Array.from({ length: to - from }, (_, i) => {
    const person = makePerson(seed, from + i)
    return {
      cause: person.cause,
      oneCaregiver: playOne(person, oneCaregiver(person)),
      twoCaregivers: playOne(person, twoCaregivers(person)),
      app: playOne(person, app(person, wrongBeliefs(seed, from + i, wrongness))),
    }
  })
}

export function playOne(person: Person, search: Searcher): Outcome {
  const step = (minute: number, tried: Tried[], helpSoFar: number | null): Outcome => {
    if (minute >= LAST_MINUTE) return { fixedAt: null, helpAt: helpSoFar }
    const { check, getHelp } = search(tried, minute)
    const done = minute + (check ? CATALOG[check].minutes : 1) // nothing open: wait a minute
    const limitPasses = minute < TIME_LIMIT && done > TIME_LIMIT && search(tried, TIME_LIMIT).getHelp
    const helpAt = helpSoFar ?? (getHelp ? minute : limitPasses ? TIME_LIMIT : null)
    if (!check) return step(done, tried, helpAt)
    if (done <= LAST_MINUTE && person.finds(check, lookNumber(check, tried))) return { fixedAt: done, helpAt }
    return step(done, [...tried, { cause: check, result: 'didntHelp', at: done * MINUTE }], helpAt)
  }
  return step(0, [], null)
}

const lookNumber = (check: CauseId, tried: Tried[]) => tried.filter((t) => t.cause === check).length + 1

export function toRows({ seed, wrongness }: SimOptions, games: Game[]): Row[] {
  const pain = games.filter(({ cause }) => cause !== 'other' && CATALOG[cause].group === 'pain')
  const unlisted = games.filter(({ cause }) => cause === 'other')
  return SEARCHERS.map((searcher) => {
    const fixedBy = (minute: number, some: Game[]) =>
      some.filter((game) => (game[searcher].fixedAt ?? Infinity) <= minute).length / some.length
    return {
      searcher,
      wrongness: searcher === 'app' ? wrongness : null,
      seed,
      episodes: games.length,
      fixedBy15: fixedBy(15, games),
      fixedBy30: fixedBy(30, games),
      fixedBy60: fixedBy(60, games),
      painEpisodes: pain.length,
      painFixedBy30: fixedBy(30, pain),
      unlistedEpisodes: unlisted.length,
      minutesToGetHelp: middle(unlisted.map((game) => game[searcher].helpAt).filter((at) => at !== null)),
    }
  })
}

const middle = (values: number[]): number | null => values.toSorted((a, b) => a - b)[values.length >> 1] ?? null
