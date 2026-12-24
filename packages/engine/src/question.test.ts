import { describe, expect, it } from 'vitest'
import { changes } from './baseline'
import { pickQuestion, type Findings } from './question'
import { NOT_PAIN, PAIN, T0 } from './testing'
import type { CauseId, Change, Pattern } from './types'

const DAY = 86_400_000
const ago = (days: number) => T0 - days * DAY
const NOTHING: Findings = { confirmed: [], changes: [], noCauseFoundAt: [] }
const ask = (findings: Partial<Findings>, patterns: Pattern[] = []) => pickQuestion({ ...NOTHING, ...findings }, patterns, T0)
const twice = (cause: CauseId, first = 20, second = 2) => [first, second].map((days) => ({ cause, at: ago(days) }))

const pattern: Pattern = { suspect: 'milk', episodes: 14, chance: 0.02, text: 'Upsets came more often after milk.' }
const change = (days: number, signal: Change['signal'] = 'ate'): Change => ({ signal, days, about: signal, from: '2026-12-01', text: `This is different for them: ${signal}, ${days}.` })
const noCause = [ago(1), ago(5), ago(9)]

describe('each rule on its own', () => {
  it('1: a flagged pattern', () => {
    const question = ask({}, [pattern])
    expect(question?.rule).toBe(1)
    expect(question?.text).toContain(pattern.text)
  })

  it('2: the same pain cause confirmed twice in 30 days', () => {
    for (const cause of PAIN) expect(ask({ confirmed: twice(cause) })?.rule, cause).toBe(2)
    expect(ask({ confirmed: twice('ear', 30, 0) })?.rule).toBe(2)
    expect(ask({ confirmed: twice('ear', 31, 0) })).toBeNull()
    expect(ask({ confirmed: [...twice('ear').slice(1), ...twice('teeth').slice(1)] })).toBeNull()
    for (const cause of NOT_PAIN) expect(ask({ confirmed: twice(cause) }), cause).toBeNull()
  })

  it('3: a change lasting 3 days or more', () => {
    expect(ask({ changes: [change(3)] })?.rule).toBe(3)
    expect(ask({ changes: [change(3)] })?.text).toContain(change(3).text)
    expect(ask({ changes: [change(2)] })).toBeNull()
  })

  it('4: three or more episodes with no cause found in 30 days', () => {
    expect(ask({ noCauseFoundAt: noCause })?.rule).toBe(4)
    expect(ask({ noCauseFoundAt: noCause.slice(1) })).toBeNull()
    expect(ask({ noCauseFoundAt: [ago(1), ago(5), ago(31)] })).toBeNull()
  })

  it('5: otherwise nothing', () => expect(ask({})).toBeNull())
})

it('asks the first rule that matches', () => {
  const all = { confirmed: twice('ear'), changes: [change(3)], noCauseFoundAt: noCause }
  expect(ask(all, [pattern])?.rule).toBe(1)
  expect(ask(all)?.rule).toBe(2)
  expect(ask({ ...all, confirmed: [] })?.rule).toBe(3)
  expect(ask({ ...all, confirmed: [], changes: [] })?.rule).toBe(4)
})

describe('with more than one to choose from', () => {
  it('asks about the pain cause confirmed most, then the most recent, whatever order they come in', () => {
    const [ears, teeth] = [twice('ear', 20, 5), twice('teeth', 25, 2)]
    const aboutTeeth = ask({ confirmed: teeth })
    expect(ask({ confirmed: [...ears, ...teeth] })).toEqual(aboutTeeth)
    expect(ask({ confirmed: [...teeth, ...ears] })).toEqual(aboutTeeth)
    const thirdEar = { cause: 'ear' as const, at: ago(28) }
    expect(ask({ confirmed: [...teeth, ...ears, thirdEar] })).toEqual(ask({ confirmed: [...ears, thirdEar] }))
  })

  it('asks about the longest change', () => {
    expect(ask({ changes: [change(3, 'ate'), change(6, 'stool')] })?.text).toContain('stool, 6')
  })
})

it('says how many times, not just "twice"', () => {
  expect(ask({ confirmed: [...twice('ear'), { cause: 'ear', at: ago(9) }] })?.text).toContain('3 times')
  expect(ask({ noCauseFoundAt: [...noCause, ago(12)] })?.text).toContain('4 ')
})

it('never diagnoses, names a medicine or a dose, or says nothing is wrong', () => {
  const banned = new RegExp([
    'diagnos', 'nothing is wrong', 'nothing wrong', 'all clear', 'medicine', 'medication', 'dose', '\\d\\s?m[gl]\\b', 'tablet',
    'paracetamol', 'acetaminophen', 'tylenol', 'ibuprofen', 'advil', 'motrin', 'aspirin', 'laxative', 'miralax',
    'senna', 'antibiotic', 'amoxicillin', 'antacid', 'omeprazole', 'melatonin',
    // Names of illnesses and conditions: say what was seen, not what it might be.
    'reflux', 'gerd', 'constipat', 'infection', 'urinary', '\\buti\\b', 'otitis', 'impaction', 'dehydrat', 'insomnia',
  ].join('|'), 'i')
  const day = (n: number) => ({ date: new Date(Date.UTC(2026, 10, 1 + n)).toISOString().slice(0, 10) })
  const good = { ate: true, drank: true, sleepHours: 8, stool: true, same: true }
  const bad = { ate: false, drank: false, sleepHours: 3, stool: false, same: false }
  const logs = (normal: number) => Array.from({ length: normal + 3 }, (_, n) => ({ ...day(n), ...(n < normal ? good : bad) }))
  const found = [0, 8].flatMap((normal) => changes(logs(normal), logs(normal).at(-1)!, { usual: { ...day(0), ...good } }))
  expect(new Set(found.map((one) => one.signal)).size).toBe(5)
  const texts = [
    ...found.map((one) => one.text),
    ...found.map((one) => ask({ changes: [one] })?.text),
    ...PAIN.map((cause) => ask({ confirmed: twice(cause) })?.text),
    ask({ noCauseFoundAt: noCause })?.text,
    ask({}, [pattern])?.text,
  ]
  for (const text of texts) {
    expect(text).toBeTruthy()
    expect(text).not.toMatch(banned)
  }
})

it('says what it is about, so the same question can be recognised later', () => {
  expect(ask({ confirmed: twice('ear') })?.about).toBe('ear')
  expect(ask({ changes: [change(3, 'stool')] })?.about).toBe('stool')
})

it('does not claim that calming down proves a cause', () => {
  expect(ask({ confirmed: twice('ear') })?.text).not.toMatch(/keep coming back|because/)
})
