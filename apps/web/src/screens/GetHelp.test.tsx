import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { GetHelp } from './GetHelp'

const nothing = () => {}
const render = (props: Partial<Parameters<typeof GetHelp>[0]>) =>
  renderToStaticMarkup(<GetHelp profile={{}} flags={[]} busy={false} onBack={nothing} onSigns={nothing} onEnd={nothing} {...props} />)

it('works before anyone has filled in a plan', () => {
  const html = render({})
  expect(html).toContain('href="tel:911"')
  expect(html).toContain('No family plan is saved on this phone yet.')
})

it('shows the family\'s plan and a call button for each number', () => {
  const html = render({ profile: { plan: 'Call Mum first.', phones: ['Mum (made up) +1 555-010-0199', 'Ask at the front desk'] } })
  expect(html).toContain('Call Mum first.')
  expect(html).toContain('href="tel:+15550100199"')
  expect(html).toContain('Ask at the front desk')
  expect(html).not.toContain('No family plan')
})

it('offers Poison Control only for poisoning', () => {
  expect(render({ flags: ['poison'] })).toContain('href="tel:18002221222"')
  expect(render({ flags: ['choking'] })).not.toContain('tel:18002221222')
})

it('says how urgent it is: the most urgent sign wins', () => {
  expect(render({ flags: ['deepCut'] })).toContain('Go to the emergency room, or call 911')
  expect(render({ flags: ['deepCut', 'choking'] })).toContain('Call 911 now')
})

it('still says to call 911 for a sign this version of the app does not know', () => {
  expect(render({ flags: ['addedLater'] })).toContain('Call 911 now')
})

it('gives no way back to the checks once there is an emergency sign', () => {
  expect(render({ flags: ['choking'] })).not.toContain('Back to the checks')
  expect(render({})).toContain('Back to the checks')
})

it('says when the sign was picked on another phone', () => {
  const html = render({ flags: ['choking'], fromOthers: true, hasTried: true })
  expect(html).toContain('This was picked on another phone.')
  expect(html).toContain('If it was picked by mistake, going back')
  expect(html).not.toContain('I picked that by mistake')
  const mine = render({ flags: ['choking'], hasTried: true })
  expect(mine).not.toContain('another phone')
  expect(mine).toContain('If you picked that by mistake, going back')
})
