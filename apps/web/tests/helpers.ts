import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { CHECKS } from '../src/words'

/** 9:00 on Dec 24, 2026 (UTC). */
export const NINE_AM = Date.UTC(2026, 11, 24, 9)

/** Opens the app once with the network on, so it can be used without it, then turns the network off. */
export async function openOffline(page: Page, context: BrowserContext) {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await context.setOffline(true)
  await page.reload()
}

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
export const title = (page: Page) => page.getByRole('heading', { level: 1 })

export const SIGNS_TITLE = 'First, is any of this happening?'
export const FACTS_TITLE = 'What do you know? Skip anything you’re not sure of.'
export const SHOW_FIRST = 'Show the first check'

/** One of the answers to a question on the facts screen. */
export const answerTo = (page: Page, question: string, answer: string) =>
  page.getByRole('group', { name: question }).getByRole('button', { name: answer, exact: true })

/** What is picked for a question, or nothing. */
export const pickedFor = (page: Page, question: string) =>
  page.getByRole('group', { name: question }).getByRole('button', { pressed: true })

/** The less common questions are under Add more. */
export async function openAddMore(page: Page) {
  const more = page.locator('details.more')
  if (await more.getAttribute('open') === null) await page.getByText('Add more', { exact: true }).click()
  await expect(page.getByLabel('Temperature')).toBeVisible()
}

/** The one main button, on Welcome and on Home. */
export const UPSET = /^(A child is|They’re|.+ is) upset now$/
/** A check on offer. */
export const START = /^Start this (check|one): /
/** The button that opens what is normal for this person. */
export const ABOUT = /^About /
export const SHARE = /^Share with another caregiver/

/** Gives a new phone a record, so it shows Home. */
export async function fillInName(page: Page, name = 'Maya') {
  await button(page, 'Set up a child’s page first').click()
  await button(page, 'Fill this in').click()
  await page.getByLabel('First name or nickname').fill(name)
  await button(page, 'Done').click()
  await expect(title(page)).toHaveText(`About ${name}`)
  await button(page, 'Back').click()
  await expect(title(page)).toHaveText(`How is ${name} today?`)
  await expect(button(page, `${name} is upset now`)).toBeVisible()
}

/** Opens the page about this person, from Welcome, Home or the middle of a search. */
export async function openAbout(page: Page) {
  const about = button(page, ABOUT)
  const setUp = button(page, 'Set up a child’s page first')
  const more = page.getByText('More', { exact: true })
  await expect(about.or(setUp).or(more).first()).toBeVisible()
  if (await more.isVisible()) await openMore(page)
  await about.or(setUp).click()
  await expect(title(page)).toHaveText(ABOUT)
}

/** What isn't needed to do the check is under More. */
export async function openMore(page: Page) {
  const more = page.locator('details.more')
  if (await more.getAttribute('open') === null) await page.getByText('More', { exact: true }).click()
  await expect(button(page, 'Stop searching')).toBeVisible()
}

export const PAIN = 'Are they showing their own signs of pain?'

export interface Known { stool?: string; loud?: 'Yes' | 'No'; pain?: 'Yes' | 'No'; temperature?: string }

/** From Home, through the emergency signs and the short list of facts, to the first offer. */
export async function startEpisode(page: Page, known: Known = {}) {
  await button(page, UPSET).click()
  await expect(title(page)).toHaveText(SIGNS_TITLE)
  await button(page, 'None of these').click()
  await expect(title(page)).toHaveText(FACTS_TITLE)
  if (known.stool) await answerTo(page, 'Last poop', known.stool).click()
  if (known.pain) await answerTo(page, PAIN, known.pain).click()
  if (known.loud || known.temperature) await openAddMore(page)
  if (known.loud) await answerTo(page, 'Is it loud where they are?', known.loud).click()
  if (known.temperature) await page.getByLabel('Temperature').fill(known.temperature)
  await button(page, SHOW_FIRST).click()
  await expect(title(page)).not.toHaveText(FACTS_TITLE)
}

