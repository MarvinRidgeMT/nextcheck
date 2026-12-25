import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { receive, tick } from './clock'
import type { Event } from './events'
import { openSigns, replay } from './replay'
import { CIRCLE, clockAt, event, HOUR, MINUTE, NINE_AM, PHONE_A, PHONE_B, uuid } from './testing'

const start = (n: number, minute: number, episodeId = 'ep1', device = PHONE_A) =>
  event(n, minute, 'episodeStarted', { episodeId, facts: { daysSinceStool: 3 }, painSigns: true }, device)
const result = (n: number, minute: number, causeId: string, outcome: string, device = PHONE_A) =>
  event(n, minute, 'checkResult', { episodeId: 'ep1', causeId, result: outcome }, device)
const calm = (n: number, minute: number, stillCalm: boolean, device = PHONE_A) =>
  event(n, minute, 'calmConfirmed', { episodeId: 'ep1', causeId: 'ear', stillCalm }, device)
const claim = (n: number, minute: number, causeId: string, device = PHONE_A) =>
  event(n, minute, 'checkClaimed', { episodeId: 'ep1', causeId, until: NINE_AM + (minute + 5) * MINUTE }, device)
const end = (n: number, minute: number, episodeId = 'ep1') =>
  event(n, minute, 'episodeEnded', { episodeId, reason: 'calm' })
const flag = (n: number, minute: number, answer: string, device = PHONE_A) =>
  event(n, minute, 'redFlagAnswered', { episodeId: 'ep1', flag: answer }, device)
const at = (minute: number) => NINE_AM + minute * MINUTE

describe('merging', () => {
  // Few ids, causes, dates and times, so the events really do clash with each other.
  const episodeId = fc.constantFrom('ep1', 'ep2')
  const causeId = fc.constantFrom('ear', 'hunger')
  const typeAndData = fc.oneof(
    fc.record({ type: fc.constant('profileSet'), data: fc.record({ field: fc.constantFrom('plan', 'name'), value: fc.constantFrom('x', 'y', 'z') }) }),
    fc.record({ type: fc.constant('dailyLogged'), data: fc.record({ date: fc.constantFrom('2026-12-23', '2026-12-24'), signal: fc.constantFrom('ate', 'stool'), value: fc.boolean() }) }),
    fc.record({ type: fc.constant('episodeStarted'), data: fc.record({ episodeId, facts: fc.record({ loud: fc.boolean() }), painSigns: fc.boolean() }) }),
    fc.record({ type: fc.constant('redFlagAnswered'), data: fc.record({ episodeId, flag: fc.constantFrom('none', 'breathing') }) }),
    fc.record({ type: fc.constant('checkClaimed'), data: fc.record({ episodeId, causeId, until: fc.integer({ min: 0, max: 9 }) }) }),
    fc.record({ type: fc.constant('checkResult'), data: fc.record({ episodeId, causeId, result: fc.constantFrom('helped', 'didntHelp', 'couldntTry') }) }),
    fc.record({ type: fc.constant('calmConfirmed'), data: fc.record({ episodeId, causeId, stillCalm: fc.boolean() }) }),
    fc.record({ type: fc.constant('episodeEnded'), data: fc.record({ episodeId, reason: fc.constantFrom('calm', 'gotHelp') }) }),
    fc.record({ type: fc.constant('questionRaised'), data: fc.record({ questionId: fc.constant('q1'), rule: fc.constantFrom(1, 2), text: fc.constant('?') }) }),
    fc.record({ type: fc.constant('questionAnswered'), data: fc.record({ questionId: fc.constant('q1'), answer: fc.constantFrom('yes', 'no', 'waiting') }) }),
    fc.record({ type: fc.constant('fromTheFuture'), data: fc.anything() }),
  )
  const events: fc.Arbitrary<Event[]> = fc.array(
    fc.record({ body: typeAndData, ms: fc.integer({ min: 0, max: 8 }), deviceId: fc.constantFrom(PHONE_A, PHONE_B) }),
    { minLength: 2, maxLength: 30 },
  ).map((list) => list.map(({ body, ms, deviceId }, i) =>
    ({ id: uuid(i), circleId: CIRCLE, deviceId, clock: clockAt(ms, deviceId), ...body })))
  const shuffled = events.chain((list) => fc.tuple(
    fc.constant(list),
    fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }),
  ))

  it('gives the same state for any order of the same events', async () => {
    await fc.assert(fc.property(shuffled, ([list, mixed]) => {
      expect(replay(mixed)).toEqual(replay(list))
    }), { numRuns: 500 })
  })

  it('is not changed by repeats', async () => {
    await fc.assert(fc.property(shuffled, ([list, mixed]) => {
      expect(replay([...list, ...mixed])).toEqual(replay(list))
    }))
    // A fixed case, so an empty replay can't pass.
    const list = [start(1, 0), result(2, 1, 'ear', 'didntHelp')]
    expect(replay([...list, ...list]).openEpisode?.tried).toHaveLength(1)
  })

  it('does not change the list it was given', () => {
    const list = Object.freeze([result(2, 1, 'ear', 'helped'), start(1, 0)])
    expect(replay(list).openEpisode?.tried).toHaveLength(1)
  })

  it('keeps both results when two offline phones did the same check', () => {
    const state = replay([
      start(1, 0),
      result(3, 6, 'ear', 'didntHelp', PHONE_B),
      result(2, 5, 'ear', 'couldntTry', PHONE_A),
    ])
    expect(state.openEpisode?.tried).toEqual([
      { cause: 'ear', result: 'couldntTry', at: at(5) },
      { cause: 'ear', result: 'didntHelp', at: at(6) },
    ])
  })
})

