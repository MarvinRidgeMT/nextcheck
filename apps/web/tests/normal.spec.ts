import { expect, test, type Page } from '@playwright/test'
import { button, openOffline, savedEvents, seed, startEpisode, title } from './helpers'

// Everyone here is made up.
// Late evening in North Carolina, when it is already tomorrow in London.
const EVENING = Date.parse('2026-12-24T23:30:00-05:00')
const DAY = 86_400_000
test.use({ timezoneId: 'America/New_York' })

const group = (page: Page, name: string) => page.getByRole('group', { name })
const tap = (page: Page, question: string, answer: 'Yes' | 'No') =>
  group(page, question).getByRole('button', { name: answer, exact: true })

async function fillIn(page: Page) {
  await button(page, 'Their normal').click()
  await button(page, 'Fill this in').click()
  await page.getByLabel('First name or nickname').fill('Maya')
  await page.getByLabel('How do they show pain?').fill('Holds her ear\nCurls up')
  await page.getByLabel('What helps?').fill('Her blue blanket')
  await button(page, 'Teeth and mouth').click()
  await page.getByLabel('Do they poop every day?').selectOption('yes')
  await page.getByLabel('The family’s plan').fill('Call Mum first.')
  await page.getByLabel('Phone numbers').fill('Mum 555-010-0199')
}

