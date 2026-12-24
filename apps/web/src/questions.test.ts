import type { QuestionRecord } from 'log'
import { describe, expect, it } from 'vitest'
import { dayOf } from './days'
import { followUps, questionFor } from './questions'
import { DAY, episode, START, stateWith } from './testing'

const NOW = START
/** Calm after an ear check, this many days ago. */
const ear = (daysAgo: number) => {
  const at = NOW - daysAgo * DAY
  return episode({
    id: `ear-${daysAgo}`, startedAt: at, ended: { at: at + 1, reason: 'calm' },
    tried: [{ cause: 'ear', result: 'helped', at, stillCalm: true }],
  })
}
const asked = (daysAgo: number, rest: Partial<QuestionRecord> = {}): QuestionRecord =>
  ({ id: `q-${daysAgo}`, rule: 2, text: 'Why their ears?', raisedAt: NOW - daysAgo * DAY, ...rest })
const twice = [ear(12), ear(10)]

describe('the question', () => {
  it('comes from the record', () => {
    expect(questionFor(stateWith({ episodes: twice }), NOW)?.rule).toBe(2)
    expect(questionFor(stateWith({ episodes: [ear(10)] }), NOW)).toBeNull()
  })

  it('is not offered again while the same one is waiting for an answer', () => {
    expect(questionFor(stateWith({ episodes: twice, questions: [asked(1)] }), NOW)).toBeNull()
    expect(questionFor(stateWith({ episodes: twice, questions: [asked(1, { answer: 'waiting' })] }), NOW)).toBeNull()
  })

  it('comes back if nobody acted, and says when it was asked', () => {
    const question = questionFor(stateWith({ episodes: twice, questions: [asked(8, { answer: 'no' })] }), NOW)
    expect(question).toMatchObject({ rule: 2, askedBefore: NOW - 8 * DAY })
  })

  it('does not come back for the same upsets once somebody acted, only for new ones', () => {
    const questions = [asked(8, { answer: 'yes' })]
    expect(questionFor(stateWith({ episodes: twice, questions }), NOW)).toBeNull()
    expect(questionFor(stateWith({ episodes: [...twice, ear(3), ear(2)], questions }), NOW)?.rule).toBe(2)
  })
})

it('asks again about a change that is still going on two weeks after somebody acted', () => {
  const day = (daysAgo: number) => dayOf(NOW - daysAgo * DAY)
  const daily = Array.from({ length: 25 }, (_, i) => ({ date: day(24 - i), stool: false }))
  const state = (askedDaysAgo: number) => stateWith({
    profile: { usual: { date: day(30), stool: true } }, daily, questions: [asked(askedDaysAgo, { rule: 3, answer: 'yes' })],
  })
  expect(questionFor(state(8), NOW)).toBeNull()
  expect(questionFor(state(14), NOW)?.rule).toBe(3)
})

describe('"Did anyone act on this?"', () => {
  it('is due 7 days after asking', () => {
    expect(followUps([asked(6)], NOW)[0]!.isDue).toBe(false)
    expect(followUps([asked(7)], NOW)[0]!.isDue).toBe(true)
  })

  it('stops after yes or no, and gives "waiting" another 7 days', () => {
    expect(followUps([asked(9, { answer: 'yes' }), asked(8, { answer: 'no' })], NOW)).toEqual([])
    expect(followUps([asked(8, { answer: 'waiting' })], NOW)[0]!.isDue).toBe(false)
    expect(followUps([asked(14, { answer: 'waiting' })], NOW)[0]!.isDue).toBe(true)
  })

  it('is asked once when two phones raised the same question offline', () => {
    const [only, ...others] = followUps([asked(8), asked(7)], NOW)
    expect(others).toEqual([])
    expect(only!.ids).toEqual(['q-8', 'q-7'])
  })
})
