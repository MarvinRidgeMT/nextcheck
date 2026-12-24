import { CAUSES, DEFAULT_PRIOR } from './catalog'
import type { CauseId, Interview, Odds } from './types'

/**
 * A cause that turned out to be right: a check helped, and the caregiver said "Still calm".
 * Give at most one per cause per episode. Two phones can both log the same check, and that is still one upset.
 */
export interface Confirmed { cause: CauseId; at: number }

const DAY = 86_400_000
/** The defaults count as this many past episodes, so one lucky guess can't take over. */
const DEFAULTS_WORTH = 10
const CONFIRMED_WORTH = 0.8
const HALF_LIFE = 180 * DAY

/** This person's own starting odds: the defaults, moved towards what turned out to be wrong before. */
export function personalPrior(
  interview: Partial<Interview>, confirmed: readonly Confirmed[], now: number,
): Odds {
  // The interview gives no dates, so a past cause counts like one confirmation that never fades.
  const past = new Set(interview.pastCauses)
  const count = (cause: CauseId) =>
    DEFAULTS_WORTH * DEFAULT_PRIOR[cause] +
    (past.has(cause) ? CONFIRMED_WORTH : 0) +
    confirmed.filter(c => c.cause === cause).reduce((sum, { at }) => sum + CONFIRMED_WORTH * fade(now - at), 0)
  const counts = CAUSES.map(cause => [cause, count(cause)] as const)
  const other = DEFAULTS_WORTH * DEFAULT_PRIOR.other
  const total = counts.reduce((sum, [, n]) => sum + n, other)
  return { ...Object.fromEntries(counts.map(([cause, n]) => [cause, n / total])), other: other / total } as Odds
}

/** Half as much every 180 days. A date in the future (another phone's fast clock) counts as today. */
const fade = (age: number) => 0.5 ** (Math.max(0, age) / HALF_LIFE)
