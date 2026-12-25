import { CAUSES, pickQuestion, type Findings, type Pattern, type Question } from 'engine'
import type { QuestionRecord, State } from 'log'
import { changesNow, dayOf } from './days'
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

/** The same rule about the same thing. A question about ears says nothing about one on teeth. */
type Topic = Pick<Question, 'rule' | 'about'>
const isAbout = ({ rule, about }: Topic) => (one: Topic) => one.rule === rule && one.about === about
const isPending = ({ answer }: QuestionRecord): boolean => answer === undefined || answer === 'waiting'

/**
 * The one question to ask next, or null. Never one that is still waiting for an answer.
 * Once somebody has acted, only what happened since then can bring it back. Its text still counts everything.
 */
export function questionFor({ questions, ...state }: State, now: number, patterns: readonly Pattern[] = []): NextQuestion | null {
  const isWaiting = (topic: Topic) => questions.filter(isAbout(topic)).some(isPending)
  const actedOn = (topic: Topic) =>
    Math.max(-Infinity, ...questions.filter(isAbout(topic)).filter((one) => one.answer === 'yes').map((one) => one.actedAt ?? one.raisedAt))
  // The days before somebody acted on a link were already left out when the patterns were worked out.
  const openLinks = patterns.filter(({ suspect }) => !isWaiting({ rule: 1, about: suspect }))
  const pick = (found: Partial<Findings>, links: readonly Pattern[] = []) => pickQuestion({ confirmed: [], changes: [], noCauseFoundAt: [], ...found }, links, now)

  const upsets = upsetsIn(state.episodes)
  const noCause = noCauseFoundAt(upsets)
  const all = confirmedIn(upsets)
  const confirmed = CAUSES.flatMap((about) => {
    const topic: Topic = { rule: 2, about }
    const ofCause = all.filter((one) => one.cause === about)
    return !isWaiting(topic) && pick({ confirmed: ofCause.filter(({ at }) => at > actedOn(topic)) }) ? ofCause : []
  })
  const changes = changesNow(state, now).filter(({ about, from }) => {
    const topic: Topic = { rule: 3, about }
    const acted = actedOn(topic)
    return !isWaiting(topic) && (now - acted >= CHANGE_COMES_BACK_AFTER || from > dayOf(acted))
  })
  const isNoCauseDue = !isWaiting({ rule: 4 }) && pick({ noCauseFoundAt: noCause.filter((at) => at > actedOn({ rule: 4 })) })

  const question = pick({ confirmed, changes, noCauseFoundAt: isNoCauseDue ? noCause : [] }, openLinks)
  if (!question) return null
  const ignored = questions.findLast((one) => isAbout(question)(one) && one.answer === 'no' && one.raisedAt > actedOn(question))
  return { ...question, ...(ignored && { askedBefore: ignored.raisedAt }) }
}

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
  return pending.filter((one) => pending.find(isAbout(one)) === one).map((first) => {
    const same = pending.filter(isAbout(first))
    return {
      ids: same.map((one) => one.id), text: first.text, raisedAt: first.raisedAt,
      isWaiting: same.some((one) => one.answer === 'waiting'),
      isDue: now - Math.max(...same.map(waitingFrom)) >= ASK_AGAIN_AFTER,
    }
  })
}

const waitingFrom = ({ answer, raisedAt, waitingSince }: QuestionRecord): number =>
  waitingSince ?? (answer === 'waiting' ? raisedAt + ASK_AGAIN_AFTER : raisedAt)