describe('events it cannot use', () => {
  it('does not crash on an unknown type, and says it was ignored', () => {
    const state = replay([start(1, 0), event(2, 1, 'fromTheFuture', { a: 1 }), result(3, 2, 'ear', 'didntHelp')])
    expect(state.openEpisode?.tried).toHaveLength(1)
    expect(state.ignored).toEqual([uuid(2)])
    expect(state.lastClock).toBe(clockAt(at(2)))
  })

  it.each<[string, Event]>([
    ['a known type with details that do not fit', event(2, 1, 'checkResult', { episodeId: 'ep1', causeId: 'curse', result: 'helped' })],
    ['a result for an episode this phone has not received yet', event(2, 1, 'checkResult', { episodeId: 'ep9', causeId: 'ear', result: 'helped' })],
    ['a type named like a built-in', event(2, 1, 'constructor', {})],
  ])('skips %s', (_name, odd) => {
    const state = replay([start(1, 0), odd])
    expect(state.openEpisode?.tried).toEqual([])
    expect(state.ignored).toEqual([uuid(2)])
  })
})

it('starts empty, with nothing assumed', () => {
  expect(replay([])).toEqual({
    profile: {}, daily: [], episodes: [], openEpisode: null, questions: [], lastClock: '', ignored: [],
  })
})

describe('profile and daily log', () => {
  it('keeps the newest value of each profile field', () => {
    const state = replay([
      event(2, 5, 'profileSet', { field: 'plan', value: 'Call Dr. Test' }, PHONE_B),
      event(1, 0, 'profileSet', { field: 'plan', value: 'Call the aide' }),
      event(3, 1, 'profileSet', { field: 'name', value: 'Maya (made up)' }),
    ])
    expect(state.profile).toEqual({ plan: 'Call Dr. Test', name: 'Maya (made up)' })
  })

  it('groups taps by day, oldest first, and leaves missing ones out instead of saying no', () => {
    const state = replay([
      event(1, 0, 'dailyLogged', { date: '2026-12-24', signal: 'ate', value: true }),
      event(2, 1, 'dailyLogged', { date: '2026-12-23', signal: 'sleepHours', value: 6.5 }),
      event(3, 2, 'dailyLogged', { date: '2026-12-24', signal: 'ate', value: false }),
      event(4, 3, 'dailyLogged', { date: '2026-12-24', signal: 'stool', value: true }),
    ])
    expect(state.daily).toStrictEqual([
      { date: '2026-12-23', sleepHours: 6.5 },
      { date: '2026-12-24', ate: false, stool: true },
    ])
  })

  it.each([
    { date: '2026-12-24', signal: 'sleepHours', value: true },
    { date: '2026-12-24', signal: 'ate', value: 3 },
    { date: 'yesterday', signal: 'ate', value: true },
  ])('ignores a daily log that makes no sense: %o', (data) => {
    const state = replay([event(1, 0, 'dailyLogged', data)])
    expect(state.daily).toEqual([])
    expect(state.ignored).toEqual([uuid(1)])
  })
})

