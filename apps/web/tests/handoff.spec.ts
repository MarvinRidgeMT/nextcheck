import { execFileSync } from 'node:child_process'
import { test as base, expect, type Browser, type Page } from '@playwright/test'
import { button, fillInName, openAbout, openMore, savedEvents, SHARE, START, startCheck, startEpisode, title, UPSET } from './helpers'

// Two phones are two browser contexts: they share nothing but the server.
// The server allows 10 joins a minute from one address, so keep joins in this file below that.

const SERVER_CALL = /\/(circles|invites|join|events|devices)(\?|\/|$)/
/** Made up, like everything here. */
const NAME = 'Maya Example'

const newPhone = async (browser: Browser): Promise<Page> => (await browser.newContext()).newPage()

const test = base.extend<{ a: Page; b: Page }>({
  a: async ({ browser }, use) => {
    const page = await newPhone(browser)
    await use(page)
    await page.context().close()
  },
  b: async ({ browser }, use) => {
    const page = await newPhone(browser)
    await use(page)
    await page.context().close()
  },
})

/** A phone needs a record to share, and in the middle of a search this is under More. */
async function openShare(page: Page) {
  await expect(title(page)).toBeVisible()
  if (await button(page, 'Set up a child’s page first').isVisible()) await fillInName(page)
  if (await page.locator('details.more').isVisible()) await openMore(page)
  await button(page, SHARE).click()
}

/** Makes an invite link on this phone, then goes back to where it was. */
async function invite(page: Page): Promise<string> {
  await openShare(page)
  await expect(page.getByRole('img', { name: 'Code to scan with the other phone' })).toBeVisible()
  const link = await page.getByLabel('Link').inputValue()
  await button(page, 'Done').click()
  return link
}

async function join(page: Page, link: string) {
  await page.goto(link)
  await expect(title(page)).toHaveText('Join this shared record?')
  expect(page.url()).not.toContain('#') // the key doesn't stay in the address bar
  await button(page, 'Join').click()
  await expect(title(page)).not.toHaveText('Join this shared record?')
}

const tried = (page: Page) => page.getByRole('list', { name: 'Already tried' })
const ids = async (page: Page) => (await savedEvents(page)).map((event) => event.id)

/** An episode on phone A with one check done and one started, and phone B joined to it. */
async function handOff(a: Page, b: Page) {
  await a.goto('/')
  await startEpisode(a)
  const done = await startCheck(a)
  await button(a, 'Didn’t help').click()
  const doing = await startCheck(a)
  await join(b, await invite(a))
  await expect(tried(b)).toContainText(done.name)
  return { done, doing }
}

test('a second phone joins by link, sees what was tried and gets a different check', async ({ a, b }) => {
  const { doing } = await handOff(a, b)
  await expect(button(b, new RegExp(`${START.source}${doing.title}$`))).toHaveCount(0)

  const other = await startCheck(b)
  expect(other.title).not.toBe(doing.title)
  await button(b, 'Didn’t help').click()
  await expect(tried(a)).toContainText(other.name, { timeout: 10_000 })
  await expect(title(a)).toHaveText(doing.title)

  // Someone who takes over can read what is normal for this person, filled in on the other phone.
  await openAbout(a)
  await button(a, 'Fill this in').click()
  await a.getByLabel('How do they show pain?').fill('Holds her ear')
  await button(a, 'Done').click()
  await openAbout(b)
  await expect(b.getByText('Holds her ear')).toBeVisible({ timeout: 10_000 })
})

