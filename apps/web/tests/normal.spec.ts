import { expect, test, type Page } from '@playwright/test'
import {
  button, fillInName, openAbout, openOffline, savedEvents, seed, SHOW_FIRST, START, startEpisode, title, UPSET,
} from './helpers'

// Everyone here is made up.
// Late evening in North Carolina, when it is already tomorrow in London.
const EVENING = Date.parse('2026-12-24T23:30:00-05:00')
const DAY = 86_400_000
test.use({ timezoneId: 'America/New_York' })

const group = (page: Page, name: string) => page.getByRole('group', { name })
const tap = (page: Page, question: string, answer: 'Yes' | 'No') =>
  group(page, question).getByRole('button', { name: answer, exact: true })

async function openToday(page: Page) {
  await button(page, /^Today’s log/).click()
  await expect(title(page)).toHaveText('Today’s log')
}

async function fillIn(page: Page) {
  await openAbout(page)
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
  await expect(title(page)).toHaveText('About Maya')
  await expect(page.getByText('Curls up')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call Mum 555-010-0199' })).toHaveAttribute('href', 'tel:5550100199')
  await button(page, 'Back').click()

  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await expect(page.getByText('Their signs of pain: Holds her ear, Curls up.')).toBeVisible()
  await button(page, SHOW_FIRST).click()
  await expect(button(page, START).first()).toBeVisible() // "About 2 hours" on the last screen looks like "About Maya"

  // In the middle of a search too, for someone who has just taken over.
  await openAbout(page)
  await expect(page.getByText('Her blue blanket')).toBeVisible()
  await button(page, 'Get help').click()
  await expect(page.getByText('Call Mum first.')).toBeVisible()
  await button(page, 'Back to the checks').click()
  await expect(button(page, START).first()).toBeVisible()
})

test('what the family said changes the search, and the app says why', async ({ page }) => {
  await page.goto('/')
  await fillIn(page)
  await button(page, 'Done').click()
  await button(page, 'Back').click()
  await startEpisode(page)
  await expect(button(page, 'Check their mouth and teeth')).toBeVisible()
  await expect(page.getByText('The family says this has caused trouble before.')).toBeVisible()
})

test('typing isn’t lost if the app is closed before Done', async ({ page }) => {
  await page.goto('/')
  await fillIn(page)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(async () => (await savedEvents(page)).map(({ data }) => data.field)).toContain('phones')
  await page.reload()
  await openAbout(page)
  await expect(page.getByRole('link', { name: 'Call Mum 555-010-0199' })).toBeVisible()
})

test('four quick daily taps are all saved, under the date on this phone', async ({ page, context }) => {
  await context.clock.install({ time: EVENING })
  await openOffline(page, context)
  await fillInName(page)
  await openToday(page)
  await expect(tap(page, 'Are they their usual self today?', 'Yes')).toBeVisible()
  await page.evaluate(() => {
    for (const row of document.querySelectorAll('[role=group]')) row.querySelector('button')!.click()
  })
  await expect(page.locator('[aria-pressed=true]')).toHaveCount(4)
  const events = (await savedEvents(page)).filter(({ type }) => type !== 'profileSet')
  expect(events.map(({ data }) => data)).toEqual(['ate', 'drank', 'stool', 'same'].map((signal) => ({ date: '2026-12-24', signal, value: true })))
  await page.reload()
  await expect(button(page, /^Today’s log/)).toContainText('4 of 5 answered')
  await openToday(page)
  await expect(page.locator('[aria-pressed=true]')).toHaveCount(4)
})

