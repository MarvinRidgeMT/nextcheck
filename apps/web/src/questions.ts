import { pickQuestion, type Question } from 'engine'
import type { QuestionRecord, State } from 'log'
import { changesNow } from './days'
import { confirmedIn, noCauseFoundAt, upsetsIn } from './history'

const DAY = 86_400_000
/** The app asks "Did anyone act on this?" this long after the question was asked. */
const ASK_AGAIN_AFTER = 7 * DAY
/** Our guess. A change that is still going on this long after somebody acted is worth asking about again. */
const CHANGE_COMES_BACK_AFTER = 14 * DAY

export interface NextQuestion extends Question {
  /** When it was last asked, if nobody acted on it then. */
  askedBefore?: number
}

/** The one question to ask next, or null. Never the same one again while it waits for an answer. */
export function questionFor(state: State, now: number): NextQuestion | null {
  const upsets = upsetsIn(state.episodes)
  // Somebody acted on these, so only what happened since then can raise a question again.
  const acted = actedOn(state.questions)
  const isNew = (at: number) => at > acted
  const isStillOpen = now - acted >= CHANGE_COMES_BACK_AFTER
  const question = pickQuestion({
    confirmed: confirmedIn(upsets).filter(({ at }) => isNew(at)),
    changes: changesNow(state, now).filter(({ days }) => isStillOpen || isNew(now - days * DAY)),
    noCauseFoundAt: noCauseFoundAt(upsets).filter(isNew),
  }, [], now)
  if (!question || state.questions.some((one) => one.rule === question.rule && isPending(one))) return null
  const ignored = state.questions.findLast((one) => one.rule === question.rule && one.answer === 'no')
  return { ...question, ...(ignored && { askedBefore: ignored.raisedAt }) }
}

const actedOn = (questions: readonly QuestionRecord[]): number =>
  Math.max(-Infinity, ...questions.filter((one) => one.answer === 'yes').map((one) => one.raisedAt))

const isPending = ({ answer }: QuestionRecord): boolean => answer === undefined || answer === 'waiting'

/** A question that was asked and hasn't had a yes or no. */
export interface FollowUp {
  /** More than one if two phones raised it while offline. An answer goes to all of them. */
  ids: string[]
  text: string
  raisedAt: number
  isWaiting: boolean
  isDue: boolean
}

export function followUps(questions: readonly QuestionRecord[], now: number): FollowUp[] {
  const pending = questions.filter(isPending)
  return [...new Set(pending.map((one) => one.rule))].map((rule) => {
    const same = pending.filter((one) => one.rule === rule)
    const { text, raisedAt } = same[0]!
    const isWaiting = same.some((one) => one.answer === 'waiting')
    // The record doesn't say when "waiting" was picked, so it counts as picked on time.
    const isDue = now - raisedAt >= ASK_AGAIN_AFTER * (isWaiting ? 2 : 1)
    return { ids: same.map((one) => one.id), text, raisedAt, isWaiting, isDue }
  })
}