test('two phones that were both offline end up the same', async ({ a, b }) => {
  await handOff(a, b)
  await Promise.all([a.context().setOffline(true), b.context().setOffline(true)])
  await button(a, 'Didn’t help').click()
  await startCheck(b)
  await button(b, 'Couldn’t try').click()
  await expect(tried(a).getByRole('listitem')).toHaveCount(2)
  await expect(tried(b).getByRole('listitem')).toHaveCount(2)
  expect(await ids(a)).not.toEqual(await ids(b))

  await Promise.all([a.context().setOffline(false), b.context().setOffline(false)])
  for (const phone of [a, b]) await expect(tried(phone).getByRole('listitem')).toHaveCount(3, { timeout: 10_000 })
  expect(await savedEvents(a)).toEqual(await savedEvents(b))
  const names = (page: Page) => tried(page).locator('strong').allTextContents()
  expect(await names(a)).toEqual(await names(b))
})

test('syncs within 10 seconds when the live connection is blocked', async ({ a, b }) => {
  for (const phone of [a, b]) await phone.context().routeWebSocket(/\/live$/, (socket) => socket.close())
  const { doing } = await handOff(a, b)
  await button(a, 'Didn’t help').click()
  await expect(tried(b)).toContainText(doing.name, { timeout: 10_000 })
  await openMore(b)
  await expect(b.getByText('Sharing is on.')).toBeVisible()

  // Events that arrive damaged can't be shown, so the app must not claim to be up to date.
  await b.route('**/events?after=*', async (route) => {
    const response = await route.fetch()
    const page = await response.json()
    const damaged = page.events.map((event: { body: string }) => ({ ...event, body: event.body.replace(/^..../, 'AAAA') }))
    await route.fulfill({ response, json: { ...page, events: damaged } })
  })
  await startCheck(a)
  await expect(b.getByText(/couldn’t be read/)).toBeVisible({ timeout: 10_000 })
  await b.unroute('**/events?after=*')
  await b.reload()
  await expect(b.getByText(/couldn’t be read/)).toBeVisible()
})

test('the live connection alone is enough to bring news', async ({ a, b }) => {
  // With no repeating timers, the 5 second check can't be what brings it.
  await b.addInitScript(() => { window.setInterval = (() => 0) as unknown as typeof setInterval })
  const { doing } = await handOff(a, b)
  await button(a, 'Didn’t help').click()
  await expect(tried(b)).toContainText(doing.name, { timeout: 10_000 })
})

test('the server never gets the name or the key, and the other phone can read the name', async ({ a, b }) => {
  const sent: string[] = []
  for (const phone of [a, b]) {
    phone.on('request', (request) =>
      sent.push(request.url() + JSON.stringify(request.headers()) + (request.postData() ?? '')))
    phone.on('websocket', (socket) => socket.on('framesent', ({ payload }) => sent.push(socket.url() + payload)))
  }
  await a.goto('/manifest.webmanifest')
  await saveAsFirstVersion(a)
  await a.goto('/')
  const link = await invite(a)
  await join(b, link)
  await expect.poll(async () => (await savedEvents(b)).map((event) => event.data)).toEqual([{ field: 'name', value: NAME }])
  await expect.poll(() => sent.filter((text) => text.includes('/live')).length).toBeGreaterThan(1)

  const key = link.split('.').at(-1)!
  const keyBytes = Buffer.from(key, 'base64url')
  const everything = sent.join('\n')
  expect(everything).toContain('Bearer ') // headers are in there too
  for (const secret of [NAME, encodeURIComponent(NAME), key, keyBytes.toString('base64'), keyBytes.toString('hex')]) expect(everything).not.toContain(secret)
  const sealed = [...everything.matchAll(/"body":"([^"]+)"/g)].map((match) => Buffer.from(match[1]!, 'base64'))
  for (const body of sealed) expect(body.includes(NAME) || body.includes(keyBytes)).toBe(false)

  test.skip(Boolean(process.env.E2E_URL), 'The live database can’t be read from here')
  const database = execFileSync('pg_dump', ['--data-only', databaseUrl()], { maxBuffer: 2 ** 28 }).toString()
  expect(database).toContain(sealed[0]!.toString('hex')) // so a search for bytes does look in the right place
  for (const secret of [Buffer.from(NAME), Buffer.from(key), keyBytes]) expect(database).not.toContain(secret.toString('hex'))
  for (const secret of [NAME, key]) expect(database).not.toContain(secret)
})

