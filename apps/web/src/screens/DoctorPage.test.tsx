import { CAUSES } from 'engine'
import type { State } from 'log'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DAY, episode, later, START, stateWith } from '../testing'
import { DoctorPage } from './DoctorPage'
import { Normal } from './Normal'

const nothing = () => {}
const page = (state: Partial<State>, now = START) =>
  renderToStaticMarkup(<DoctorPage state={stateWith(state)} now={now} answered={0} onAsk={nothing} onAnswer={nothing} onBack={nothing} onGetHelp={nothing} busy={false} />)
const normal = (profile: State['profile'], episodes: State['episodes'] = []) =>
  renderToStaticMarkup(<Normal state={stateWith({ profile, episodes })} onEdit={nothing} onBack={nothing} onGetHelp={nothing} />)

const calmAfterEars = episode({
  startedAt: later(-60), ended: { at: later(-30), reason: 'calm' },
  tried: [
    { cause: 'teeth', result: 'didntHelp', at: later(-50) },
    { cause: 'ear', result: 'helped', at: later(-45), stillCalm: true },
  ],
})
const askedAgain: Partial<State> = {
  episodes: [2, 1].map((n) => ({ ...calmAfterEars, id: `ears-${n}`, startedAt: START - n * DAY, ended: { at: START - n * DAY + 1, reason: 'calm' }, tried: [{ cause: 'ear', result: 'helped', at: START - n * DAY, stillCalm: true }] })),
  questions: [{ id: 'q', rule: 2, about: 'ear', text: 'Ears?', raisedAt: new Date(2026, 11, 22, 12).getTime(), answer: 'no' }],
}
const everything: Partial<State> = {
  profile: { name: 'Maya', happy: ['Hums'], upset: ['Paces'], pain: ['Holds her ear'], helps: ['Music'], pastCauses: [...CAUSES] },
  episodes: [calmAfterEars],
  daily: [{ date: '2026-12-24', same: false }],
}

describe('the doctor page', () => {
  it('has their normal, what changed, what was tried, what helped and one question', () => {
    const html = page(everything, new Date(2026, 11, 24, 12).getTime())
    for (const text of ['Holds her ear', 'Paces', 'Hums', 'Music', 'This is different for Maya', 'Teeth and mouth', 'Calm after checking: Ears', 'Nothing to raise yet']) {
      expect(html).toContain(text)
    }
  })

  it('says when nothing was logged, instead of making it sound normal', () => {
    const html = page({})
    expect(html).toContain('No daily taps yet')
    expect(html).toContain('No upsets saved')
  })

  it('counts only the last 30 days, and says so', () => {
    const html = page({ episodes: [calmAfterEars] }, START + 31 * DAY)
    expect(html).toContain('last 30 days')
    expect(html).not.toContain('Calm after checking')
  })

  it('lists emergency signs that got help, but not ones picked by mistake', () => {
    const withSign = (reason: string) => page({ episodes: [episode({ redFlags: ['choking'], signs: [{ id: 's', flag: 'choking', deviceId: 'phone' }], answeredSigns: ['s'], tried: calmAfterEars.tried.slice(0, 1), ended: { at: later(3), reason } })] }, later(5))
    expect(withSign('gotHelp')).toContain('Choking')
    expect(withSign('mistake')).not.toContain('Choking')
  })

  it('says how much was left out when there is too much for one page', () => {
    const html = page({ profile: { pain: Array.from({ length: 40 }, (_, i) => `Pain sign number ${i} with a long description`) } })
    expect(html).toMatch(/and \d+ more/)
  })
})

describe('the doctor page is honest', () => {
  const NOON = new Date(2026, 11, 24, 12).getTime()
  const upset = (rest: Partial<State['episodes'][number]>) => page({ episodes: [episode({ ended: { at: later(9), reason: 'stopped' }, ...rest })] }, later(10))

  it('never says nothing changed when nobody can tell', () => {
    const html = page({ daily: [{ date: '2026-12-10', ate: true }] }, NOON)
    expect(html).not.toMatch(/no change[.,]|hasn’t flagged/i)
    expect(html).toContain('That doesn’t mean nothing changed')
    expect(html).toContain('Last logged Dec 10.')
  })

  it('does not turn "nobody said if it lasted" into a no', () => {
    const html = upset({ tried: [{ cause: 'ear', result: 'helped', at: later(1) }] })
    expect(html).not.toContain('calm after 0')
    expect(html).toContain('nobody saved if it lasted')
  })

  it('says what couldn’t be checked, and that somebody stopped', () => {
    const html = upset({ tried: [{ cause: 'teeth', result: 'couldntTry', at: later(1) }] })
    expect(html).toContain('Couldn’t check: Teeth and mouth.')
    expect(html).toContain('They stopped the search.')
    expect(html).not.toMatch(/Nothing tried|No check was saved|Nobody saved/)
  })

  it('does not say nothing was tried when a check was started and nobody said how it went', () => {
    const html = upset({ claims: [{ cause: 'ear', until: later(6), deviceId: 'phone' }], ended: { at: later(300), reason: 'leftOpen' } })
    expect(html).not.toContain('Nothing tried')
    expect(html).toContain('No check was saved.')
  })

  it('has the temperature and the signs of pain', () => {
    const html = upset({ facts: { feverC: 39.6 }, painSigns: true, tried: calmAfterEars.tried.slice(0, 1) })
    expect(html).toContain('39.6 °C (103.3 °F)')
    expect(html).toContain('Their signs of pain were showing.')
  })

  it('says when a question was asked, and does not print an empty one', () => {
    const raised = { id: 'q', rule: 3 as const, about: 'stool' as const, text: 'No stool?', raisedAt: NOON - DAY }
    expect(page({ questions: [raised] }, NOON)).toContain('We asked this on Dec 23. No answer is saved yet.')
    expect(page({ questions: [raised] }, NOON)).not.toContain('Did anyone act on this?')
    expect(page({ questions: [{ ...raised, raisedAt: NOON - 7 * DAY }] }, NOON)).toContain('Did anyone act on this?')
    expect(page({})).toMatch(/class="[^"]*question[^"]*screen-only/)
  })

  it('repeats a question nobody acted on, and says so', () => {
    expect(page(askedAgain, NOON)).toContain('they calmed down after a check about their ears')
    expect(page(askedAgain, NOON)).toContain('We also asked on Dec 22. Nobody has acted on it.')
  })
})

describe('their normal', () => {
  it('shows everything a new caregiver needs, with buttons to call', () => {
    const html = normal({ ...everything.profile, plan: 'Call Mum first.', phones: ['Mum 555-010-0199'], usual: { date: '2026-12-24', sleepHours: 9, stool: true } })
    for (const text of ['Maya', 'Holds her ear', 'Hums', 'Paces', 'Music', 'Call Mum first.', 'href="tel:5550100199"', '9 hours']) expect(html).toContain(text)
  })

  it('says what nobody has filled in', () => {
    expect(normal({ name: 'Maya' })).toContain('Not filled in yet')
  })

  it('adds what turned out right before', () => {
    expect(normal({}, [calmAfterEars])).toContain('Ears (calm after this once)')
  })
})

it('never diagnoses, names a medicine or says nothing is wrong', () => {
  const banned = /diagnos|nothing is wrong|all normal|tylenol|acetaminophen|ibuprofen|laxative|infection|disease|\bmg\b|\bdose/i
  expect(page(everything) + page(askedAgain) + page({}) + normal(everything.profile!) + normal({})).not.toMatch(banned)
})
