import { expect, type BrowserContext, type Page } from '@playwright/test'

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

export interface Known { stool?: string; loud?: string; pain?: string; temperature?: string }

/** From Home, through the emergency signs and the short list of facts, to the first offer. */
export async function startEpisode(page: Page, known: Known = {}) {
  await button(page, 'Something’s wrong').click()
  await expect(title(page)).toHaveText('Is any of this happening now?')
  await button(page, 'None of these').click()
  await expect(title(page)).toHaveText('What do you know?')
  if (known.stool) await page.getByLabel('Last poop').selectOption(known.stool)
  if (known.loud) await page.getByLabel('Is it loud where they are?').selectOption(known.loud)
  if (known.pain) await page.getByLabel('Are they showing their own signs of pain?').selectOption(known.pain)
  if (known.temperature) await page.getByLabel('Temperature').fill(known.temperature)
  await button(page, 'Show the next check').click()
  await expect(title(page)).not.toHaveText('What do you know?')
}

/** Starts the first check on offer and returns its name. */
export async function startCheck(page: Page): Promise<string> {
  const start = button(page, /^Start: /).first()
  const name = (await start.textContent())!.replace('Start: ', '').trim()
  await start.click()
  await expect(button(page, 'Helped')).toBeVisible()
  await expect(title(page)).toHaveText(name)
  return name
}

export interface SavedEvent { id: string; clock: string; type: string; data: Record<string, unknown> }

/** What is really stored on the phone, oldest first. */
export function savedEvents(page: Page): Promise<SavedEvent[]> {
  return page.evaluate(() => new Promise<SavedEvent[]>((resolve, reject) => {
    const opening = indexedDB.open('nextcheck')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const all = opening.result.transaction('log').objectStore('log').index('clock').getAll()
      all.onerror = () => reject(all.error)
      all.onsuccess = () => { opening.result.close(); resolve(all.result) }
    }
  }))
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