test('a link works once, and a phone’s own record is kept apart', async ({ a, b, browser }) => {
  await b.goto('/')
  await startEpisode(b)
  // More events than the record it will join, so the app can't mistake the new one for old news.
  for (let n = 0; n < 3; n++) {
    await startCheck(b)
    await button(b, 'Didn’t help').click()
    await expect(tried(b).getByRole('listitem')).toHaveCount(n + 1)
  }
  const own = await ids(b)
  await a.goto('/')
  await startEpisode(a)
  const check = await startCheck(a)
  await button(a, 'Didn’t help').click()
  const link = await invite(a)

  await b.goto(link)
  await expect(b.getByText(/This phone already has a record/)).toBeVisible()
  await button(b, 'Join').click()
  await expect(tried(b).getByRole('listitem')).toHaveCount(1)
  await expect(tried(b)).toContainText(check.name)
  expect(await ids(b)).toEqual(expect.arrayContaining(own))
  const third = await startCheck(b)
  await button(b, 'Didn’t help').click()
  await expect(tried(a)).toContainText(third.name, { timeout: 10_000 })
  expect((await ids(a)).filter((id) => own.includes(id))).toEqual([])

  const c = await newPhone(browser)
  await c.goto(link)
  await button(c, 'Join').click()
  await expect(c.getByRole('alert')).toContainText('This link no longer works')
  await button(c, 'Not now').click()
  await expect(button(c, UPSET)).toBeVisible()
  await c.context().close()
})

test('two searches started offline become one, and an emergency sign shows on both phones', async ({ a, b }) => {
  const phones = [a, b]
  const goOffline = (isOffline: boolean) => Promise.all(phones.map((phone) => phone.context().setOffline(isOffline)))
  const same = () => expect.poll(async () => JSON.stringify(await savedEvents(a)) === JSON.stringify(await savedEvents(b)), { timeout: 10_000 }).toBe(true)
  await a.goto('/')
  await join(b, await invite(a))

  await goOffline(true)
  await startEpisode(a)
  const doing = await startCheck(a)
  await startEpisode(b)
  await startCheck(b)
  await button(b, 'Couldn’t try').click()
  await goOffline(false)
  await expect(tried(a).getByRole('listitem')).toHaveCount(1, { timeout: 10_000 })
  await expect(title(a)).toHaveText(doing.title)
  await button(a, 'Didn’t help').click()
  await expect(button(a, START).first()).toBeVisible()
  await expect(tried(b).getByRole('listitem')).toHaveCount(2, { timeout: 10_000 })

  // Phone A picks a sign by mistake and takes it back, while phone B, still offline, picks one for real.
  await goOffline(true)
  for (const phone of phones) {
    await button(phone, 'Get help').click()
    await button(phone, 'Check the emergency signs again').click()
    await phone.locator('.signs button').first().click()
    await expect(button(phone, 'They have help now')).toBeVisible()
  }
  await button(a, 'I picked that by mistake').click()
  await expect(title(a)).toHaveText('Is any of this happening now?')
  await goOffline(false)
  await expect(title(a)).toHaveText('Get help', { timeout: 10_000 })
  await same()
  await button(a, 'They have help now').click()
  for (const phone of phones) {
    await expect.poll(async () => (await savedEvents(phone)).at(-1)?.data.reason, { timeout: 10_000 }).toBe('gotHelp')
    // Phone B was still on Get help. It must not stay there and end the next search by accident.
    await expect(button(phone, 'They have help now')).toHaveCount(0)
  }
  await a.reload()
  await expect(button(a, UPSET)).toBeVisible()
  await expect(button(b, UPSET)).toBeVisible()

  // Both signs are on both screens before phone A takes its own one back. The second time, it is the same sign.
  for (const signOnB of [1, 0]) {
    await goOffline(true)
    for (const [phone, sign] of [[a, 0], [b, signOnB]] as const) {
      await button(phone, UPSET).click()
      await phone.locator('.signs button').nth(sign).click()
      await expect(button(phone, 'They have help now')).toBeVisible()
    }
    await goOffline(false)
    await same()
    await expect(a.getByText('picked on another phone')).toHaveCount(0)
    await button(a, 'I picked that by mistake').click()
    // Phone A has to say whose sign is left, or a second tap would cancel phone B's emergency.
    await expect(a.getByText('picked on another phone')).toBeVisible()
    await expect(button(a, 'I picked that by mistake')).toHaveCount(0)
    await expect.poll(async () => (await savedEvents(b)).at(-1)?.data.reason, { timeout: 10_000 }).toBe('mistake')
    await expect(b.getByText('picked on another phone')).toHaveCount(0)
    await button(b, 'They have help now').click()
    await expect(button(b, UPSET)).toBeVisible()
    // After "by mistake", phone A is asked the signs again.
    await expect(title(a)).toHaveText('Is any of this happening now?', { timeout: 10_000 })
    await a.reload()
    await expect(button(a, UPSET)).toBeVisible()
  }
})

