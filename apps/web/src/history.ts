import { CAUSES, personalPrior, type CauseId, type Confirmed, type Tried } from 'engine'
import type { EpisodeRecord, State } from 'log'
import { lastActivity, STALE_AFTER, type Known } from './search'

/** `unknown` = nobody saved how it ended. That is not the same as "no cause found". */
export type Outcome = 'open' | 'calm' | 'gotHelp' | 'noCause' | 'unknown'

/** One time they were upset. Two phones that were offline can each have saved an episode for it. */
export interface Upset {
  startedAt: number
  /** Missing while it is still going on. */
  endedAt?: number
  /** Oldest first. */
  tried: Tried[]
  /** What they stayed calm after. */
  calmAfter: CauseId[]
  /** Emergency signs that needed help. The ones picked by mistake are left out. */
  signs: string[]
  outcome: Outcome
}

/** Every upset, oldest first. A sign picked by mistake with nothing tried isn't one. */
export function upsetsIn(episodes: readonly EpisodeRecord[]): Upset[] {
  const groups = episodes.reduce<EpisodeRecord[][]>((found, episode) => {
    const last = found.at(-1)
    return last && isSameUpset(last, episode) ? [...found.slice(0, -1), [...last, episode]] : [...found, [episode]]
  }, [])
  return groups.filter((parts) => !parts.every((part) => part.ended?.reason === 'mistake' && part.tried.length === 0)).map(join)
}

/** Went on at the same time, or started over after a sign picked by mistake. */
function isSameUpset(parts: EpisodeRecord[], { startedAt }: EpisodeRecord): boolean {
  if (startedAt - Math.max(...parts.map(lastActivity)) >= STALE_AFTER) return false
  return parts.some(({ ended }) => !ended || ended.at > startedAt || ended.reason === 'mistake')
}

function join(parts: EpisodeRecord[]): Upset {
  const tried = parts.flatMap((part) => part.tried).sort((a, b) => a.at - b.at)
  const calmAfter = CAUSES.filter((cause) => tried.some((t) => t.cause === cause && t.result === 'helped' && t.stillCalm))
  const isOpen = parts.some((part) => !part.ended)
  const helped = parts.filter((part) => part.ended?.reason === 'gotHelp')
  return {
    startedAt: parts[0]!.startedAt,
    ...(!isOpen && { endedAt: Math.max(...parts.map((part) => part.ended!.at)) }),
    tried, calmAfter,
    signs: [...new Set(helped.flatMap((part) => part.redFlags ?? []))],
    outcome: isOpen ? 'open' : helped.length > 0 ? 'gotHelp' : calmAfter.length > 0 ? 'calm' : hasNoCause(parts, tried) ? 'noCause' : 'unknown',
  }
}

/** Somebody looked, stopped, and nothing had helped. A "helped" nobody followed up could have been the cause. */
function hasNoCause(parts: EpisodeRecord[], tried: Tried[]): boolean {
  return parts.some((part) => part.ended?.reason === 'stopped')
    && tried.some((t) => t.result !== 'couldntTry')
    && !tried.some((t) => t.result === 'helped' && t.stillCalm === undefined)
}

/** At most one per cause for each upset, however many phones logged it. */
export function confirmedIn(upsets: readonly Upset[]): Confirmed[] {
  return upsets.flatMap(({ tried, calmAfter }) => calmAfter.map((cause) => ({
    cause, at: tried.findLast((t) => t.cause === cause && t.stillCalm)!.at,
  })))
}

export const noCauseFoundAt = (upsets: readonly Upset[]): number[] =>
  upsets.filter((upset) => upset.outcome === 'noCause').map((upset) => upset.endedAt!)

/**
 * What this person's history says before a search that started at `startedAt`.
 * Only earlier upsets count, so the odds can't move during a search and every phone gets the same ones.
 */
export function knownBefore({ profile, episodes }: State, startedAt: number): Known {
  const earlier = upsetsIn(episodes).filter(({ endedAt }) => endedAt !== undefined && endedAt <= startedAt)
  const confirmed = confirmedIn(earlier)
  const reasons = CAUSES.flatMap((cause) => {
    const times = confirmed.filter((one) => one.cause === cause).length
    if (times > 0) return [[cause, `They calmed down after this ${times === 1 ? 'once' : `${times} times`} before.`]]
    return profile.pastCauses?.includes(cause) ? [[cause, 'The family says this has caused trouble before.']] : []
  })
  return { prior: personalPrior(profile, confirmed, startedAt), reasons: Object.fromEntries(reasons) }
}
