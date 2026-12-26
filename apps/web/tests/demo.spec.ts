import { expect, test, type Page } from '@playwright/test'
import {
  ABOUT, answerTo, button, DEMO, everythingIn, FACTS_TITLE, fillInName, openDemo, savedEvents, SHARE, SHOW_FIRST,
  SIGNS_TITLE, START, startCheck, startEpisode, title, typesOf, UPSET,
} from './helpers'

const LEAVE = 'Leave the demo'
const SERVER = ['/events', '/circles', '/invites', '/join', '/devices', '/live']
const strip = (page: Page) => page.getByText('Maya is made up.')
const leave = (page: Page) => page.getByRole('link', { name: LEAVE })
const databases = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name).sort())

/** A whole search: an emergency sign by mistake, checks that fail, one that helps, and still calm later. */
async function searchToTheEnd(page: Page) {
  await button(page, 'Maya is upset now').click()
  await button(page, 'Choking').click()
  await button(page, 'I picked that by mistake').click()
  await button(page, 'None of these').click()
  await answerTo(page, 'Last poop', '3 days ago or more').click()
  await button(page, SHOW_FIRST).click()
  await startCheck(page)
  await button(page, 'Didn’t help').click()
  await startCheck(page)
  await button(page, 'Helped').click()
  await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
  await page.clock.fastForward('10:10')
  await button(page, 'Yes, still calm').click()
  await expect(title(page)).toHaveText('How is Maya today?')
}

test('a real check is 4 taps or fewer from the start of the demo', async ({ page }) => {
  await openDemo(page)
  let taps = 0
  const tap = async (name: string | RegExp) => { await button(page, name).first().click(); taps++ }
  await tap('Maya is upset now')
  await tap('None of these')
  await tap(SHOW_FIRST)
  await tap(START)
  await expect(button(page, 'Didn’t help')).toBeVisible()
  await expect(title(page)).toHaveText('Check their tummy')
  await expect(page.getByRole('list', { name: 'Why this one' })).toContainText('They calmed down after this 2 times before.')
  expect(taps).toBeLessThanOrEqual(4)
})

test('the demo leaves a real record exactly as it was', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await fillInName(page, 'Sam')
  await startEpisode(page)
  const check = await startCheck(page)
  const before = await everythingIn(page)
  expect(before).toContain('checkClaimed')

  await page.goto('/?demo')
  await expect(title(page)).toHaveText('How is Maya today?')
  await expect(page.getByText('Sam')).toHaveCount(0)
  await searchToTheEnd(page)
  await button(page, 'Today’s log').click()
  await page.getByRole('group', { name: 'Have they pooped today?' }).getByRole('button', { name: 'Yes' }).click()
  await button(page, 'Done').click()
  await button(page, 'About Maya').click()
  await button(page, 'Change').click()
  await page.getByLabel('First name or nickname').fill('Somebody else')
  await button(page, 'Done').click()
  await expect(title(page)).toHaveText('About Somebody else')
  expect(await everythingIn(page)).toBe(before)
  expect(await databases(page)).toEqual(['nextcheck', DEMO])

  await leave(page).click()
  await expect(title(page)).toHaveText(check.title)
  await expect(page.locator('.who')).toHaveText('Sam')
  await expect(strip(page)).toHaveCount(0)
  expect(await everythingIn(page)).toBe(before)
})

test('a phone that never had a record doesn’t get one from the demo', async ({ page }) => {
  await page.clock.install()
  await page.goto('/?demo')
  await searchToTheEnd(page)
  expect(await databases(page)).toEqual([DEMO])
  await leave(page).click()
  await expect(button(page, 'A child is upset now')).toBeVisible()
  expect(await savedEvents(page)).toEqual([])
})