test('joining keeps Get help open, loses nothing unsent, and keeps facts typed in meanwhile', async ({ a, b }) => {
  await a.goto('/')
  const link = await invite(a)

  await test.step('a phone that shares another record sends what is left first', async () => {
    await b.route('**/events', (route) => route.abort())
    await b.goto('/')
    await startEpisode(b)
    await invite(b)
    await b.goto(link)
    await expect(b.getByText(/already shares another record/)).toBeVisible()
    await button(b, 'Join').click()
    await expect(b.getByRole('alert')).toContainText('Couldn’t join')
    await b.unroute('**/events')
  })

  await test.step('Get help cancels a join, so a sign can’t end up in the wrong record', async () => {
    let answerJoin = () => {}
    const held = new Promise<void>((resolve) => { answerJoin = resolve })
    await b.route('**/join', async (route) => { await held; await route.fulfill({ status: 201, json: { token: 'late' } }) })
    await button(b, 'Join').click()
    await button(b, 'Get help').click()
    const answered = b.waitForResponse('**/join')
    answerJoin()
    await answered
    await button(b, 'Check the emergency signs again').click()
    await button(b, 'None of these').click()
    await expect(title(b)).toHaveText('Join this shared record?')
    await b.unroute('**/join')
  })

  await test.step('joining finishes even if the first fetch hangs', async () => {
    await b.route('**/events?after=*', () => {})
    await button(b, 'Join').click()
    await expect(button(b, 'They’re upset now')).toBeVisible({ timeout: 9_000 }) // not Welcome
    await b.unroute('**/events?after=*')
    await b.reload()
  })

  await test.step('pain signs are kept when the other phone starts first', async () => {
    await button(a, UPSET).click()
    await button(a, 'None of these').click()
    await a.getByLabel('Are they showing their own signs of pain?').selectOption('yes')
    await startEpisode(b)
    await expect.poll(async () => (await savedEvents(a)).some(({ type }) => type === 'episodeStarted'), { timeout: 10_000 }).toBe(true)
    await button(a, 'Show the next check').click()
    await expect(button(a, START).first()).toBeVisible()
    expect((await savedEvents(a)).filter((event) => event.data.painSigns === true)).toHaveLength(1)
    expect(['Ears', 'Teeth and mouth', 'Fever or feeling ill']).toContain((await startCheck(a)).name)
  })
})

