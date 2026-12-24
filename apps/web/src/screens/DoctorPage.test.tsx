import { CAUSES } from 'engine'
import type { State } from 'log'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DAY, episode, later, START, stateWith } from '../testing'
import { DoctorPage } from './DoctorPage'
import { Normal } from './Normal'

const nothing = () => {}
const page = (state: Partial<State>, now = START) =>
  renderToStaticMarkup(<DoctorPage state={stateWith(state)} now={now} onAsk={nothing} onAnswer={nothing} onBack={nothing} onGetHelp={nothing} busy={false} />)
const normal = (profile: State['profile'], episodes: State['episodes'] = []) =>
  renderToStaticMarkup(<Normal state={stateWith({ profile, episodes })} onEdit={nothing} onBack={nothing} onGetHelp={nothing} />)

const calmAfterEars = episode({
  startedAt: later(-60), ended: { at: later(-30), reason: 'calm' },
  tried: [
    { cause: 'teeth', result: 'didntHelp', at: later(-50) },
    { cause: 'ear', result: 'helped', at: later(-45), stillCalm: true },
  ],
})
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
    const withSign = (reason: string) => page({ episodes: [episode({ redFlags: ['choking'], signs: [{ id: 's', flag: 'choking' }], answeredSigns: ['s'], tried: calmAfterEars.tried.slice(0, 1), ended: { at: later(3), reason } })] }, later(5))
    expect(withSign('gotHelp')).toContain('Choking')
    expect(withSign('mistake')).not.toContain('Choking')
  })

  it('says how much was left out when there is too much for one page', () => {
    const html = page({ profile: { pain: Array.from({ length: 40 }, (_, i) => `Pain sign number ${i} with a long description`) } })
    expect(html).toMatch(/and \d+ more/)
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
  expect(page(everything) + page({}) + normal(everything.profile!) + normal({})).not.toMatch(banned)
})
