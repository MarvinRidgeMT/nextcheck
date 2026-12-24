import { CATALOG, nextCheck, type CauseId, type Facts, type Tried } from 'engine'
import type { Beliefs, Person } from './world'

export const MINUTE = 60_000

/** Anyone looking for the cause: what to check next, and whether to get help, given what was tried so far. */
export type Searcher = (tried: Tried[], minute: number) => { check: CauseId | null; getHelp: boolean }

/** The order most people would go in: common and quick things first. */
const USUAL_ORDER: CauseId[] = [
  'toilet', 'hunger', 'temperature', 'noise', 'fever', 'wants', 'injury', 'teeth', 'ear', 'constipation',
  'reflux', 'tired', 'urinary',
]
const HANDOFF_AFTER = 4
const POINTS = { clue: 4, painSigns: 2, fact: 1 }
/** The app uses one fixed seed. It only changes how sure it sounds. */
const ENGINE_SEED = 1

/** A sensible caregiver: the clue they see, then pain if it shows, then facts that stand out, then the usual order. */
export function oneCaregiver(person: Person): Searcher {
  const list = checklist(person, 0)
  return (tried) => ({ check: list[tried.length % list.length]!, getHelp: false })
}

/** The same, but after 4 checks a second caregiver takes over and starts again from what they see. */
export function twoCaregivers(person: Person): Searcher {
  const [first, second] = [checklist(person, 0), checklist(person, 1)]
  return ({ length: done }) => ({
    check: done < HANDOFF_AFTER ? first[done]! : second[(done - HANDOFF_AFTER) % second.length]!,
    getHelp: false,
  })
}

/** The engine that ships, unchanged. It gets the facts and pain signs, but never the behaviour clue. */
export function app(person: Person, { prior, catalog }: Beliefs): Searcher {
  return (tried, minute) => {
    const episode = { startedAt: 0, facts: person.facts, painSigns: person.painSigns, tried, claims: [] }
    const { check, getHelp } = nextCheck(prior, episode, minute * MINUTE, ENGINE_SEED, catalog)
    return { check, getHelp: getHelp !== null }
  }
}

function checklist({ facts, painSigns, clues }: Person, caregiver: 0 | 1): CauseId[] {
  const standsOut = causesThatStandOut(facts)
  const points = (cause: CauseId) =>
    (clues[caregiver] === cause ? POINTS.clue : 0) +
    (painSigns && CATALOG[cause].group === 'pain' ? POINTS.painSigns : 0) +
    (standsOut.includes(cause) ? POINTS.fact : 0)
  return USUAL_ORDER.toSorted((a, b) => points(b) - points(a))
}

/** What common sense makes of the facts. A missing fact says nothing. */
function causesThatStandOut(facts: Facts): CauseId[] {
  const signs: [CauseId, boolean][] = [
    ['hunger', (facts.hoursSinceMeal ?? 0) >= 4],
    ['toilet', (facts.hoursSinceToilet ?? 0) >= 4],
    ['constipation', (facts.daysSinceStool ?? 0) >= 3],
    ['tired', (facts.sleepHours ?? 8) < 6],
    ['fever', (facts.feverC ?? 37) >= 38],
    ['noise', facts.loud === true],
  ]
  return signs.filter(([, showing]) => showing).map(([cause]) => cause)
}
