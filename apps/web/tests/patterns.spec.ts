import { expect, test, type Page } from '@playwright/test'
import saved from '../public/sim.json' with { type: 'json' }
import { button, fillInName, NINE_AM, openOffline, savedEvents, seed, startEpisode, title } from './helpers'

// Everyone here is made up.
const DAY = 86_400_000
test.use({ timezoneId: 'UTC' })

/** 100 days of taps. Upsets come every 5 days, after 2 days with no stool. */
function linked(upsets = 20) {
  const days = upsets * 5
  return Array.from({ length: days }, (_, i) => {
    const at = NINE_AM - (days - i) * DAY
    const date = new Date(at).toISOString().slice(0, 10)
    const isUpset = i % 5 === 4
    const taps = { stool: i % 5 < 2 || isUpset, ate: true, drank: true, sleepHours: 8, ...(!isUpset && { same: true }) }
    const episodeId = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`
    return [
      ...Object.entries(taps).map(([signal, value]) => ({ type: 'dailyLogged', data: { date, signal, value }, at })),
      ...(isUpset ? [
        { type: 'episodeStarted', data: { episodeId, facts: {}, painSigns: false }, at },
        { type: 'redFlagAnswered', data: { episodeId, flag: 'none' }, at: at + 1 },
        { type: 'checkResult', data: { episodeId, causeId: 'noise', result: 'didntHelp' }, at: at + 60_000 },
        { type: 'episodeEnded', data: { episodeId, reason: 'stopped' }, at: at + 120_000 },
      ] : []),
    ]
  }).flat()
}

async function open(page: Page, events: ReturnType<typeof linked>) {
  await seed(page, events)
  await page.reload()
  await button(page, 'Patterns').click()
  await expect(title(page)).toHaveText('Patterns')
}

test('with an empty record it says there is not enough data', async ({ page }) => {
  await page.goto('/')
  await fillInName(page)
  await button(page, 'Patterns').click()
  await expect(page.getByText('Not enough data yet.')).toBeVisible()
  await expect(page.getByText('So far: 0.')).toBeVisible()
  await button(page, 'Get help').click()
  await button(page, 'Back').click()
  await expect(title(page)).toHaveText('Patterns')
})

test('a link is found with no network, and becomes the question for the doctor', async ({ page, context }) => {
  await context.clock.install({ time: NINE_AM })
  await openOffline(page, context)
  await open(page, linked())
  await expect(page.getByText('Worth asking about')).toBeVisible()
  const text = page.getByText(/linked to no poop for 2 days or more: it came before 20 of 20 upset days/)
  await expect(text).toBeVisible()
  await button(page, 'Back').click()

  await button(page, 'Page for the doctor').click()
  await expect(text).toContainText('Could this be part of what upsets them?')
  await button(page, 'We asked this').click()
  await expect(page.getByText(/ended with no cause found/)).toBeVisible() // the next question, now that the link was asked
  await expect(text).toHaveCount(0)
  expect((await savedEvents(page)).at(-1)).toMatchObject({ type: 'questionRaised', data: { rule: 1, about: 'noStool' } })
})

test('the question for the doctor keeps its place when something new comes in', async ({ page, context }) => {
  await context.clock.install({ time: NINE_AM })
  await page.goto('/')
  await seed(page, linked())
  await page.reload()
  await button(page, 'Page for the doctor').click()
  const asked = button(page, 'We asked this')
  await expect(page.getByText(/20 of 20 upset days/)).toBeVisible()
  await asked.focus()

  const other = await context.newPage()
  await other.goto('/')
  await startEpisode(other)
  await expect(page.getByText(/21 of 21 upset days|20 of 20 upset days/)).toBeVisible()
  await page.waitForTimeout(500) // long enough to look again
  await expect(asked).toBeFocused()
})

test('if the phone can’t look for patterns, it says so, and the doctor page still works', async ({ page }) => {
  await page.addInitScript(() => { Object.assign(window, { Worker: class { constructor() { throw new Error('No workers here') } } }) })
  await page.clock.install({ time: NINE_AM })
  await page.goto('/')
  await open(page, linked())
  await expect(page.getByText('couldn’t look for patterns')).toBeVisible()
  await button(page, 'Back').click()
  await button(page, 'Page for the doctor').click()
  await expect(page.getByText(/ended with no cause found/)).toBeVisible()
})

test('the Lab works with no network, shows the saved results, and saves nothing', async ({ page, context }) => {
  await openOffline(page, context)
  await fillInName(page)
  const before = await savedEvents(page)
  await button(page, 'How we tested this').click()
  await expect(page.getByText('not patient data. No real person')).toBeVisible()
  await expect(page.getByText('The app lost to both.')).toHaveCount(2)
  const quoted = saved.rows.find((row) => row.wrongness === 0.4)!
  await expect(page.getByRole('row', { name: /^Within 30 minutes/ }).getByRole('cell').first()).toHaveText(`${Math.round(quoted.fixedBy30 * 100)}%`)
  await expect(page.getByRole('row', { name: /^20 / })).toBeVisible()
  await expect(page.getByText(/No poop for 2 days is harder to find: \d+% at 30 upset days/)).toBeVisible()

  await expect(page.getByText('Made-up data.')).toBeVisible()
  await expect(page.getByText('Worth asking about')).toBeVisible()
  await button(page, 'Sam').click()
  await expect(page.getByText('No link stands out.')).toBeVisible()
  await button(page, 'Ana').click()
  await expect(page.getByText('Not enough data yet.')).toBeVisible()
  expect(await savedEvents(page)).toEqual(before)
})
