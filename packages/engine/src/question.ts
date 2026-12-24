import { CATALOG, CAUSES } from './catalog'
import type { Confirmed } from './personal'
import type { CauseId, Change, Pattern, Question } from './types'

/** What the rules look at. Plain data, so the engine doesn't need to know how the app stores it. */
export interface Findings {
  /** Every cause that turned out to be right, and when. */
  confirmed: readonly Confirmed[]
  /** Today's changes, from `changes()`. */
  changes: readonly Change[]
  /** When each episode that ended without a cause ended. Leave out the ones started by mistake. */
  noCauseFoundAt: readonly number[]
}

const DAY = 86_400_000
const RECENT_DAYS = 30
const CONFIRMED_TIMES = 2
const CHANGE_DAYS = 3
const NO_CAUSE_TIMES = 3

/** What each pain check was about: what a caregiver saw or did, never the name of an illness. */
const ABOUT: Partial<Record<CauseId, string>> = {
  ear: 'their ears',
  teeth: 'their teeth and mouth',
  constipation: 'their tummy and trouble passing stool',
  reflux: 'food or acid coming back up',
  injury: 'a sore or hurt place',
  fever: 'a high temperature or seeming ill',
  urinary: 'pain when peeing',
}

/** The one question for the doctor, from fixed rules: the first that matches wins. null = nothing to raise yet. */
export function pickQuestion(findings: Findings, patterns: readonly Pattern[], now: number): Question | null {
  const isRecent = (at: number) => now - at <= RECENT_DAYS * DAY

  const pattern = patterns[0]
  if (pattern) return { rule: 1, about: pattern.suspect, text: `${pattern.text} Could this be part of what upsets them?` }

  const pain = mostConfirmedPain(findings.confirmed.filter(({ at }) => isRecent(at)))
  if (pain) {
    return { rule: 2, about: pain.cause, text: `${pain.times} times in the last ${RECENT_DAYS} days, they calmed down after a check about ${ABOUT[pain.cause]}. Could you look into this?` }
  }

  const change = findings.changes.filter(({ days }) => days >= CHANGE_DAYS).toSorted((a, b) => b.days - a.days)[0]
  if (change) return { rule: 3, about: change.about, text: `${change.text} What could be behind this change?` }

  const noCause = findings.noCauseFoundAt.filter(isRecent).length
  if (noCause >= NO_CAUSE_TIMES) {
    return { rule: 4, text: `${noCause} upsets in the last ${RECENT_DAYS} days ended with no cause found. What else should we look for?` }
  }
  return null
}

/** The pain cause confirmed most often, at least twice. On a tie, the most recent one. */
function mostConfirmedPain(confirmed: readonly Confirmed[]): { cause: CauseId; times: number } | undefined {
  return CAUSES.filter(cause => CATALOG[cause].group === 'pain')
    .map(cause => {
      const dates = confirmed.filter(c => c.cause === cause).map(c => c.at)
      return { cause, times: dates.length, latest: Math.max(...dates) }
    })
    .filter(({ times }) => times >= CONFIRMED_TIMES)
    .toSorted((a, b) => b.times - a.times || b.latest - a.latest)[0]
}
