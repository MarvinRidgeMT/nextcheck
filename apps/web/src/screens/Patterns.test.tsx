import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { START, stateWith } from '../testing'
import { PatternResult, Patterns } from './Patterns'

const show = (found: Parameters<typeof PatternResult>[0]['found'], counted = 5) =>
  renderToStaticMarkup(<PatternResult found={found} counted={counted} />)
const link = { suspect: 'noStool', episodes: 20, chance: 0.01, text: 'Upsets may be linked to no stool.' }

it('says there is not enough data yet, how much there is and how much it needs', () => {
  const html = show('notEnough')
  for (const text of ['Not enough data yet', 'at least 12', '4 days or more apart', 'So far: 5']) expect(html).toContain(text)
})

it('says what is missing when there are enough upsets but too few taps', () => {
  expect(show('notEnough', 14)).toContain('not enough calm days or daily taps')
})

it('never makes "no link found" sound like there is none', () => {
  expect(show([])).toContain('doesn’t mean there is none')
  expect(show([])).toContain('even a strong one')
  expect(show([])).toContain('too few taps')
})

it('shows a link as something to ask about, not as a cause', () => {
  const html = show([link])
  for (const text of ['Worth asking about', link.text, 'not proof']) expect(html).toContain(text)
  expect(html).not.toContain('0.01')
})

it('says when it couldn’t look, instead of showing nothing', () => {
  expect(show('failed')).toContain('couldn’t look')
})

it('lists short nights too, and says when nobody has logged any sleep', () => {
  const page = (daily: Parameters<typeof stateWith>[0]) =>
    renderToStaticMarkup(<Patterns state={stateWith(daily)} now={START} onBack={() => {}} onGetHelp={() => {}} />)
  expect(page({})).toContain('a short night, once somebody logs their sleep')
  const logged = page({ daily: [{ date: '2026-12-20', sleepHours: 8 }] })
  expect(logged).toContain('a night with 6 hours of sleep or less')
  expect(logged).not.toContain('once somebody logs')
})
