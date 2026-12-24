import { applyTried, startOdds } from './belief'
import { CATALOG, CAUSES, type Catalog } from './catalog'
import { explain } from './explain'
import { bellCurve, seededRandom } from './random'
import type { CauseId, Claim, Decision, Episode, Facts, GetHelp, Odds, Sureness, Tried } from './types'

const MINUTE = 60_000
const CLAIM_LASTS = 5 * MINUTE
const HIDE_AFTER_COULDNT_TRY = 15 * MINUTE
const GET_HELP_AFTER = 30 * MINUTE
const GET_HELP_OTHER = 0.3
const SHAKES = 64
const SPREAD = 0.4
/** Absorbs rounding, so a chance of exactly 30% counts as 30%. */
const ROUNDING = 1e-9

/** The one check to do next, why, how sure we are, and whether to show the family's plan. */
export function nextCheck(
  prior: Odds, ep: Episode, now: number, seed: number, catalog: Catalog = CATALOG,
): Decision {
  const odds = applyTried(startOdds(prior, ep.facts, ep.painSigns), ep.tried, catalog)
  const open = CAUSES.filter(cause => isOpen(cause, ep, now))
  // The runner-up comes from the same list, because on a close call the caregiver may pick it.
  const allowed = isPainDue(ep, catalog) ? open.filter(cause => isPain(cause, catalog)) : open
  const [check = null, runnerUp = null] = rankChecks(odds, allowed, catalog)
  return {
    check,
    runnerUp,
    reasons: check === null ? [] : explain(check, currentFacts(ep), {
      painGuard: check !== rankChecks(odds, open, catalog)[0],
      secondLook: ep.tried.some(t => t.cause === check && isCompleted(t)),
      painSigns: ep.painSigns,
    }),
    sureness: check === null ? 'close' : howSure(check, allowed, prior, ep, seed, catalog),
    getHelp: whenToGetHelp(odds, ep, now, check),
  }
}

/** Best chance of solving it per minute first. Ties keep the catalog's order, so every phone agrees. */
export function rankChecks(odds: Odds, causes: CauseId[], catalog: Catalog = CATALOG): CauseId[] {
  // Rounded to 12 digits, so a tie on paper is a tie here too.
  const perMinute = (cause: CauseId) =>
    Number(((odds[cause] * catalog[cause].finds) / catalog[cause].minutes).toPrecision(12))
  return causes.toSorted((a, b) => perMinute(b) - perMinute(a))
}

export function surenessFor(wins: number, runs: number): Sureness {
  const share = wins / runs
  return share >= 0.8 ? 'best' : share >= 0.5 ? 'good' : 'close'
}

const isPain = (cause: CauseId, catalog: Catalog) => catalog[cause].group === 'pain'
const isCompleted = (t: Tried) => t.result !== 'couldntTry'

function isOpen(cause: CauseId, ep: Episode, now: number): boolean {
  const mine = ep.tried.filter(t => t.cause === cause)
  const last = mine.filter(isCompleted).at(-1)
  const claimed = ep.claims.some(c => c.cause === cause && c.until > now)
  const couldntTryLately = mine.some(t => !isCompleted(t) && now - t.at < HIDE_AFTER_COULDNT_TRY)
  const helpedSoFar = last?.result === 'helped' && last.stillCalm !== false
  return !claimed && !couldntTryLately && !helpedSoFar
}

/**
 * A pain check must be one of the first two completed checks, and the first if pain signs are showing.
 * A non-pain check someone has started counts too: otherwise two helpers could finish one each.
 */
function isPainDue(ep: Episode, catalog: Catalog): boolean {
  const completed = ep.tried.filter(isCompleted)
  if (completed.some(t => isPain(t.cause, catalog))) return false
  const started = ep.claims.some(c => !isPain(c.cause, catalog) && isInProgress(c, ep))
  return ep.painSigns || completed.length > 0 || started
}

/**
 * Still being done: more helpers started this check than have answered since. An expired claim still counts,
 * because a slow check can finish after its claim runs out.
 */
function isInProgress(claim: Claim, { claims, tried }: Episode): boolean {
  const started = claims.filter(c => c.cause === claim.cause && c.until >= claim.until).length
  const answered = tried.filter(t => t.cause === claim.cause && t.at >= claim.until - CLAIM_LASTS).length
  return started > answered
}

/** The facts still worth quoting. Once they have eaten, "the last meal was 6 hours ago" is no longer true. */
function currentFacts({ facts, tried }: Episode): Facts {
  const done = (cause: CauseId) => tried.some(t => t.cause === cause && isCompleted(t))
  return {
    ...facts,
    ...(done('hunger') && { hoursSinceMeal: undefined }),
    ...(done('toilet') && { hoursSinceToilet: undefined }),
    ...(done('noise') && { loud: undefined }),
  }
}

function whenToGetHelp(odds: Odds, ep: Episode, now: number, check: CauseId | null): GetHelp {
  if (odds.other >= GET_HELP_OTHER - ROUNDING) return 'other'
  if (now - ep.startedAt >= GET_HELP_AFTER) return 'time'
  return check === null ? 'empty' : null
}

/** Our numbers are guesses, so make the choice again with shaken numbers and count how often it holds. */
function howSure(
  check: CauseId, allowed: CauseId[], prior: Odds, ep: Episode, seed: number, catalog: Catalog,
): Sureness {
  const random = seededRandom(seed)
  const shake = () => Math.exp(SPREAD * bellCurve(random))
  const wins = Array.from({ length: SHAKES }, () => {
    const shakenPrior = { ...prior, ...mapCauses(cause => prior[cause] * shake()) }
    const shakenCatalog = mapCauses(cause => {
      const { group, minutes, finds } = catalog[cause]
      const found = finds * shake() // shaken against the chance of missing, so it stays between 0 and 1
      return { group, minutes: minutes * shake(), finds: found / (found + 1 - finds) }
    })
    const odds = applyTried(startOdds(shakenPrior, ep.facts, ep.painSigns), ep.tried, shakenCatalog)
    return rankChecks(odds, allowed, shakenCatalog)[0] === check
  }).filter(Boolean).length
  return surenessFor(wins, SHAKES)
}

function mapCauses<T>(value: (cause: CauseId) => T): Record<CauseId, T> {
  return Object.fromEntries(CAUSES.map(cause => [cause, value(cause)])) as Record<CauseId, T>
}
