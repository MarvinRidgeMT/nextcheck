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

export interface Change { signal: keyof Daily; days: number; text: string }
export interface Pattern { suspect: string; episodes: number; chance: number; text: string }
export interface Question { rule: 1 | 2 | 3 | 4; text: string }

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