describe('episodes', () => {
  it('builds the episode the engine needs', () => {
    expect(replay([start(1, 0)]).openEpisode).toStrictEqual({
      id: 'ep1', startedAt: at(0), facts: { daysSinceStool: 3 }, painSigns: true, tried: [], claims: [], redFlags: null,
    })
  })

  it('closes when ended, keeping its history and any late result', () => {
    const state = replay([start(1, 0), end(2, 10), result(3, 12, 'ear', 'didntHelp', PHONE_B), end(4, 15)])
    expect(state.openEpisode).toBeNull()
    expect(state.episodes).toHaveLength(1)
    expect(state.episodes[0]).toMatchObject({ ended: { at: at(10), reason: 'calm' }, tried: [{ cause: 'ear' }] })
  })

  it('keeps both episodes when two offline phones each started one', () => {
    const both = [start(1, 0, 'ep1', PHONE_A), start(2, 1, 'ep2', PHONE_B)]
    expect(replay(both).episodes.map((e) => e.id)).toEqual(['ep1', 'ep2'])
    expect(replay(both).openEpisode?.id).toBe('ep2')
    expect(replay([...both, end(3, 5, 'ep2')]).openEpisode?.id).toBe('ep1')
  })

  it('lets an ending from Get help replace one from a phone that had not seen the emergency sign', () => {
    const over = (n: number, minute: number, reason: string) => event(n, minute, 'episodeEnded', { episodeId: 'ep1', reason })
    const endedAs = (...events: Event[]) => replay([start(1, 0), ...events]).episodes[0]?.ended
    expect(endedAs(over(2, 5, 'calm'), over(3, 9, 'gotHelp'))).toEqual({ at: at(9), reason: 'gotHelp' })
    expect(endedAs(over(2, 5, 'stopped'), over(3, 9, 'mistake'))).toEqual({ at: at(9), reason: 'mistake' })
    expect(endedAs(over(2, 5, 'gotHelp'), over(3, 9, 'calm'))).toEqual({ at: at(5), reason: 'gotHelp' })
    expect(endedAs(over(2, 5, 'gotHelp'), over(3, 9, 'mistake'))).toEqual({ at: at(5), reason: 'gotHelp' })
  })

  it('does not restart an episode that was already started', () => {
    const state = replay([start(1, 0), result(2, 1, 'ear', 'didntHelp'), start(3, 2)])
    expect(state.episodes).toHaveLength(1)
    expect(state.openEpisode).toMatchObject({ startedAt: at(0), tried: [{ cause: 'ear' }] })
  })
})

describe('answering a red flag on Get help', () => {
  const over = (n: number, minute: number, reason: string, seen?: number[]) =>
    event(n, minute, 'episodeEnded', { episodeId: 'ep1', reason, ...(seen && { seen: seen.map(uuid) }) })
  const left = (...events: Event[]) => openSigns(replay([start(1, 0), ...events]).episodes[0]!).map((sign) => sign.flag)

  it('covers the signs that phone had seen, and no others', () => {
    const accident = flag(2, 1, 'choking')
    for (const minute of [2, 6]) { // the other phone's sign can be older or newer than the answer
      expect(left(accident, flag(3, minute, 'breathing', PHONE_B), over(4, 4, 'mistake', [2]))).toEqual(['breathing'])
      expect(left(accident, flag(3, minute, 'choking', PHONE_B), over(4, 4, 'gotHelp', [2]))).toEqual(['choking'])
    }
    expect(left(accident, flag(3, 2, 'breathing', PHONE_B), over(4, 4, 'mistake', [2]), over(5, 8, 'gotHelp', [3]))).toEqual([])
  })

  it('is the only thing that covers a sign', () => {
    expect(left(flag(2, 1, 'choking'), over(3, 4, 'calm'))).toEqual(['choking'])
    expect(left(flag(2, 1, 'none'))).toEqual([])
  })

  it('covers everything before it when it comes from the first version, which did not list signs', () => {
    expect(left(flag(2, 1, 'choking'), over(3, 4, 'gotHelp'))).toEqual([])
  })
})

