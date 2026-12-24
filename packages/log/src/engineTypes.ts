// TEMPORARY copy of the Task 1 types, so this package can be built before the engine is merged.
// After merging, replace everything below with: export * from 'engine'

export const CAUSES = [
  'ear', 'teeth', 'constipation', 'reflux', 'injury', 'fever', 'urinary',
  'hunger', 'toilet', 'tired', 'wants',
  'temperature', 'noise',
] as const
export type CauseId = (typeof CAUSES)[number]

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
  claims: Claim[]
}