const byTitle = new Map(Object.values(CHECKS).map((check) => [check.title, check]))

/** What to do, and the short name it has in the trail. */
export interface Started { title: string; name: string }

export async function offered(start: Locator): Promise<Started> {
  const text = (await start.getAttribute('aria-label'))!.replace(START, '').trim()
  return byTitle.get(text)!
}

/** Starts the first check on offer, and returns what it is. */
export async function startCheck(page: Page): Promise<Started> {
  const start = button(page, START).first()
  const check = await offered(start)
  await start.click()
  await expect(button(page, 'Helped')).toBeVisible()
  await expect(title(page)).toHaveText(check.title)
  return check
}

/** The checks on offer, in order. */
export const allOffered = (page: Page) =>
  button(page, START).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))

/** All of it is on the screen, and the band isn't lying over it, once everything has stopped moving. */
export async function expectClearOfBand(page: Page, what: Locator) {
  await expect(what).toBeVisible()
  await page.evaluate(() => Promise.all(document.getAnimations().map((one) => one.finished)))
  const band = (await page.locator('.head').boundingBox())!
  const box = (await what.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(band.y + band.height - 1)
  await expect(what).toBeInViewport({ ratio: 0.99 })
}

export interface SavedEvent { id: string; clock: string; type: string; data: Record<string, unknown> }

/** Opens Maya's demo the way a stranger would. */
export async function openDemo(page: Page) {
  await page.goto('/')
  await button(page, 'Try it with Maya, a made-up child').click()
  await expect(title(page)).toHaveText('How is Maya today?')
}

export const DEMO = 'nextcheck-demo'

/** What is really stored on the phone, oldest first. */
export function savedEvents(page: Page, database = 'nextcheck'): Promise<SavedEvent[]> {
  return page.evaluate((name) => new Promise<SavedEvent[]>((resolve, reject) => {
    const opening = indexedDB.open(name)
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const all = opening.result.transaction('log').objectStore('log').index('clock').getAll()
      all.onerror = () => reject(all.error)
      all.onsuccess = () => { opening.result.close(); resolve(all.result) }
    }
  }), database)
}

/** Every table of a database, exactly as stored. */
export function everythingIn(page: Page, database = 'nextcheck'): Promise<string> {
  return page.evaluate((name) => new Promise<string>((resolve, reject) => {
    const opening = indexedDB.open(name)
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const tables = [...opening.result.objectStoreNames]
      const reading = opening.result.transaction(tables)
      const all = tables.map((table) => [table, reading.objectStore(table).getAll()] as const)
      reading.onerror = () => reject(reading.error)
      reading.oncomplete = () => {
        const version = opening.result.version
        opening.result.close()
        resolve(JSON.stringify([version, ...all.map(([table, { result }]) => [table, result])]))
      }
    }
  }), database)
}

export const typesOf = (events: SavedEvent[]) => events.map((event) => event.type)

/** Puts made-up events straight into this phone's record. Reload to see them. */
export function seed(page: Page, events: { type: string; data: object; at: number }[]): Promise<void> {
  return page.evaluate((all) => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('nextcheck')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const writing = opening.result.transaction(['phone', 'log'], 'readwrite')
      writing.onerror = () => reject(writing.error)
      writing.oncomplete = () => { opening.result.close(); resolve() }
      const reading = writing.objectStore('phone').get('me')
      reading.onsuccess = () => {
        const { circleId, deviceId } = reading.result
        all.forEach(({ type, data, at }, i) => {
          const clock = `${String(at).padStart(15, '0')}:${String(i).padStart(5, '0')}:${deviceId}`
          writing.objectStore('log').add({ id: crypto.randomUUID(), circleId, deviceId, clock, type, data })
        })
      }
    }
  }), events)
}
