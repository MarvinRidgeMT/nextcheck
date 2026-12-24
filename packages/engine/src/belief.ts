import { CATALOG, CAUSES, PAIN_SIGNS_STRENGTH, strengthsOf, type Catalog } from './catalog'
import type { CauseId, Facts, Odds, Tried } from './types'

const MAX_STRENGTH = 6
/** Below 1, so related facts don't fully count twice. */
const SOFTENING = 0.7

export function soften(strength: number): number {
  return Math.min(MAX_STRENGTH, Math.max(1 / MAX_STRENGTH, strength)) ** SOFTENING
}

/** The person's odds once the known facts and any pain signs are added. Unknown facts, and no pain signs, change nothing. */
export function startOdds(prior: Odds, facts: Facts, painSigns = false): Odds {
  const known = Object.values(strengthsOf(facts))
  const fromSigns = (cause: CauseId) => (painSigns && CATALOG[cause].group === 'pain' ? soften(PAIN_SIGNS_STRENGTH) : 1)
  return rescale(prior, cause =>
    known.reduce((product, strengths) => product * soften(strengths[cause] ?? 1), fromSigns(cause)))
}

/** The odds after what has been tried. A check that didn't help lowers its cause and raises everything else. */
export function applyTried(odds: Odds, tried: readonly Tried[], catalog: Catalog = CATALOG): Odds {
  const failed = tried.filter(didntHelp)
  return rescale(odds, cause => failed.filter(t => t.cause === cause)
    .reduce(product => product * (1 - catalog[cause].finds), 1))
}

/** "Helped" only counts against a cause once the caregiver says the calm didn't last. */
function didntHelp(t: Tried): boolean {
  return t.result === 'didntHelp' || (t.result === 'helped' && t.stillCalm === false)
}

/** Multiply every listed cause by its factor, leave "something else" alone, and make the total 1 again. */
function rescale(odds: Odds, factor: (cause: CauseId) => number): Odds {
  const scaled = CAUSES.map(cause => [cause, odds[cause] * factor(cause)] as const)
  const sum = scaled.reduce((total, [, p]) => total + p, odds.other)
  const shares = scaled.map(([cause, p]) => [cause, sum > 0 ? p / sum : 0])
  return { ...Object.fromEntries(shares), other: sum > 0 ? odds.other / sum : 1 } as Odds
}
