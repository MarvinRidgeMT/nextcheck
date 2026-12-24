import { DEFAULT_PRIOR, nextCheck, type CauseId, type Decision, type Episode, type GetHelp, type Sureness } from 'engine'
import type { EpisodeRecord } from 'log'

/** The same on every phone, so they all make the same choice. */
const SEED = 1
/** Must match the engine, which works out when a check was started from when its claim ends. */
export const CLAIM_LASTS = 5 * 60_000
const ASK_STILL_CALM_AFTER = 10 * 60_000
/** Our guess. After this long with nothing done, being upset again is probably something new. */
const STALE_AFTER = 2 * 60 * 60_000

export interface Option { cause: CauseId; reasons: string[] }
/** Two options on a close call, otherwise one. */
export interface Offer { name: 'offer'; options: Option[]; sureness: Sureness; getHelp: GetHelp }
export interface Doing extends Option { name: 'check'; sureness: Sureness; getHelp: GetHelp }
export interface Calm { name: 'calm'; causes: CauseId[]; askAt: number; due: boolean; getHelp: GetHelp }
export interface NothingLeft { name: 'nothingLeft'; getHelp: GetHelp }

export type View =
  | { name: 'home' }
  | { name: 'redFlags' }
  | { name: 'emergency'; flags: string[] }
  | { name: 'stale' }
  | Doing | Calm | Offer | NothingLeft

/**
 * What this phone should show. Worked out from the saved episode, so reopening the app changes nothing.
 * `carriedOn` is the id of an old episode the caregiver has said is still going.
 */
export function viewOf(ep: EpisodeRecord | null, deviceId: string, now: number, carriedOn?: string): View {
  if (!ep) return { name: 'home' }
  if (ep.redFlags === null) return { name: 'redFlags' }
  if (ep.redFlags.length > 0) return { name: 'emergency', flags: ep.redFlags }

  const mine = ep.claims.findLast((claim) => claim.deviceId === deviceId)
  const waiting = ep.tried.filter((t) => t.result === 'helped' && t.stillCalm === undefined)
  const isWaiting = !mine && waiting.length > 0
  // The emergency signs were answered long ago, so don't go straight to a check.
  if (!isWaiting && ep.id !== carriedOn && now - lastActivity(ep) >= STALE_AFTER) return { name: 'stale' }

  // The engine never offers a claimed check, so ask it as if this phone had not claimed anything.
  const others = { ...ep, claims: ep.claims.filter((claim) => claim.deviceId !== deviceId) }
  const decision = decide(others, now)
  const { getHelp } = decision

  // A claim is removed once it is answered. So one that is still here is unfinished, even after its 5 minutes.
  if (mine) return { name: 'check', ...asOffered(others, mine.cause, mine.until - CLAIM_LASTS), getHelp }

  if (isWaiting) {
    const askAt = Math.max(...waiting.map((t) => t.at)) + ASK_STILL_CALM_AFTER
    return { name: 'calm', causes: [...new Set(waiting.map((t) => t.cause))], askAt, due: now >= askAt, getHelp }
  }

  const options = optionsFrom(decision, others, now)
  return options.length > 0
    ? { name: 'offer', options, sureness: decision.sureness, getHelp }
    : { name: 'nothingLeft', getHelp }
}

const lastActivity = ({ startedAt, tried, claims }: Episode): number =>
  Math.max(startedAt, ...tried.map((t) => t.at), ...claims.map((claim) => claim.until - CLAIM_LASTS))

const decide = (ep: Episode, now: number): Decision => nextCheck(DEFAULT_PRIOR, ep, now, SEED)

function optionsFrom({ check, runnerUp, reasons, sureness }: Decision, ep: Episode, now: number): Option[] {
  if (check === null) return []
  if (sureness !== 'close' || runnerUp === null) return [{ cause: check, reasons }]
  // The engine explains only its first choice. "Couldn't try" hides that one without changing the odds.
  const withoutFirst: Episode = { ...ep, tried: [...ep.tried, { cause: check, result: 'couldntTry', at: now }] }
  return [{ cause: check, reasons }, { cause: runnerUp, reasons: decide(withoutFirst, now).reasons }]
}

/** The check as it looked when it was started: the same reasons and sureness, from what was known then. */
function asOffered(ep: Episode, cause: CauseId, startedAt: number): Option & { sureness: Sureness } {
  const then: Episode = { ...ep, tried: ep.tried.filter((t) => t.at <= startedAt) }
  const decision = decide(then, startedAt)
  const option = optionsFrom(decision, then, startedAt).find((o) => o.cause === cause)
  // Another phone's events can arrive late and change what would have been offered.
  return { ...(option ?? { cause, reasons: ['You started this check.'] }), sureness: decision.sureness }
}
