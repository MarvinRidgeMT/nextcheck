import { DEFAULT_PRIOR, type Result, type Tried } from 'engine'
import type { EpisodeRecord } from 'log'
import { describe, expect, it } from 'vitest'
import { confirmedIn, knownBefore, noCauseFoundAt, upsetsIn } from './history'
import { DAY, episode, later, OTHER_PHONE, START, stateWith, THIS_PHONE } from './testing'

const tried = (cause: Tried['cause'], minute: number, result: Result = 'didntHelp', stillCalm?: boolean): Tried =>
  ({ cause, result, at: later(minute), ...(stillCalm !== undefined && { stillCalm }) })
const over = (id: string, from: number, to: number, reason: string, rest: Partial<EpisodeRecord> = {}) =>
  episode({ id, startedAt: later(from), ended: { at: later(to), reason }, ...rest })

describe('upsets', () => {
  it('count two searches that ran at the same time on two phones as one', () => {
    const mine = over('a', 0, 30, 'calm', { tried: [tried('ear', 5, 'helped', true)] })
    const theirs = over('b', 2, 30, 'calm', { tried: [tried('ear', 6, 'helped', true), tried('teeth', 3)] })
    const [upset, ...others] = upsetsIn([mine, theirs])
    expect(others).toEqual([])
    expect(upset!.tried.map((t) => t.cause)).toEqual(['teeth', 'ear', 'ear'])
    expect(confirmedIn([upset!])).toEqual([{ cause: 'ear', at: later(6) }])
  })

  it('count a search that starts after the last one ended as a new one', () => {
    expect(upsetsIn([over('a', 0, 30, 'calm'), over('b', 31, 60, 'calm')])).toHaveLength(2)
  })

  it('count one that was left open for hours, and then a new one, as two', () => {
    expect(upsetsIn([over('a', 0, 400, 'leftOpen'), over('b', 300, 400, 'calm')])).toHaveLength(2)
  })

  it('carry on after a sign picked by mistake, and leave out a mistake with nothing around it', () => {
    const before = over('a', 0, 10, 'mistake', { tried: [tried('ear', 5)] })
    const after = over('b', 11, 40, 'stopped', { tried: [tried('teeth', 20)] })
    expect(upsetsIn([before, after])).toHaveLength(1)
    expect(upsetsIn([over('c', 0, 1, 'mistake')])).toEqual([])
  })

  it('do not stay joined for good after one mistake', () => {
    const ears = (id: string, from: number) => over(id, from, from + 20, 'calm', { tried: [tried('ear', from + 5, 'helped', true)] })
    const mistake = over('m', 0, 1, 'mistake', { tried: [tried('teeth', 0)] })
    const [first, second, ...others] = upsetsIn([mistake, ears('a', 2), ears('b', 60)])
    expect(others).toEqual([])
    expect(first!.tried).toHaveLength(2)
    expect(second!.startedAt).toBe(later(60))
    // Nothing was tried in this one, so it can't move the start of a later upset.
    expect(upsetsIn([over('m', 0, 1, 'mistake'), ears('a', 110)])[0]!.startedAt).toBe(later(110))
  })

  it('leave out signs picked by mistake, even when another sign was real', () => {
    const [upset] = upsetsIn([over('a', 0, 9, 'gotHelp', {
      redFlags: ['choking', 'seizure'], signs: [{ id: '1', flag: 'choking', deviceId: THIS_PHONE }, { id: '2', flag: 'seizure', deviceId: OTHER_PHONE }],
      answeredSigns: ['1', '2'], mistakenSigns: ['1'],
    })])
    expect(upset!.signs).toEqual(['seizure'])
  })

  it('end when somebody ended them, not when a forgotten copy was closed days later', () => {
    const stopped = over('a', 0, 10, 'stopped', { tried: [tried('ear', 5)] })
    expect(noCauseFoundAt(upsetsIn([stopped, over('b', 1, 17_000, 'leftOpen')]))).toEqual([later(10)])
  })

  it('end the way the search ended, not with a sign picked by mistake', () => {
    const wrong = (id: string, from: number, reason: string, helped: boolean) => over(id, from, from + 50, 'mistake', {
      finished: { at: later(from + 16), reason }, tried: [helped ? tried('ear', from + 5, 'helped', true) : tried('ear', from + 5)],
    })
    const stopped = upsetsIn([wrong('a', 0, 'stopped', false)])
    expect(stopped[0]).toMatchObject({ outcome: 'noCause', wasStopped: true, endedAt: later(16) })
    const calm = over('b', 60, 76, 'calm', { tried: [tried('ear', 65, 'helped', true)] })
    expect(confirmedIn(upsetsIn([wrong('a', 0, 'calm', true), calm]))).toHaveLength(2)
  })

  it('are not joined to a later one by a copy that was closed days later', () => {
    const ears = (id: string, from: number) => over(id, from, from + 16, 'calm', { tried: [tried('ear', from + 5, 'helped', true)] })
    expect(upsetsIn([ears('a', 0), over('copy', 1, 5000, 'leftOpen'), ears('b', 60)])).toHaveLength(2)
    // With nothing else to say when it ended, a search that began meanwhile is the same upset.
    expect(upsetsIn([over('a', 0, 5000, 'leftOpen', { tried: [tried('teeth', 5)] }), ears('b', 30)])).toHaveLength(1)
  })

  it('keep the newest temperature, and if their signs of pain were showing', () => {
    const [upset] = upsetsIn([
      over('a', 0, 30, 'calm', { facts: { feverC: 38 }, painSigns: true }), over('b', 1, 30, 'calm', { facts: { feverC: 39.6 } }),
    ])
    expect(upset).toMatchObject({ feverC: 39.6, painSigns: true })
  })

  it('say how each one went, and never guess', () => {
    const outcome = (ep: EpisodeRecord) => upsetsIn([ep])[0]!.outcome
    expect(outcome(over('a', 0, 30, 'calm', { tried: [tried('ear', 5, 'helped', true)] }))).toBe('calm')
    expect(outcome(over('a', 0, 30, 'stopped', { tried: [tried('ear', 5)] }))).toBe('noCause')
    expect(outcome(over('a', 0, 30, 'gotHelp', { tried: [tried('ear', 5)] }))).toBe('gotHelp')
    expect(outcome(episode())).toBe('open')
    // Nobody said how these went, which is not the same as "no cause found".
    expect(outcome(over('a', 0, 30, 'leftOpen', { tried: [tried('ear', 5)] }))).toBe('unknown')
    expect(outcome(over('a', 0, 30, 'stopped', { tried: [tried('ear', 5, 'couldntTry')] }))).toBe('unknown')
    expect(outcome(over('a', 0, 30, 'stopped', { tried: [tried('ear', 5, 'helped')] }))).toBe('unknown')
  })

  it('give the times no cause was found', () => {
    const stopped = over('a', 0, 30, 'stopped', { tried: [tried('ear', 5)] })
    const helped = over('b', 60, 90, 'gotHelp', { tried: [tried('ear', 65)] })
    expect(noCauseFoundAt(upsetsIn([stopped, helped]))).toEqual([later(30)])
  })
})

