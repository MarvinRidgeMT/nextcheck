import { timeOf } from './clock'
import type { Claim, Daily, Episode, Question, Tried } from './engineTypes'
import { readKnown, type Event, type EventData, type KnownEvent, type Profile } from './events'

/** One time an emergency sign was picked. `id` is the event's. */
export interface Sign { id: string; flag: string }

/** The engine's Episode, plus what the screens and the doctor page need. */
export interface EpisodeRecord extends Episode {
  id: string
  /** null = not asked yet, [] = "none of these". */
  redFlags: string[] | null
  /** Which phone is doing each check, so a reopened app can return to its own. */
  claims: (Claim & { deviceId: string })[]
  ended?: { at: number; reason: string }
  /** Each time a sign was picked, and which of those somebody answered on Get help. Use `openSigns`. */
  signs?: Sign[]
  answeredSigns?: string[]
}

export interface QuestionRecord extends Question {
  id: string
  raisedAt: number
  answer?: EventData<'questionAnswered'>['answer']
}

export interface State {
  /** A missing field means nobody has filled it in. */
  profile: Partial<Profile>
  /** Oldest day first. Missing taps stay missing; they never become "no". */
  daily: Daily[]
  /** Every episode, in the order they started. */
  episodes: EpisodeRecord[]
  /** The newest episode that hasn't ended. */
  openEpisode: EpisodeRecord | null
  questions: QuestionRecord[]
  /** The newest clock seen. Pass it to `tick` as `last`. */
  lastClock: string
  /** Ids of events that were kept but not used: unknown type, unreadable data, or about an episode we don't have. */
  ignored: string[]
}

const EMPTY: State = {
  profile: {}, daily: [], episodes: [], openEpisode: null, questions: [], lastClock: '', ignored: [],
}

/** Rebuilds everything from the events. The same events give the same state in any order, repeated or not. */
export function replay(events: readonly Event[]): State {
  const state = inOrder(events).reduce<State>((before, event) => {
    const known = readKnown(event)
    const after = known && apply(before, known)
    return { ...(after ?? { ...before, ignored: [...before.ignored, event.id] }), lastClock: event.clock }
  }, EMPTY)
  return { ...state, openEpisode: state.episodes.findLast((episode) => !episode.ended) ?? null }
}

