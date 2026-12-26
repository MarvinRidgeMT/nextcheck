import { DEFAULT_PRIOR, nextCheck, type CauseId, type Decision, type Episode, type GetHelp, type Odds, type Sureness, type Tried } from 'engine'
import { openSigns, type EpisodeRecord } from 'log'
import { asTapped } from './facts'

/** The same on every phone, so they all make the same choice. */
const SEED = 1
/** Must match the engine, which works out when a check was started from when its claim ends. */
export const CLAIM_LASTS = 5 * 60_000
const ASK_STILL_CALM_AFTER = 10 * 60_000
/** Our guess. After this long with nothing done, being upset again is probably something new. */
export const STALE_AFTER = 2 * 60 * 60_000

/** What this person's history adds: their own starting odds, and why a cause got more likely. See `knownBefore`. */
export interface Known { prior: Readonly<Odds>; reasons: Partial<Record<CauseId, string>> }
/** What the engine says when no fact points to a check. It doesn't know this person's history, so don't show both. */
export const NO_REASON = 'Nothing you entered points to this one. It’s our next best guess.'
const NOTHING_KNOWN: Known = { prior: DEFAULT_PRIOR, reasons: {} }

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
export function viewOf(
  ep: EpisodeRecord | null, deviceId: string, now: number, carriedOn?: string, known: Known = NOTHING_KNOWN,
): View {
  if (!ep) return { name: 'home' }
  if (ep.redFlags === null) return { name: 'redFlags' }
  if (ep.redFlags.length > 0) return { name: 'emergency', flags: ep.redFlags }

  const mine = ep.claims.findLast((claim) => claim.deviceId === deviceId)
  const waiting = ep.tried.filter(isWaiting)
  const askCalm = !mine && waiting.length > 0
  // The emergency signs were answered long ago, so don't go straight to a check.
  if (!askCalm && ep.id !== carriedOn && now - lastActivity(ep) >= STALE_AFTER) return { name: 'stale' }

  // The engine never offers a claimed check, so ask it as if this phone had not claimed anything.
  const others = { ...ep, claims: ep.claims.filter((claim) => claim.deviceId !== deviceId) }
  const decision = decide(others, now, known)
  const { getHelp } = decision

  // A claim is removed once it is answered. So one that is still here is unfinished, even after its 5 minutes.
  if (mine) return { name: 'check', ...asOffered(others, mine.cause, mine.until - CLAIM_LASTS, known), getHelp }

  if (askCalm) {
    const askAt = Math.max(...waiting.map((t) => t.at)) + ASK_STILL_CALM_AFTER
    return { name: 'calm', causes: waitingCauses(ep), askAt, due: now >= askAt, getHelp }
  }

  const options = optionsFrom(decision, others, now, known)
  return options.length > 0
    ? { name: 'offer', options, sureness: decision.sureness, getHelp }
    : { name: 'nothingLeft', getHelp }
}

/**
 * `parts` are the saved episodes behind it. Each answer has to go to the one it is about.
 * `forgotten` are older ones that were left open. Close them with this one, or they would come back.
 */
export interface Search { episode: EpisodeRecord; parts: EpisodeRecord[]; forgotten?: EpisodeRecord[] }

/**
 * The search that is under way. Two phones that were offline can each have started an episode for the same upset.
 * Showing only the newest would hide what the other phone tried, and any emergency sign it picked.
 */