test('an old tab from the first version can’t write to the record any more', async ({ a }) => {
  await a.goto('/manifest.webmanifest')
  await saveAsFirstVersion(a)
  await a.goto('/')
  await expect(button(a, UPSET)).toBeVisible()
  const stores = await a.evaluate(() => new Promise<string[]>((resolve) => {
    const opening = indexedDB.open('nextcheck')
    opening.onsuccess = () => { resolve([...opening.result.objectStoreNames]); opening.result.close() }
  }))
  expect(stores.filter((name) => ['events', 'settings'].includes(name))).toEqual([])
  expect((await savedEvents(a)).map((event) => event.data)).toEqual([{ field: 'name', value: NAME }])
})

test('an invite link works on the first tap on a phone that still has the first version', async ({ a, b }) => {
  await a.goto('/')
  const link = await invite(a)
  // A page of the first version: it doesn't know what an invite is, and only the offline script can replace it.
  await b.goto(`/manifest.webmanifest${new URL(link).hash}`)
  await saveAsFirstVersion(b)
  await b.evaluate(() => { navigator.serviceWorker.register('/sw.js') })
  await expect(title(b)).toHaveText('Join this shared record?', { timeout: 15_000 })
  expect(b.url()).not.toContain('#')

  // Phone A never had the first version, so its page is left alone.
  await a.evaluate(async () => { await navigator.serviceWorker.ready })
  expect(new URL(a.url()).search).toBe('')
})

test('one phone alone never contacts the server, and sharing without internet says so', async ({ a }) => {
  const calls: string[] = []
  a.on('websocket', (socket) => calls.push(socket.url()))
  a.on('request', (request) => { if (SERVER_CALL.test(request.url())) calls.push(request.url()) })
  await a.goto('/')
  await startEpisode(a)
  await startCheck(a)
  await button(a, 'Didn’t help').click()
  await expect(tried(a)).toBeVisible()
  expect(calls).toEqual([])

  await a.context().setOffline(true)
  await openShare(a)
  await expect(a.getByRole('alert')).toContainText('needs the internet')
  await a.context().setOffline(false)
  await button(a, 'Try again').click()
  await expect(a.getByLabel('Link')).toBeVisible()
})

const databaseUrl = () => process.env.E2E_DATABASE_URL ?? 'postgresql://localhost/nextcheck_e2e'

/** Leaves the phone as the first live version did (database version 1), with a made-up name saved. */
function saveAsFirstVersion(page: Page): Promise<void> {
  return page.evaluate((name) => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('nextcheck', 10) // Dexie counts its version 1 as 10
    opening.onerror = () => reject(opening.error)
    opening.onupgradeneeded = () => {
      const [deviceId, circleId] = [crypto.randomUUID(), crypto.randomUUID()]
      const events = opening.result.createObjectStore('events', { keyPath: 'id' })
      events.createIndex('clock', 'clock')
      events.add({
        id: crypto.randomUUID(), circleId, deviceId, type: 'profileSet', data: { field: 'name', value: name },
        clock: `${String(Date.now()).padStart(15, '0')}:00000:${deviceId}`,
      })
      opening.result.createObjectStore('settings', { keyPath: 'key' })
        .add({ key: 'me', deviceId, circleId, clockOffset: 0 })
    }
    opening.onsuccess = () => { opening.result.close(); resolve() }
  }), NAME)
}

test('what is being typed is kept when sharing starts meanwhile', async ({ a }) => {
  await a.route('**/circles', async (route) => {
    await new Promise((done) => setTimeout(done, 2500))
    await route.continue()
  })
  await a.goto('/')
  await openShare(a)
  await button(a, 'Done').click()
  await openAbout(a)
  await button(a, 'Change').click()
  const pain = a.getByLabel('How do they show pain?')
  const shared = a.waitForResponse('**/circles')
  await pain.pressSequentially('Holds her ear and rocks')
  await shared
  await a.waitForTimeout(500) // for the record to move
  await expect(pain).toHaveValue('Holds her ear and rocks')
  await button(a, 'Done').click()
  await expect(a.getByText('Holds her ear and rocks')).toBeVisible()
})