test('nothing in the demo talks to the server', async ({ page }) => {
  const sockets: string[] = []
  page.on('websocket', (socket) => sockets.push(socket.url()))
  await page.clock.install()
  await page.goto('/?demo')
  await expect(title(page)).toHaveText('How is Maya today?')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })

  const requests: string[] = []
  page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`))
  await searchToTheEnd(page)
  await button(page, SHARE).click()
  await expect(page.getByText('Sharing is off in the demo')).toBeVisible()
  await expect(page.getByLabel('Link')).toHaveCount(0)
  await button(page, 'Done').click()
  // Everything that would start a sync on a real record.
  await page.evaluate(() => { for (const name of ['online', 'offline']) dispatchEvent(new Event(name)) })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.clock.fastForward('01:00')
  expect(requests).toEqual([])
  expect(sockets).toEqual([])
})

test('the demo doesn’t sync a real record that is shared', async ({ page }) => {
  await page.goto('/')
  await fillInName(page, 'Sam')
  await button(page, SHARE).click()
  await expect(page.getByLabel('Link')).toBeVisible()
  await button(page, 'Done').click()
  await expect(page.getByText('Sharing is on. This phone is up to date.')).toBeVisible()
  await expect.poll(async () => (await everythingIn(page)).includes('["unsent",[]]')).toBe(true)
  // The real page may still be asking for news, so close it before looking.
  await page.goto('/sim.json')
  const before = await everythingIn(page)

  const calls: string[] = []
  page.on('request', (request) => calls.push(new URL(request.url()).pathname))
  page.on('websocket', (socket) => calls.push(new URL(socket.url()).pathname))
  await page.clock.install()
  await page.goto('/?demo')
  await expect(title(page)).toHaveText('How is Maya today?')
  await button(page, 'Today’s log').click()
  await page.getByRole('group', { name: 'Have they pooped today?' }).getByRole('button', { name: 'Yes' }).click()
  await page.clock.runFor('00:30') // a real record checks every 5 seconds
  expect(calls).toContain('/')
  expect(calls.filter((path) => SERVER.includes(path))).toEqual([])
  expect(await everythingIn(page)).toBe(before)
})

test('the demo doesn’t sync even if its own record were marked as shared', async ({ page }) => {
  await openDemo(page)
  await page.evaluate((name) => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open(name)
    opening.onsuccess = () => {
      const writing = opening.result.transaction('phone', 'readwrite')
      writing.onerror = () => reject(writing.error)
      writing.oncomplete = () => { opening.result.close(); resolve() }
      const phones = writing.objectStore('phone')
      const reading = phones.get('me')
      reading.onsuccess = () => phones.put({ ...reading.result, shared: { token: 'made-up', secret: 'x'.repeat(43), seen: 0 } })
    }
  }), DEMO)
  const calls: string[] = []
  page.on('request', (request) => calls.push(new URL(request.url()).pathname))
  page.on('websocket', (socket) => calls.push(new URL(socket.url()).pathname))
  await page.reload()
  await expect(title(page)).toHaveText('How is Maya today?')
  await startEpisode(page) // every save asks for a sync
  await page.evaluate(() => dispatchEvent(new Event('online')))
  await page.waitForTimeout(300)
  expect(await everythingIn(page, DEMO), 'still marked as shared').toContain('made-up')
  expect(calls.filter((path) => SERVER.includes(path))).toEqual([])
})

test('opening the demo on a phone that still has an older version never leaves it on the real record', async ({ page, context }) => {
  const real = await context.newPage()
  await real.goto('/manifest.webmanifest')
  // A page of an older version: it doesn't know the demo, and only the offline script can replace it.
  await page.goto('/manifest.webmanifest?demo')
  await page.evaluate(() => { void navigator.serviceWorker.register('/sw.js') })
  await expect(title(page)).toHaveText('How is Maya today?', { timeout: 10_000 })
  await expect(leave(page)).toBeVisible()
  expect(new URL(real.url()).pathname).toBe('/manifest.webmanifest') // other pages are left alone
})

test('an invite link can’t join a record from inside the demo', async ({ page }) => {
  await page.goto(`/?demo#join=${crypto.randomUUID()}.${'x'.repeat(43)}.${'x'.repeat(43)}`)
  await expect(title(page)).toHaveText('How is Maya today?')
  await page.evaluate((id) => { location.hash = `join=${id}.${'y'.repeat(43)}.${'y'.repeat(43)}` }, crypto.randomUUID())
  await page.waitForTimeout(300)
  await expect(title(page)).toHaveText('How is Maya today?')
})