test('their normal, filled in with no network, shows up everywhere it is needed', async ({ page, context }) => {
  await openOffline(page, context)
  await fillIn(page)
  await button(page, 'Done').click()
  await expect(title(page)).toHaveText('What’s normal for Maya')
  await expect(page.getByText('Curls up')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call Mum 555-010-0199' })).toHaveAttribute('href', 'tel:5550100199')
  await button(page, 'Back').click()

  await button(page, 'Something’s wrong').click()
  await button(page, 'None of these').click()
  await expect(page.getByText('Their signs of pain: Holds her ear, Curls up.')).toBeVisible()
  await button(page, 'Show the next check').click()

  // In the middle of a search too, for someone who has just taken over.
  await button(page, 'Their normal').click()
  await expect(page.getByText('Her blue blanket')).toBeVisible()
  await button(page, 'Get help').click()
  await expect(page.getByText('Call Mum first.')).toBeVisible()
  await button(page, 'Back to the checks').click()
  await expect(button(page, /^Start: /).first()).toBeVisible()
})

test('what the family said changes the search, and the app says why', async ({ page }) => {
  await page.goto('/')
  await fillIn(page)
  await button(page, 'Done').click()
  await button(page, 'Back').click()
  await startEpisode(page)
  await expect(button(page, 'Start: Teeth and mouth')).toBeVisible()
  await expect(page.getByText('The family says this has caused trouble before.')).toBeVisible()
})

test('typing isn’t lost if the app is closed before Done', async ({ page }) => {
  await page.goto('/')
  await fillIn(page)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(async () => (await savedEvents(page)).map(({ data }) => data.field)).toContain('phones')
  await page.reload()
  await button(page, 'Their normal').click()
  await expect(page.getByRole('link', { name: 'Call Mum 555-010-0199' })).toBeVisible()
})

test('four quick daily taps are all saved, under the date on this phone', async ({ page, context }) => {
  await context.clock.install({ time: EVENING })
  await openOffline(page, context)
  await expect(tap(page, 'Are they their usual self today?', 'Yes')).toBeVisible()
  await page.evaluate(() => {
    for (const row of document.querySelectorAll('[role=group]')) row.querySelector('button')!.click()
  })
  await expect(page.locator('[aria-pressed=true]')).toHaveCount(4)
  const events = await savedEvents(page)
  expect(events.map(({ data }) => data)).toEqual(['ate', 'drank', 'stool', 'same'].map((signal) => ({ date: '2026-12-24', signal, value: true })))
  await page.reload()
  await expect(page.locator('[aria-pressed=true]')).toHaveCount(4)
})

test('a change is flagged, becomes the question, and is followed up after 7 days', async ({ page, context }) => {
  await context.clock.install({ time: EVENING - 2 * DAY })
  await page.goto('/')
  await fillIn(page)
  await button(page, 'Done').click()
  await button(page, 'Back').click()
  for (const day of [1, 2, 3]) {
    await tap(page, 'Have they pooped today?', 'No').click()
    await expect(tap(page, 'Have they pooped today?', 'No')).toHaveAttribute('aria-pressed', 'true')
    if (day < 3) {
      await context.clock.fastForward('24:00:00')
      await expect(page.locator('[aria-pressed=true]')).toHaveCount(0)
    }
  }
  await expect(page.getByText('This is different for Maya: no stool, 3 days in a row.').first()).toBeVisible()

  await button(page, 'Page for the doctor').click()
  await expect(page.getByText('What could be behind this change?')).toBeVisible()
  await expect(page.getByText('Did anyone act on this?')).toHaveCount(0)
  await button(page, 'We asked this').click()
  await expect(button(page, 'We asked this')).toHaveCount(0)
  await expect(page.getByText('What could be behind this change?').first()).toBeVisible()
  await button(page, 'Back').click()
  await expect(page.getByText('Did anyone act on this?')).toHaveCount(0)

  await context.clock.fastForward(7 * DAY)
  await expect(page.getByText('Did anyone act on this?')).toBeVisible()
  await page.getByRole('region', { name: 'Did anyone act on this?' }).getByRole('button', { name: 'No' }).click()
  await expect(page.getByText('Did anyone act on this?')).toHaveCount(0)
  expect((await savedEvents(page)).at(-1)).toMatchObject({ type: 'questionAnswered', data: { answer: 'no' } })
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the doctor page prints on one Letter page, even with far too much on it (${colorScheme})`, async ({ page, context }) => {
    await context.clock.install({ time: EVENING })
    await page.emulateMedia({ colorScheme })
    await page.goto('/')
    await seed(page, overfull())
    await page.reload()
    await button(page, 'Page for the doctor').click()
    await expect(page.getByText('And 8 earlier ones.')).toBeVisible()
    const pages = async () =>
      (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page(?!s)/g)?.length
    expect(await pages()).toBe(1)

    await page.emulateMedia({ media: 'print', colorScheme })
    await expect(page.getByRole('button')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'One question for you' })).toBeVisible()
    expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(0, 0, 0)')

    // The count really can go above one.
    await page.evaluate(() => { document.querySelector('main')!.style.minHeight = '15in' })
    expect(await pages()).toBeGreaterThan(1)
  })
}

/** Long answers, every cause, a change in every signal, and 12 long upsets with emergency signs. */
function overfull() {
  const long = Array.from({ length: 30 }, (_, i) => `Made-up sign number ${i}, described at some length by somebody`)
  const at = (daysAgo: number) => new Date(EVENING - daysAgo * DAY - 5 * 3_600_000).toISOString().slice(0, 10)
  const causes = ['ear', 'teeth', 'constipation', 'reflux', 'injury', 'fever', 'urinary', 'hunger', 'toilet', 'tired', 'wants', 'temperature', 'noise']
  const profile = [
    { field: 'name', value: 'Maximiliana Example-Longname the Third of Somewhere' },
    ...['happy', 'upset', 'pain', 'helps'].map((field) => ({ field, value: long })),
    { field: 'pastCauses', value: causes },
    { field: 'usual', value: { date: at(30), ate: true, drank: true, stool: true, sleepHours: 10 } },
  ].map((data) => ({ type: 'profileSet', data, at: EVENING - 20 * DAY }))
  const days = [3, 2, 1, 0].flatMap((daysAgo) => Object.entries({ ate: false, drank: false, stool: false, same: false, sleepHours: 2 })
    .map(([signal, value]) => ({ type: 'dailyLogged', data: { date: at(daysAgo), signal, value }, at: EVENING - daysAgo * DAY - 1000 })))
  const upsets = Array.from({ length: 12 }, (_, i) => {
    const episodeId = `00000000-0000-4000-8000-0000000000${10 + i}`
    const start = EVENING - (i + 1) * DAY
    return [
      { type: 'episodeStarted', data: { episodeId, facts: {}, painSigns: false } },
      { type: 'redFlagAnswered', data: { episodeId, flag: 'none' } },
      ...causes.map((causeId) => ({ type: 'checkResult', data: { episodeId, causeId, result: 'helped' } })),
      ...causes.map((causeId) => ({ type: 'calmConfirmed', data: { episodeId, causeId, stillCalm: true } })),
      ...['headInjury', 'allergic', 'dryingOut', 'nearBone'].map((flag) => ({ type: 'redFlagAnswered', data: { episodeId, flag } })),
      { type: 'episodeEnded', data: { episodeId, reason: 'gotHelp' } },
    ].map((event, minute) => ({ ...event, at: start + minute * 60_000 }))
  }).flat()
  return [...profile, ...days, ...upsets]
}
