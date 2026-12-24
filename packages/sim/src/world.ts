import { CATALOG, CAUSES, DEFAULT_PRIOR, type Catalog, type CauseId, type Facts, type Odds } from 'engine'
import { bell, between, streamOf } from './random'

// A MADE-UP WORLD. Every number here is our guess, not patient data. The facts are drawn from their own
// ranges, not from the engine's table of how much each fact matters, so the engine isn't marked on its own answers.

export interface Person {
  /** What is really wrong. 'other' is a cause no check on the list can find. */
  cause: CauseId | 'other'
  facts: Facts
  painSigns: boolean
  /** What each of two caregivers reads into the behaviour. It can be wrong. null = nothing stands out. */
  clues: [CauseId | null, CauseId | null]
  /** Whether this look (1 = the first) at this cause finds and fixes the problem. */
  finds: (cause: CauseId, look: number) => boolean
}

export interface Beliefs { prior: Odds; catalog: Catalog }

const STREAM = { person: 1, look: 2, beliefs: 3 }
const CLUE_IS_RIGHT = 0.4
const CLUE_IS_WRONG = 0.2
const PAIN_SIGNS = { pain: 0.6, notPain: 0.1, other: 0.3 }

/** Episode `index` of a run. Everyone who searches it meets the same person and has the same luck. */
export function makePerson(seed: number, index: number): Person {
  const random = streamOf(seed, index, STREAM.person)
  const cause = drawCause(random)
  return {
    cause,
    facts: drawFacts(cause, random),
    painSigns: random() < chanceOfPainSigns(cause),
    clues: [drawClue(cause, random), drawClue(cause, random)],
    finds: (checked, look) =>
      checked === cause && streamOf(seed, index, STREAM.look, look)() < CATALOG[checked].finds,
  }
}

function drawCause(random: () => number): CauseId | 'other' {
  const target = random()
  const upTo = CAUSES.map((_, i) => CAUSES.slice(0, i + 1).reduce((sum, cause) => sum + DEFAULT_PRIOR[cause], 0))
  return CAUSES[upTo.findIndex((sum) => target < sum)] ?? 'other'
}

function drawFacts(cause: CauseId | 'other', random: () => number): Facts {
  const is = (...causes: CauseId[]) => causes.some((one) => one === cause)
  const draw = (low: number, high: number) => between(random, low, high)
  const known = (chance: number) => random() < chance
  const hasFever = is('fever') || (is('ear', 'urinary') && random() < 0.35)
  const all = {
    hoursSinceMeal: is('hunger') ? draw(2.5, 8) : is('reflux') ? draw(0, 2.5) : draw(0, 5),
    hoursSinceToilet: is('toilet') ? draw(2, 7) : is('urinary') ? draw(1, 10) : draw(0, 4.5),
    daysSinceStool: Math.floor(is('constipation') ? draw(1, 6) : draw(0, 3)),
    sleepHours: Math.min(14, Math.max(0, is('tired') ? bell(random, 5.5, 1.5) : bell(random, 8, 1.3))),
    feverC: hasFever ? bell(random, 38.5, 0.5) : bell(random, 36.8, 0.3),
  }
  return {
    ...(known(0.7) && { hoursSinceMeal: all.hoursSinceMeal }),
    ...(known(0.6) && { hoursSinceToilet: all.hoursSinceToilet }),
    ...(known(0.55) && { daysSinceStool: all.daysSinceStool }),
    ...(known(0.75) && { sleepHours: all.sleepHours }),
    ...(known(0.45) && { feverC: all.feverC }),
    loud: random() < (is('noise') ? 0.85 : 0.2),
  }
}

function chanceOfPainSigns(cause: CauseId | 'other'): number {
  if (cause === 'other') return PAIN_SIGNS.other
  return CATALOG[cause].group === 'pain' ? PAIN_SIGNS.pain : PAIN_SIGNS.notPain
}

function drawClue(cause: CauseId | 'other', random: () => number): CauseId | null {
  const luck = random()
  const anything = CAUSES[Math.floor(random() * CAUSES.length)]!
  if (luck < CLUE_IS_WRONG) return anything
  return luck < CLUE_IS_WRONG + CLUE_IS_RIGHT && cause !== 'other' ? cause : null
}

/**
 * The shipped numbers, each knocked off by a random amount: 0 is exactly right, 0.4 is typically off by
 * about 1.3 times, 0.8 by about 1.7 times. Only the engine believes these. The world keeps the true ones.
 */
export function wrongBeliefs(seed: number, index: number, wrongness: number): Beliefs {
  const random = streamOf(seed, index, STREAM.beliefs)
  const error = () => Math.exp(wrongness * bell(random))
  const catalog = Object.fromEntries(CAUSES.map((cause) => {
    const { group, minutes, finds } = CATALOG[cause]
    const found = finds * error() // against the chance of missing, so it stays between 0 and 1
    return [cause, { group, minutes: minutes * error(), finds: found / (found + 1 - finds) }]
  })) as Catalog
  const weights = Object.entries(DEFAULT_PRIOR).map(([cause, chance]) => [cause, chance * error()] as const)
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0)
  return { catalog, prior: Object.fromEntries(weights.map(([cause, weight]) => [cause, weight / total])) as Odds }
}