test('the demo opens with no network', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await context.setOffline(true)
  await page.goto('/?demo')
  await expect(title(page)).toHaveText('How is Maya today?')
  await startEpisode(page)
  await expect(button(page, START).first()).toBeVisible()
  await leave(page).click()
  await expect(button(page, 'A child is upset now')).toBeVisible()
})

test('starting the demo again resets it, but reloading keeps the search going', async ({ page }) => {
  await openDemo(page)
  const fresh = typesOf(await savedEvents(page, DEMO))
  await startEpisode(page)
  const check = await startCheck(page)
  await page.reload()
  await expect(title(page)).toHaveText(check.title)

  await leave(page).click()
  await button(page, 'Try it with Maya, a made-up child').click()
  await expect(title(page)).toHaveText('How is Maya today?')
  expect(typesOf(await savedEvents(page, DEMO))).toEqual(fresh)
})

test('starting the demo in a second tab resets the first one too, and both still work', async ({ page, context }) => {
  await openDemo(page)
  await startEpisode(page)
  const other = await context.newPage()
  await other.goto('/?demo')
  await expect(title(other)).toHaveText('How is Maya today?')
  await expect(title(page)).toHaveText('How is Maya today?')
  await startEpisode(page)
  const check = await startCheck(page)
  await expect(title(other)).toHaveText(check.title)
})

test('every demo screen says Maya is made up, and how to leave', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install()
  await openDemo(page)
  const check = async (heading: string | RegExp) => {
    await expect(title(page)).toHaveText(heading)
    await expect(strip(page)).toBeInViewport({ ratio: 1 })
    await expect(leave(page)).toBeInViewport({ ratio: 1 })
  }
  await check('How is Maya today?')
  for (const [name, heading, back] of [
    ['Today’s log', 'Today’s log', 'Done'], ['About Maya', 'About Maya', 'Back'],
    ['Page for the doctor', 'For the doctor: Maya', 'Back'], ['Patterns', 'Patterns', 'Back'],
    [SHARE, 'Share with another caregiver', 'Done'], ['How we tested this', /./, 'Back'],
  ] as const) {
    await button(page, name).click()
    await expect(title(page)).not.toHaveText('How is Maya today?')
    await check(heading)
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await check(heading)
    await button(page, back).last().click()
  }
  await button(page, 'About Maya').click()
  await button(page, 'Change').click()
  await expect(page.getByLabel('First name or nickname')).toBeVisible()
  await check(/./)
  await button(page, 'Done').click()
  await button(page, 'Back').click()
  await button(page, UPSET).click()
  await check(SIGNS_TITLE)
  await button(page, 'Get help').click()
  await check('Get help')
  await button(page, 'Back').click()
  await button(page, 'None of these').click()
  await check(FACTS_TITLE)
  await button(page, SHOW_FIRST).click()
  for (let i = 0; i < 5; i++) {
    await startCheck(page)
    await check(/./)
    await button(page, 'Couldn’t try').click()
  }
  await startCheck(page)
  await button(page, 'Helped').click()
  await check('Good. Now wait 10 minutes.')
  await page.clock.fastForward('10:10')
  await check('Still calm?')
  await button(page, 'No, upset again').click()
  await page.clock.fastForward('10:00:00')
  await check('Is this a new upset?')
})

test('a page printed from the demo fits one page and still says Maya is made up', async ({ page }) => {
  await openDemo(page)
  await button(page, 'Page for the doctor').click()
  await expect(page.getByText('Could you look into this?')).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(strip(page)).toBeVisible()
  await expect(leave(page)).toBeHidden()
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page(?!s)/g)?.length).toBe(1)
})

test('a real record never shows the demo’s strip', async ({ page }) => {
  await page.goto('/')
  await expect(title(page)).toBeVisible()
  await expect(leave(page)).toHaveCount(0)
  await fillInName(page)
  await expect(leave(page)).toHaveCount(0)
  await expect(strip(page)).toHaveCount(0)
})