export function openSearch(episodes: EpisodeRecord[]): Search | null {
  const open = episodes.flatMap((ep) => {
    if (!ep.ended) return [ep]
    const left = openSigns(ep).map((sign) => sign.flag)
    return left.length > 0 ? [{ ...ep, redFlags: [...new Set(left)] }] : []
  })
  const newest = open.at(-1)
  if (!newest) return null
  // An emergency sign is never too old to show.
  const isPart = (ep: EpisodeRecord) =>
    Boolean(ep.redFlags?.length) || newest.startedAt - lastActivity(ep) < STALE_AFTER
  const parts = open.filter(isPart)
  const left = open.filter((ep) => !isPart(ep))
  const forgotten = left.length > 0 ? { forgotten: left } : {}
  if (parts.length === 1) return { episode: newest, parts, ...forgotten }
  const answered = parts.flatMap((ep) => ep.redFlags ?? [])
  return {
    parts,
    ...forgotten,
    episode: {
      id: newest.id,
      startedAt: Math.min(...parts.map((ep) => ep.startedAt)),
      facts: parts.reduceRight((known, ep) => ({ ...known, ...ep.facts }), {}),
      painSigns: parts.some((ep) => ep.painSigns),
      tried: parts.flatMap((ep) => ep.tried).sort((a, b) => a.at - b.at),
      claims: parts.flatMap((ep) => ep.claims).sort((a, b) => a.until - b.until),
      redFlags: parts.every((ep) => ep.redFlags === null) ? null : [...new Set(answered)],
    },
  }
}

/**
 * The ids of the signs that an answer on Get help is about. "I picked that by mistake" is only about the ones picked
 * on this phone, so it can't cancel somebody else's emergency. If none of those are left, it is about the rest.
 */
export function signsMeant(parts: EpisodeRecord[], reason: string, deviceId: string): string[] {
  const open = parts.flatMap(openSigns)
  const own = open.filter((sign) => sign.deviceId === deviceId)
  return (reason === 'mistake' && own.length > 0 ? own : open).map((sign) => sign.id)
}

/** Whether every sign that is left was picked on another phone. Get help says so, because taking it back is not "mine". */
export function areSignsFromOthers(parts: EpisodeRecord[], deviceId: string): boolean {
  const open = parts.flatMap(openSigns)
  return open.length > 0 && open.every((sign) => sign.deviceId !== deviceId)
}

const isWaiting = (t: Tried): boolean => t.result === 'helped' && t.stillCalm === undefined
/** Checks that helped, where nobody has said yet if they are still calm. */
export const waitingCauses = (ep: Episode): CauseId[] => [...new Set(ep.tried.filter(isWaiting).map((t) => t.cause))]

export const lastActivity = ({ startedAt, tried, claims }: Episode): number =>
  Math.max(startedAt, ...tried.map((t) => t.at), ...claims.map((claim) => claim.until - CLAIM_LASTS))

const decide = (ep: Episode, now: number, { prior }: Known): Decision => nextCheck(prior, ep, now, SEED)

function optionsFrom({ check, runnerUp, reasons, sureness }: Decision, ep: Episode, now: number, known: Known): Option[] {
  if (check === null) return []
  const option = (cause: CauseId, said: string[]): Option => {
    const why = said.map(asTapped)
    const before = known.reasons[cause]
    return { cause, reasons: before ? [...why.filter((reason) => reason !== NO_REASON), before] : why }
  }
  if (sureness !== 'close' || runnerUp === null) return [option(check, reasons)]
  // The engine explains only its first choice. "Couldn't try" hides that one without changing the odds.
  const withoutFirst: Episode = { ...ep, tried: [...ep.tried, { cause: check, result: 'couldntTry', at: now }] }
  return [option(check, reasons), option(runnerUp, decide(withoutFirst, now, known).reasons)]
}

/** The check as it looked when it was started: the same reasons and sureness, from what had been tried then. */
function asOffered(ep: Episode, cause: CauseId, startedAt: number, known: Known): Option & { sureness: Sureness } {
  const then: Episode = { ...ep, tried: ep.tried.filter((t) => t.at <= startedAt) }
  const decision = decide(then, startedAt, known)
  const option = optionsFrom(decision, then, startedAt, known).find((o) => o.cause === cause)
  // Another phone's events can arrive late and change what would have been offered.
  return { ...(option ?? { cause, reasons: ['You started this check.'] }), sureness: decision.sureness }
}