describe('what is known before a search', () => {
  const past = over('a', 0, 30, 'calm', { tried: [tried('ear', 5, 'helped', true)] })
  const NEXT = START + DAY

  it('is the default odds for someone new', () => {
    expect(knownBefore(stateWith(), NEXT)).toEqual({ prior: expect.objectContaining({ ear: expect.closeTo(DEFAULT_PRIOR.ear) }), reasons: {} })
  })

  it('raises a cause that turned out right before, and says so', () => {
    const { prior, reasons } = knownBefore(stateWith({ episodes: [past] }), NEXT)
    expect(prior.ear).toBeGreaterThan(DEFAULT_PRIOR.ear)
    expect(reasons).toEqual({ ear: 'They calmed down after this once before.' })
    const twice = [past, { ...past, id: 'b', startedAt: later(100), tried: [tried('ear', 105, 'helped', true)], ended: { at: later(130), reason: 'calm' } }]
    expect(knownBefore(stateWith({ episodes: twice }), NEXT).reasons.ear).toBe('They calmed down after this 2 times before.')
  })

  it('uses what the family said', () => {
    const { prior, reasons } = knownBefore(stateWith({ profile: { pastCauses: ['teeth'] } }), NEXT)
    expect(prior.teeth).toBeGreaterThan(DEFAULT_PRIOR.teeth)
    expect(reasons).toEqual({ teeth: 'The family says this has caused trouble before.' })
  })

  it('leaves out the search itself and anything later, so the odds stay the same until it ends', () => {
    const now = episode({ id: 'now', startedAt: NEXT, tried: [{ cause: 'noise', result: 'helped', at: NEXT + 1, stillCalm: true }] })
    expect(knownBefore(stateWith({ episodes: [past, now] }), NEXT)).toEqual(knownBefore(stateWith({ episodes: [past] }), NEXT))
  })
})