test('a change is flagged, becomes the question, and is followed up after 7 days', async ({ page, context }) => {
  await context.clock.install({ time: EVENING - 2 * DAY })
  await page.goto('/')
  await fillIn(page)
  await button(page, 'Done').click()
  await button(page, 'Back').click()
  await openToday(page)
  for (const day of [1, 2, 3]) {
    await tap(page, 'Have they pooped today?', 'No').click()
    await expect(tap(page, 'Have they pooped today?', 'No')).toHaveAttribute('aria-pressed', 'true')
    if (day < 3) {
      await context.clock.fastForward('24:00:00')
      await expect(page.locator('[aria-pressed=true]')).toHaveCount(0)
    }
  }
  const change = page.getByText('This is different for Maya: no stool, 3 days in a row.').first()
  await expect(change).toBeVisible()
  await button(page, 'Done').click()
  await expect(change).toBeVisible()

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

const records = { full, 'full, with the longest question': fullWithLongQuestion, 'full, in wide letters': fullInWideLetters }
for (const [name, events] of Object.entries(records)) for (const colorScheme of ['light', 'dark'] as const) {
  test(`the doctor page prints on one Letter page, even when ${name} (${colorScheme})`, async ({ page, context }) => {
    await context.clock.install({ time: EVENING })
    await page.emulateMedia({ colorScheme })
    await page.goto('/')
    await seed(page, events())
    await page.reload()
    await button(page, 'Page for the doctor').click()
    await expect(page.getByText('And 9 earlier ones.')).toBeVisible()
    const pages = async () =>
      (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page(?!s)/g)?.length
    expect(await pages()).toBe(1)

    await page.emulateMedia({ media: 'print', colorScheme })
    await expect(page.getByRole('button')).toHaveCount(0)
    await expect(page.locator('.band')).toBeHidden()
    await expect(page.getByRole('heading', { name: 'One question for you' })).toBeVisible()
    expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(0, 0, 0)')

    // The count really can go above one.
    await page.evaluate(() => { document.querySelector('main')!.style.minHeight = '15in' })
    expect(await pages()).toBeGreaterThan(1)
  })
}

const CAUSES = ['ear', 'teeth', 'constipation', 'reflux', 'injury', 'fever', 'urinary', 'hunger', 'toilet', 'tired', 'wants', 'temperature', 'noise']

/** Long answers, every cause, a change in every signal, and 12 long upsets with emergency signs. */
function full(helpful = CAUSES, lastLog = 0, sign = 'Made-up sign, described at some length by somebody') {
  const long = Array.from({ length: 30 }, (_, i) => `${i} ${sign}`)
  const at = (daysAgo: number) => new Date(EVENING - daysAgo * DAY - 5 * 3_600_000).toISOString().slice(0, 10)
  const profile = [
    { field: 'name', value: 'Maximiliana Example-Longname the Third of Somewhere' },
    ...['happy', 'upset', 'pain', 'helps'].map((field) => ({ field, value: long })),
    { field: 'pastCauses', value: CAUSES },
    { field: 'usual', value: { date: at(30), ate: true, drank: true, stool: true, sleepHours: 10 } },
  ].map((data) => ({ type: 'profileSet', data, at: EVENING - 20 * DAY }))
  const days = [3, 2, 1, 0].map((daysAgo) => daysAgo + lastLog).flatMap((daysAgo) => Object.entries({ ate: false, drank: false, stool: false, same: false, sleepHours: 2 })
    .map(([signal, value]) => ({ type: 'dailyLogged', data: { date: at(daysAgo), signal, value }, at: EVENING - daysAgo * DAY - 1000 })))
  const upsets = Array.from({ length: 12 }, (_, i) => {
    const episodeId = `00000000-0000-4000-8000-0000000000${10 + i}`
    const start = EVENING - (i + 1) * DAY
    return [
      { type: 'episodeStarted', data: { episodeId, facts: { feverC: 39.6 }, painSigns: true } },
      { type: 'redFlagAnswered', data: { episodeId, flag: 'none' } },
      ...CAUSES.map((causeId) => ({ type: 'checkResult', data: { episodeId, causeId, result: helpful.includes(causeId) ? 'helped' : 'didntHelp' } })),
      ...helpful.map((causeId) => ({ type: 'calmConfirmed', data: { episodeId, causeId, stillCalm: true } })),
      ...['dryingOut', 'suddenlyCant', 'headInjury', 'allergic', 'nearBone'].map((flag) => ({ type: 'redFlagAnswered', data: { episodeId, flag } })),
      { type: 'episodeEnded', data: { episodeId, reason: 'gotHelp' } },
    ].map((event, minute) => ({ ...event, at: start + minute * 60_000 }))
  }).flat()
  return [...profile, ...days, ...upsets]
}

test('a daily tap can be taken back, and a new change never moves the buttons', async ({ page }) => {
  await page.goto('/')
  await fillInName(page)
  await openToday(page)
  const no = tap(page, 'Are they their usual self today?', 'No')
  await no.scrollIntoViewIfNeeded()
  const before = await no.boundingBox()
  await no.click()
  await expect(page.getByText('Something is different')).toBeAttached()
  expect((await no.boundingBox())!.y).toBeCloseTo(before!.y, 0)
  await page.waitForTimeout(600) // a second tap sooner counts as a double tap
  await no.click()
  await expect(page.getByText('Something is different')).toHaveCount(0)
  await expect(page.locator('[aria-pressed=true]')).toHaveCount(0)
  const sleep = page.getByLabel('How long did they sleep last night?')
  await sleep.selectOption('6')
  await sleep.selectOption('')
  await expect.poll(async () => (await savedEvents(page)).at(-1)?.data).toMatchObject({ signal: 'sleepHours', value: null })
  await expect(sleep).toHaveValue('')
})

test('Get help comes back to the form, with everything that was typed', async ({ page }) => {
  await page.goto('/')
  await fillIn(page)
  await button(page, 'Get help').click()
  await expect(page.getByText('Call Mum first.')).toBeVisible()
  await button(page, 'Back').click()
  await expect(page.getByLabel('How do they show pain?')).toHaveValue('Holds her ear\nCurls up')
  await expect(page.getByLabel('Phone numbers')).toHaveValue('Mum 555-010-0199')
})

test('an open form shows answers from elsewhere, and keeps them', async ({ page, context }) => {
  await page.goto('/')
  await openAbout(page)
  await button(page, 'Fill this in').click()
  const other = await context.newPage() // the same record, like another phone that shares it
  await other.goto('/')
  await openAbout(other)
  await button(other, 'Fill this in').click()
  await button(other, 'Teeth and mouth').click()
  await other.getByLabel('How do they show pain?').fill('Hums')
  await button(other, 'Done').click()

  await expect(button(page, 'Teeth and mouth')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('How do they show pain?')).toHaveValue('Hums')
  await button(page, 'Ears').click()
  await button(page, 'Done').click()
  await expect(page.getByText('Teeth and mouth')).toBeVisible()
  await expect(page.getByText('Ears', { exact: true })).toBeVisible()
})

test('joining warns that a filled-in interview will be hidden', async ({ page }) => {
  await page.goto('/')
  await fillIn(page)
  await button(page, 'Done').click()
  await expect(title(page)).toHaveText('About Maya')
  await page.evaluate((hash) => { location.hash = hash }, `join=${crypto.randomUUID()}.${'x'.repeat(43)}.${'x'.repeat(43)}`)
  await expect(title(page)).toHaveText('Join this shared record?')
  await expect(page.getByText('This phone already has a record.')).toBeVisible()
})

/** Only checks that aren't about pain helped, so the question is the long one about a change, and nobody acted last time. */
function fullWithLongQuestion() {
  const questions = ['ate', 'drank', 'sleepHours', 'stool', 'same'].flatMap((about) => [
    { type: 'questionRaised', data: { questionId: about, rule: 3, about, text: 'Asked before' }, at: EVENING - 9 * DAY },
    { type: 'questionAnswered', data: { questionId: about, answer: 'no' }, at: EVENING - DAY },
  ])
  return [...full(['hunger', 'toilet', 'tired', 'wants', 'temperature', 'noise'], 1), ...questions]
}

/** Made up. Says "makes a loud noise and holds the ear for a long time". */
function fullInWideLetters() {
  return full(CAUSES, 1, '大きな声を出して長い間耳を押さえている様子が見られます')
}

test('looking up a number in another app doesn’t join two numbers together', async ({ page }) => {
  await page.goto('/')
  await openAbout(page)
  await button(page, 'Fill this in').click()
  const phones = page.getByLabel('Phone numbers')
  await phones.pressSequentially('Mum 555-010-0199\n')
  // What the browser sends when the app is put away: the box loses focus, but is still the active one.
  await phones.evaluate((box) => box.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
  await expect.poll(async () => (await savedEvents(page)).at(-1)?.data.value).toEqual(['Mum 555-010-0199'])
  await phones.pressSequentially('Dad 555-010-0200')
  await button(page, 'Done').click()
  await expect(page.getByRole('link', { name: /^Call / })).toHaveCount(2)
})

test('Get help on an invitation goes back to the invitation', async ({ page }) => {
  await page.goto('/')
  await openAbout(page)
  await button(page, 'Fill this in').click()
  await button(page, 'Get help').click()
  await button(page, 'Back').click()
  await button(page, 'Done').click()
  await button(page, 'Back').click()
  await page.evaluate((hash) => { location.hash = hash }, `join=${crypto.randomUUID()}.${'x'.repeat(43)}.${'x'.repeat(43)}`)
  await expect(title(page)).toHaveText('Join this shared record?')
  await button(page, 'Get help').click()
  await button(page, 'Back').click()
  await expect(title(page)).toHaveText('Join this shared record?')
})