describe('red flags', () => {
  it('tells "not asked yet" apart from "none"', () => {
    expect(replay([start(1, 0)]).openEpisode?.redFlags).toBeNull()
    expect(replay([start(1, 0), flag(2, 1, 'none')]).openEpisode?.redFlags).toEqual([])
  })

  it('does not let a later "none" from another phone hide a red flag', () => {
    const state = replay([start(1, 0), flag(2, 1, 'breathing'), flag(3, 2, 'none', PHONE_B)])
    expect(state.openEpisode?.redFlags).toEqual(['breathing'])
  })

  it('lists a flag once when both phones raise it', () => {
    const state = replay([start(1, 0), flag(2, 1, 'breathing'), flag(3, 2, 'breathing', PHONE_B)])
    expect(state.openEpisode?.redFlags).toEqual(['breathing'])
  })
})

describe('claims', () => {
  it('remembers which phone started each check', () => {
    const state = replay([start(1, 0), claim(2, 1, 'ear'), claim(3, 2, 'hunger', PHONE_B)])
    expect(state.openEpisode?.claims).toEqual([
      { cause: 'ear', until: at(6), deviceId: PHONE_A },
      { cause: 'hunger', until: at(7), deviceId: PHONE_B },
    ])
  })

  it('drops only that phone\'s claim once it gives a result', () => {
    const state = replay([
      start(1, 0), claim(2, 1, 'ear', PHONE_A), claim(3, 2, 'ear', PHONE_B), result(4, 3, 'ear', 'didntHelp', PHONE_A),
    ])
    expect(state.openEpisode?.claims).toEqual([{ cause: 'ear', until: at(7), deviceId: PHONE_B }])
  })

  it('replaces the claim when a phone starts the same check again', () => {
    const state = replay([start(1, 0), claim(2, 1, 'ear'), claim(3, 6, 'ear')])
    expect(state.openEpisode?.claims).toEqual([{ cause: 'ear', until: at(11), deviceId: PHONE_A }])
  })
})

describe('"Still calm?"', () => {
  const answers = (events: Event[]) => replay([start(1, 0), ...events]).openEpisode?.tried.map((t) => t.stillCalm)

  it('stays unanswered until someone answers', () => {
    expect(answers([result(2, 1, 'ear', 'helped')])).toEqual([undefined])
  })

  it('answers every phone waiting on that check', () => {
    expect(answers([result(2, 1, 'ear', 'helped'), result(3, 2, 'ear', 'helped', PHONE_B), calm(4, 12, false)]))
      .toEqual([false, false])
  })

  it('leaves an earlier answered try alone', () => {
    expect(answers([
      result(2, 1, 'ear', 'helped'), calm(3, 11, false), result(4, 15, 'ear', 'helped'), calm(5, 25, true),
    ])).toEqual([false, true])
  })

  it('lets a later answer change the newest try', () => {
    expect(answers([result(2, 1, 'ear', 'helped'), calm(3, 11, true), calm(4, 12, false, PHONE_B)])).toEqual([false])
  })

  it('does not touch a check that did not help', () => {
    expect(answers([result(2, 1, 'ear', 'didntHelp'), calm(3, 11, true)])).toEqual([undefined])
  })
})

it('keeps doctor questions with their newest answer', () => {
  const state = replay([
    event(1, 0, 'questionRaised', { questionId: 'q1', rule: 2, text: 'Could we look at this?' }),
    event(2, 1, 'questionAnswered', { questionId: 'q1', answer: 'waiting' }),
    event(3, 2, 'questionAnswered', { questionId: 'q1', answer: 'yes' }, PHONE_B),
  ])
  expect(state.questions).toEqual([{ id: 'q1', rule: 2, text: 'Could we look at this?', raisedAt: at(0), answer: 'yes', actedAt: at(2) }])
})

it('keeps "yes, somebody acted" when a phone that hadn\'t seen it answers later', () => {
  const raised = event(1, 0, 'questionRaised', { questionId: 'q1', rule: 2, text: '?' })
  const yes = event(2, 1, 'questionAnswered', { questionId: 'q1', answer: 'yes' })
  for (const answer of ['no', 'waiting', 'yes'] as const) {
    const later = event(3, 2, 'questionAnswered', { questionId: 'q1', answer }, PHONE_B)
    expect(replay([raised, yes, later]).questions).toEqual(replay([raised, yes]).questions)
  }
})

