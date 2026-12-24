// Every time in the engine (`now`, `at`, `until`, `startedAt`) is epoch milliseconds, passed in by the caller.

export type CauseId =
  | 'ear' | 'teeth' | 'constipation' | 'reflux' | 'injury' | 'fever' | 'urinary'
  | 'hunger' | 'toilet' | 'tired' | 'wants'
  | 'temperature' | 'noise'

/** Chance of each cause. 'other' is "something else": it can't be checked. */
export type Odds = Record<CauseId | 'other', number>

/** What is known right now. A missing field means unknown, never "no". */
export interface Facts {
  hoursSinceMeal?: number
  hoursSinceToilet?: number
  daysSinceStool?: number
  sleepHours?: number
  feverC?: number
  loud?: boolean
}

export interface Daily {
  date: string
  ate?: boolean
  drank?: boolean
  sleepHours?: number
  stool?: boolean
  same?: boolean
}

export interface Interview {
  usual: Daily
  happy: string[]
  upset: string[]
  pain: string[]
  pastCauses: CauseId[]
  helps: string[]
  plan: string
  phones: string[]
}

export interface Change {
  signal: keyof Daily
  /** Days in a row, up to the last one. A day nobody logged starts this count again. */
  days: number
  /** The first day of it. A day nobody logged doesn't change this. */
  from: string
  /** The signal, and for sleep also which way: less sleep and more sleep are different things to ask about. */
  about: string
  text: string
}
export interface Pattern { suspect: string; episodes: number; chance: number; text: string }
export interface Question {
  rule: 1 | 2 | 3 | 4
  /** The cause (rule 2), the change's `about` (rule 3) or the suspect (rule 1). Rule 4 is about no cause at all, so it has none. */
  about?: string
  text: string
}

export type Result = 'helped' | 'didntHelp' | 'couldntTry'

/** `stillCalm` stays undefined until the caregiver answers "Still calm?". */
export interface Tried { cause: CauseId; result: Result; at: number; stillCalm?: boolean }

export interface Claim { cause: CauseId; until: number }

export interface Episode {
  startedAt: number
  facts: Facts
  painSigns: boolean
  tried: Tried[]
  /** Checks a helper has started. A claimed check is not offered, so don't ask again for the phone doing it. */
  claims: Claim[]
}

export type Sureness = 'best' | 'good' | 'close'
export type GetHelp = null | 'other' | 'time' | 'empty'

export interface Decision {
  check: CauseId | null
  runnerUp: CauseId | null
  reasons: string[]
  sureness: Sureness
  getHelp: GetHelp
}
