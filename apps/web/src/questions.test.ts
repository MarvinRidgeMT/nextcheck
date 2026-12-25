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
  ({ id: `q-${daysAgo}`, rule: 2, about: 'ear', text: 'Why their ears?', raisedAt: NOW - daysAgo * DAY, ...rest })
const twice = [ear(12), ear(10)]
const teeth = (daysAgo: number) => {
  const { id, tried, ...rest } = ear(daysAgo)
  return { ...rest, id: `teeth-${id}`, tried: tried.map((t) => ({ ...t, cause: 'teeth' as const })) }
}
const day = (daysAgo: number) => dayOf(NOW - daysAgo * DAY)
const usual = { date: day(30), ate: true, stool: true }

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
    const questions = [asked(8, { answer: 'yes', actedAt: NOW - 8 * DAY })]
    expect(questionFor(stateWith({ episodes: twice, questions }), NOW)).toBeNull()
    expect(questionFor(stateWith({ episodes: [...twice, ear(3), ear(2)], questions }), NOW)?.rule).toBe(2)
  })
})

describe('a repeating link', () => {
  const link = { suspect: 'noStool', episodes: 20, chance: 0.01, text: 'Upsets may be linked to no stool.' }
  const linkAsked = (rest: Partial<QuestionRecord>) => stateWith({ questions: [asked(3, { rule: 1, about: 'noStool', ...rest })] })

  it('comes before everything else', () => {
    expect(questionFor(stateWith({ episodes: twice }), NOW, [link])).toMatchObject({ rule: 1, about: 'noStool' })
  })

  it('is not asked again while it is waiting for an answer, but the next link is', () => {
    expect(questionFor(linkAsked({}), NOW, [link])).toBeNull()
    expect(questionFor(linkAsked({}), NOW, [link, { ...link, suspect: 'noFood' }])).toMatchObject({ about: 'noFood' })
  })

  it('comes back if nobody acted, and says when it was asked', () => {
    expect(questionFor(linkAsked({ answer: 'no' }), NOW, [link])).toMatchObject({ rule: 1, askedBefore: NOW - 3 * DAY })
  })
})

it('asks again about a change that is still going on two weeks after somebody acted', () => {
  const daily = Array.from({ length: 25 }, (_, i) => ({ date: day(24 - i), stool: false }))
  const state = (askedDaysAgo: number) => stateWith({
    profile: { usual }, daily, questions: [asked(askedDaysAgo, { rule: 3, about: 'stool', answer: 'yes', actedAt: NOW - askedDaysAgo * DAY })],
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

describe('questions about different things', () => {
  it('do not block each other, or count as asked before', () => {
    const state = (answer?: 'no') => stateWith({ episodes: [teeth(6), teeth(4), ...twice], questions: [asked(8, answer && { answer })] })
    expect(questionFor(state(), NOW)?.about).toBe('teeth')
    // Teeth and ears tie, and the newest wins. Nobody ever asked about teeth.
    expect(questionFor(state('no'), NOW)).toMatchObject({ about: 'teeth' })
    expect(questionFor(state('no'), NOW)).not.toHaveProperty('askedBefore')
  })

  it('are not silenced by a yes to another one', () => {
    const daily = Array.from({ length: 9 }, (_, i) => ({ date: day(8 - i), ate: false }))
    const questions = [asked(1, { answer: 'yes' })]
    expect(questionFor(stateWith({ profile: { usual }, episodes: twice, daily, questions }), NOW)?.about).toBe('ate')
  })

  it('get their own follow-up', () => {
    expect(followUps([asked(8), asked(8, { id: 'other', about: 'teeth' })], NOW).map((item) => item.ids)).toEqual([['q-8'], ['other']])
  })
})

it('does not say nobody acted once somebody has', () => {
  const questions = [asked(9, { answer: 'no' }), asked(5, { answer: 'yes' })]
  const question = questionFor(stateWith({ episodes: [ear(3), ear(2)], questions }), NOW)
  expect(question?.about).toBe('ear')
  expect(question).not.toHaveProperty('askedBefore')
})

it('counts every upset in its text, not only the new ones that brought it back', () => {
  const state = stateWith({ episodes: [...twice, ear(3), ear(2)], questions: [asked(8, { answer: 'yes' })] })
  expect(questionFor(state, NOW)?.text).toContain('4 times')
})

it('does not ask again about a change somebody acted on just because days pass', () => {
  const daily = [5, 4, 3].map((daysAgo) => ({ date: day(daysAgo), stool: false }))
  const questions = [asked(3, { rule: 3, about: 'stool', answer: 'yes' })]
  expect(questionFor(stateWith({ profile: { usual }, daily, questions }), NOW)).toBeNull()
})

it('waits 7 more days from when "still waiting" was picked', () => {
  const waiting = (daysAgo: number) => asked(20, { answer: 'waiting', waitingSince: NOW - daysAgo * DAY })
  expect(followUps([waiting(1)], NOW)[0]!.isDue).toBe(false)
  expect(followUps([waiting(7)], NOW)[0]!.isDue).toBe(true)
})

describe('once somebody has acted', () => {
  it('does not come straight back for what happened before they said so', () => {
    const justNow = { answer: 'yes' as const, actedAt: NOW - 1 }
    expect(questionFor(stateWith({ episodes: [...twice, ear(5), ear(4)], questions: [asked(8, justNow)] }), NOW)).toBeNull()
    const daily = Array.from({ length: 17 }, (_, i) => ({ date: day(16 - i), stool: false }))
    const questions = [asked(15, { rule: 3, about: 'stool', ...justNow })]
    expect(questionFor(stateWith({ profile: { usual }, daily, questions }), NOW)).toBeNull()
  })

  it('does not come back because one day was not logged', () => {
    const daily = [7, 6, 5, 4, 2, 1, 0].map((daysAgo) => ({ date: day(daysAgo), ate: false }))
    const questions = [asked(5, { rule: 3, about: 'ate', answer: 'yes', actedAt: NOW - 5 * DAY })]
    expect(questionFor(stateWith({ profile: { usual }, daily, questions }), NOW)).toBeNull()
  })
})

it('does not mix up sleeping less and sleeping more', () => {
  const sleeping = (hours: number) => Array.from({ length: 4 }, (_, i) => ({ date: day(3 - i), sleepHours: hours }))
  const profile = { usual: { date: day(30), sleepHours: 8 } }
  const less = questionFor(stateWith({ profile, daily: sleeping(2) }), NOW)!
  const questions = (answer?: 'no') => [asked(9, { rule: 3, about: less.about!, ...(answer && { answer }) })]
  const more = (answer?: 'no') => questionFor(stateWith({ profile, daily: sleeping(16), questions: questions(answer) }), NOW)
  expect(more()?.text).toContain('more sleep')
  expect(more('no')).not.toHaveProperty('askedBefore')
})