it('puts a slow phone\'s result after the start it saw, not 3 hours before it', () => {
  const slowPhoneNow = NINE_AM - 3 * HOUR
  const started = start(1, 0)
  const seen = receive('', started.clock, PHONE_B, slowPhoneNow)
  const fromB = { ...result(2, 0, 'ear', 'didntHelp', PHONE_B), clock: tick(seen, PHONE_B, slowPhoneNow + 1000) }
  expect(replay([fromB, started]).openEpisode?.tried).toEqual([{ cause: 'ear', result: 'didntHelp', at: NINE_AM }])
})

describe('two answers on Get help in the same episode', () => {
  const over = (n: number, minute: number, reason: string, seen: number[]) =>
    event(n, minute, 'episodeEnded', { episodeId: 'ep1', reason, seen: seen.map(uuid) })
  const signs = [start(1, 0), flag(2, 1, 'choking'), flag(3, 2, 'seizure', PHONE_B)]

  it('a real emergency counts more than a mistake, in either order, and the mistake is remembered', () => {
    for (const [mistake, real] of [[5, 9], [9, 5]] as const) {
      const ep = replay([...signs, over(4, mistake, 'mistake', [2]), over(5, real, 'gotHelp', [3])]).episodes[0]!
      expect(ep.ended).toEqual({ at: at(real), reason: 'gotHelp' })
      expect(ep.mistakenSigns).toEqual([uuid(2)])
      expect(openSigns(ep)).toEqual([])
    }
  })

  it('a sign that got help is real, even if another phone called that same sign a mistake', () => {
    for (const [mistake, real] of [[5, 9], [9, 5]] as const) {
      const ep = replay([...signs, over(4, mistake, 'mistake', [3]), over(5, real, 'gotHelp', [3])]).episodes[0]!
      expect(ep.ended?.reason).toBe('gotHelp')
      expect(ep.mistakenSigns ?? []).toEqual([])
    }
  })

  it('a mistake keeps how the search really ended, in either order', () => {
    for (const [mistake, stopped] of [[5, 9], [9, 5]] as const) {
      const ended = event(5, stopped, 'episodeEnded', { episodeId: 'ep1', reason: 'stopped' })
      const ep = replay([...signs, over(4, mistake, 'mistake', [2, 3]), ended]).episodes[0]!
      expect(ep.finished).toEqual({ at: at(stopped), reason: 'stopped' })
    }
    // Being closed because it was forgotten says nothing about how it went.
    const forgotten = event(5, 9, 'episodeEnded', { episodeId: 'ep1', reason: 'leftOpen' })
    expect(replay([...signs, over(4, 5, 'mistake', [2, 3]), forgotten]).episodes[0]).not.toHaveProperty('finished')
  })

  it('remembers which phone picked each sign', () => {
    expect(replay(signs).episodes[0]!.signs!.map((sign) => sign.deviceId)).toEqual([PHONE_A, PHONE_B])
  })
})

it('can take back a daily tap, which makes it unknown again and not "no"', () => {
  const log = (n: number, signal: string, value: unknown) => event(n, n, 'dailyLogged', { date: '2026-12-24', signal, value })
  expect(replay([log(1, 'ate', false), log(2, 'stool', true), log(3, 'ate', null)]).daily).toStrictEqual([{ date: '2026-12-24', stool: true }])
  expect(replay([log(1, 'sleepHours', 6), log(2, 'sleepHours', null)]).daily).toEqual([])
})

it('keeps what a question is about, and since when its answer is being waited for', () => {
  const raised = event(1, 0, 'questionRaised', { questionId: 'q1', rule: 2, about: 'ear', text: 'Ears?' })
  const waiting = event(2, 5, 'questionAnswered', { questionId: 'q1', answer: 'waiting' })
  expect(replay([raised, waiting]).questions).toEqual([
    { id: 'q1', rule: 2, about: 'ear', text: 'Ears?', raisedAt: at(0), answer: 'waiting', waitingSince: at(5) },
  ])
})