/** By clock, then id, with repeats removed. */
function inOrder(events: readonly Event[]): Event[] {
  const unique = [...new Map(events.map((event) => [event.id, event])).values()]
  return unique.sort((a, b) => compare(a.clock, b.clock) || compare(a.id, b.id))
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** The state after one event, or null if the event can't be used. */
function apply(state: State, event: KnownEvent): State | null {
  const at = timeOf(event.clock)
  switch (event.type) {
    case 'profileSet':
      return { ...state, profile: { ...state.profile, [event.data.field]: event.data.value } }
    case 'dailyLogged':
      return { ...state, daily: logDay(state.daily, event.data) }
    case 'episodeStarted':
      return { ...state, episodes: startEpisode(state.episodes, event.data, at) }
    case 'questionRaised':
      return { ...state, questions: raiseQuestion(state.questions, event.data, at) }
    case 'questionAnswered': {
      const { questionId, answer } = event.data
      const questions = updateById(state.questions, questionId, (question) => ({ ...question, answer }))
      return questions && { ...state, questions }
    }
    default: {
      const episodes = updateById(state.episodes, event.data.episodeId, (episode) => applyToEpisode(episode, event, at))
      return episodes && { ...state, episodes }
    }
  }
}

type EpisodeEvent = Extract<KnownEvent, {
  type: 'redFlagAnswered' | 'checkClaimed' | 'checkResult' | 'calmConfirmed' | 'episodeEnded'
}>

function applyToEpisode(episode: EpisodeRecord, event: EpisodeEvent, at: number): EpisodeRecord {
  switch (event.type) {
    case 'redFlagAnswered':
      return {
        ...episode,
        redFlags: addRedFlag(episode.redFlags ?? [], event.data.flag),
        ...(event.data.flag !== 'none' && { signs: [...(episode.signs ?? []), { id: event.id, flag: event.data.flag }] }),
      }
    case 'checkClaimed': {
      const { causeId: cause, until } = event.data
      const claim = { cause, until, deviceId: event.deviceId }
      return { ...episode, claims: [...withoutClaim(episode, event), claim] }
    }
    case 'checkResult': {
      const { causeId: cause, result } = event.data
      return { ...episode, claims: withoutClaim(episode, event), tried: [...episode.tried, { cause, result, at }] }
    }
    case 'calmConfirmed':
      return { ...episode, tried: answerStillCalm(episode.tried, event.data) }
    case 'episodeEnded':
      return endEpisode(episode, event.data, at)
  }
}

/** Endings that can only be picked on the Get help screen. */
const FROM_GET_HELP = ['gotHelp', 'mistake']

/** Emergency signs that nobody has answered on Get help. They count even after another phone ended the episode. */
export function openSigns({ signs = [], answeredSigns = [] }: EpisodeRecord): Sign[] {
  return signs.filter((sign) => !answeredSigns.includes(sign.id))
}

/** The first ending counts, except that one from Get help replaces one from anywhere else. */
function endEpisode(episode: EpisodeRecord, { reason, seen }: EventData<'episodeEnded'>, at: number): EpisodeRecord {
  const isFromHelp = FROM_GET_HELP.includes(reason)
  const replaces = isFromHelp && !FROM_GET_HELP.includes(episode.ended?.reason ?? '')
  const ended = episode.ended && !replaces ? episode.ended : { at, reason }
  if (!isFromHelp) return { ...episode, ended }
  const covered = seen ?? (episode.signs ?? []).map((sign) => sign.id)
  return { ...episode, ended, answeredSigns: [...(episode.answeredSigns ?? []), ...covered] }
}

/** A flag stays once raised. Another phone answering "none" must not hide it. */
function addRedFlag(flags: string[], flag: string): string[] {
  return flag === 'none' || flags.includes(flag) ? flags : [...flags, flag]
}

function withoutClaim(episode: EpisodeRecord, { deviceId, data }: { deviceId: string; data: { causeId: string } }) {
  return episode.claims.filter((claim) => claim.deviceId !== deviceId || claim.cause !== data.causeId)
}

/** Answers every "helped" still waiting for this cause. If none is waiting, changes the newest answer. */
function answerStillCalm(tried: Tried[], { causeId, stillCalm }: EventData<'calmConfirmed'>): Tried[] {
  const helped = tried.filter((t) => t.cause === causeId && t.result === 'helped')
  const waiting = helped.filter((t) => t.stillCalm === undefined)
  const targets = waiting.length > 0 ? waiting : helped.slice(-1)
  return tried.map((t) => (targets.includes(t) ? { ...t, stillCalm } : t))
}

function startEpisode(
  episodes: EpisodeRecord[], { episodeId, facts, painSigns }: EventData<'episodeStarted'>, at: number,
): EpisodeRecord[] {
  if (episodes.some((episode) => episode.id === episodeId)) return episodes
  return [...episodes, { id: episodeId, startedAt: at, facts, painSigns, tried: [], claims: [], redFlags: null }]
}

function raiseQuestion(
  questions: QuestionRecord[], { questionId, rule, text }: EventData<'questionRaised'>, at: number,
): QuestionRecord[] {
  if (questions.some((question) => question.id === questionId)) return questions
  return [...questions, { id: questionId, rule, text, raisedAt: at }]
}

function logDay(days: Daily[], { date, signal, value }: EventData<'dailyLogged'>): Daily[] {
  const today = days.find((day) => day.date === date) ?? { date }
  const others = days.filter((day) => day.date !== date)
  return [...others, { ...today, [signal]: value }].sort((a, b) => compare(a.date, b.date))
}

function updateById<T extends { id: string }>(items: T[], id: string, update: (item: T) => T): T[] | null {
  return items.some((item) => item.id === id) ? items.map((item) => (item.id === id ? update(item) : item)) : null
}
