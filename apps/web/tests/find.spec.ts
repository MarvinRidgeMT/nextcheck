import { expect, test, type Page } from '@playwright/test'
import {
  allOffered, button, expectClearOfBand, NINE_AM, offered, openMore, openOffline, savedEvents, START, startCheck, startEpisode, title, typesOf, UPSET,
} from './helpers'

test.beforeEach(({ context }) => context.clock.install({ time: NINE_AM }))

test('a full episode works with the network off', async ({ page, context }) => {
  await openOffline(page, context)
  await startEpisode(page, { loud: 'yes' })
  await expect(page.getByText('It is loud where they are.')).toBeVisible()

  const first = await startCheck(page)
  expect(first).toMatchObject({ title: 'Move somewhere quiet and dim', name: 'Too loud or too bright' })
  await button(page, 'Didn’t help').click()

  // A pain check comes within the first two.
  const second = await startCheck(page)
  expect(['Ears', 'Teeth and mouth', 'Fever or feeling ill']).toContain(second.name)
  const tried = page.getByRole('list', { name: 'Already tried' })
  await expect(tried).toContainText(first.name)
  await button(page, 'Couldn’t try').click()
  await expect(tried).toContainText(second.name)

  await startCheck(page)
  await button(page, 'Helped').click()
  await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
  await context.clock.fastForward('10:00')
  await button(page, 'Yes, still calm').click()
  await expect(button(page, UPSET)).toBeVisible()

  expect(typesOf(await savedEvents(page))).toEqual([
    'episodeStarted', 'redFlagAnswered',
    'checkClaimed', 'checkResult', 'checkClaimed', 'checkResult', 'checkClaimed', 'checkResult',
    'calmConfirmed', 'episodeEnded',
  ])
})

test('unknown facts are saved as missing, not as "no"', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page)
  const [started] = await savedEvents(page)
  expect(started!.data).toMatchObject({ facts: {}, painSigns: false })
})

test('a pain check comes first when their own pain signs are showing', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page, { pain: 'yes', loud: 'yes' })
  expect(['Ears', 'Teeth and mouth', 'Fever or feeling ill']).toContain((await startCheck(page)).name)
})

test('a temperature that cannot be right is questioned, not saved', async ({ page }) => {
  await page.goto('/')
  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await page.getByLabel('Temperature').fill('986')
  await button(page, 'Show the next check').click()
  await expect(page.getByText(/That doesn’t look like a temperature/)).toBeVisible()
  expect(await savedEvents(page)).toEqual([])
  await page.getByLabel('Temperature').fill('98.6')
  await button(page, 'Show the next check').click()
  await expect(button(page, START).first()).toBeVisible()
})

test.describe('closing the app mid-episode', () => {
  async function reopen(page: Page) {
    const context = page.context()
    await page.close()
    const next = await context.newPage()
    await next.goto('/')
    return next
  }

  test('returns to the same check, even after its 5 minutes have run out', async ({ page, context }) => {
    await page.goto('/')
    await startEpisode(page, { stool: '4' })
    await startCheck(page)
    await button(page, 'Didn’t help').click()

    // Pick the second option of a close call, which the engine alone would not return to.
    const second = button(page, START).nth(1)
    const check = await offered(second)
    await second.click()
    await expect(title(page)).toHaveText(check.title)
    const why = await page.getByRole('list', { name: 'Why this one' }).textContent()

    const reopened = await reopen(page)
    await expect(title(reopened)).toHaveText(check.title)
    await expect(reopened.getByRole('list', { name: 'Why this one' })).toHaveText(why!)

    await context.clock.fastForward('08:00')
    const later = await reopen(reopened)
    await expect(title(later)).toHaveText(check.title)
    await button(later, 'Didn’t help').click()
    await expect(later.getByRole('list', { name: 'Already tried' })).toContainText(check.name)
  })

  test('returns to the same offer', async ({ page }) => {
    await page.goto('/')
    await startEpisode(page)
    const before = await allOffered(page)
    expect(before.length).toBeGreaterThan(0)
    const reopened = await reopen(page)
    await expect.poll(() => allOffered(reopened)).toEqual(before)
  })

  test('returns to Get help after an emergency sign', async ({ page }) => {
    await page.goto('/')
    await button(page, UPSET).click()
    await button(page, 'Choking').click()
    await expect(title(page)).toHaveText('Get help')
    await expect.poll(async () => typesOf(await savedEvents(page))).toEqual(['episodeStarted', 'redFlagAnswered'])
    await expect(title(await reopen(page))).toHaveText('Get help')
  })
})

test.describe('an emergency sign', () => {
  test('goes straight to Get help, with no check on offer', async ({ page }) => {
    await page.goto('/')
    await button(page, UPSET).click()
    await expect(page.getByRole('link', { name: /MedlinePlus/ }))
      .toHaveAttribute('href', 'https://medlineplus.gov/ency/patientinstructions/000594.htm')
    await button(page, 'Choking').click()
    await expect(title(page)).toHaveText('Get help')
    await expect(page.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
    await expect(button(page, START)).toHaveCount(0)
    await expect(button(page, 'Back to the checks')).toHaveCount(0)
  })

  test('picked by mistake asks the question again', async ({ page }) => {
    await page.goto('/')
    await button(page, UPSET).click()
    await button(page, 'Choking').click()
    await button(page, 'I picked that by mistake').click()
    await expect(title(page)).toHaveText('Is any of this happening now?')
    await button(page, 'None of these').click()
    await expect(title(page)).toHaveText('What do you know?')
  })

  test('can be reported in the middle of a check', async ({ page }) => {
    await page.goto('/')
    await startEpisode(page)
    await startCheck(page)
    await button(page, 'Get help').click()
    await button(page, 'Check the emergency signs again').click()
    await button(page, 'Hard to breathe').click()
    await expect(title(page)).toHaveText('Get help')
    await expect(button(page, 'Back to the checks')).toHaveCount(0)
  })

  test('still opens Get help when the phone cannot save', async ({ page }) => {
    await page.goto('/')
    await expect(button(page, UPSET)).toBeVisible()
    await breakSaving(page)
    await button(page, UPSET).click()
    await button(page, 'Choking').click()
    await expect(title(page)).toHaveText('Get help')
    await expect(page.getByRole('link', { name: 'Call 911' })).toBeVisible()
  })
})

test.describe('answers that need two events are saved together or not at all', () => {
  test('an emergency sign stays on Get help when only the first could be saved', async ({ page }) => {
    await page.goto('/')
    await button(page, UPSET).click()
    await breakSaving(page, 1)
    await button(page, 'Choking').click()
    await expect(page.getByRole('alert')).toContainText('couldn’t save')
    await expect(title(page)).toHaveText('Get help')
    expect(await savedEvents(page)).toEqual([])
  })

  test('an emergency sign never flashes back to the question', async ({ page }) => {
    await page.goto('/')
    await button(page, UPSET).click()
    const titles = await watchTitles(page)
    await button(page, 'Choking').click()
    await expect.poll(async () => (await savedEvents(page)).length).toBe(2)
    await expect(button(page, 'They have help now')).toBeEnabled()
    expect(await titles()).toEqual(['Get help'])
  })

  test('the facts never flash back to the emergency signs', async ({ page }) => {
    await page.goto('/')
    await button(page, UPSET).click()
    await button(page, 'None of these').click()
    const titles = await watchTitles(page)
    await button(page, 'Show the next check').click()
    await expect(button(page, START).first()).toBeEnabled()
    expect(await titles()).not.toContain('Is any of this happening now?')
  })

  test('"Yes, still calm" keeps asking, and offers no check, when only the first could be saved', async ({ page, context }) => {
    await page.goto('/')
    await startEpisode(page)
    await startCheck(page)
    await button(page, 'Helped').click()
    await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
    await context.clock.fastForward('10:10')
    const before = (await savedEvents(page)).length
    await breakSaving(page, 1)
    await button(page, 'Yes, still calm').click()
    await expect(page.getByRole('alert')).toContainText('couldn’t save')
    await expect(title(page)).toHaveText('Still calm?')
    expect(await savedEvents(page)).toHaveLength(before)
  })
})

test('an emergency sign stays on Get help when the episode came from elsewhere and the phone cannot save', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page)
  // Leave only the start of the episode, as if the answer to the signs had not arrived yet.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const opening = indexedDB.open('nextcheck')
    opening.onsuccess = () => {
      const changing = opening.result.transaction('log', 'readwrite')
      const events = changing.objectStore('log')
      events.index('clock').openCursor(null, 'prev').onsuccess = (found) => {
        (found.target as IDBRequest<IDBCursorWithValue>).result.delete()
      }
      changing.oncomplete = () => { opening.result.close(); resolve() }
    }
  }))
  await page.reload()
  await expect(title(page)).toHaveText('Is any of this happening now?')
  await breakSaving(page)
  await button(page, 'Choking').click()
  await expect(page.getByRole('alert')).toContainText('couldn’t save')
  await expect(title(page)).toHaveText('Get help')
})

test('says that a mistaken sign starts the search over, only when there is something to lose', async ({ page }) => {
  await page.goto('/')
  await button(page, UPSET).click()
  await button(page, 'Choking').click()
  await expect(button(page, 'I picked that by mistake')).toBeEnabled()
  await expect(page.getByText(/starts the search over/)).toHaveCount(0)
  await button(page, 'I picked that by mistake').click()
  await button(page, 'None of these').click()
  await button(page, 'Show the next check').click()
  await startCheck(page)
  await button(page, 'Didn’t help').click()
  await button(page, 'Get help').click()
  await button(page, 'Check the emergency signs again').click()
  await button(page, 'Choking').click()
  await expect(page.getByText(/starts the search over/)).toBeVisible()
})

test.describe('"Helped"', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await startEpisode(page, { loud: 'yes' })
    await startCheck(page)
    await button(page, 'Helped').click()
    await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
  })

  test('asks "Still calm?" after 10 minutes, not before', async ({ page, context }) => {
    await context.clock.fastForward('09:30')
    await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
    await context.clock.fastForward('00:40')
    await expect(title(page)).toHaveText('Still calm?')
  })

  test('answered "No" goes back to searching', async ({ page, context }) => {
    await context.clock.fastForward('10:10')
    await button(page, 'No, upset again').click()
    await expect(button(page, START).first()).toBeVisible()
    await expect(page.getByRole('list', { name: 'Already tried' })).toContainText('Helped, but didn’t last')
  })

  test('can be taken back at once if they are upset again', async ({ page }) => {
    await button(page, 'They’re upset again').click()
    await expect(button(page, START).first()).toBeVisible()
  })

  test('is still asked when the phone clock is put back while the app is open', async ({ page, context }) => {
    await context.clock.setSystemTime(NINE_AM - 3 * 3_600_000)
    await context.clock.fastForward('00:10')
    await context.clock.fastForward('10:10')
    await expect(title(page)).toHaveText('Still calm?')
  })

  test('is still asked on time when the phone clock is put back', async ({ page, context }) => {
    await context.clock.setSystemTime(NINE_AM - 3 * 3_600_000)
    await page.reload()
    await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
    await context.clock.fastForward('05:00')
    await page.reload() // the time that has passed must survive a reload
    await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
    await context.clock.fastForward('05:10')
    await expect(title(page)).toHaveText('Still calm?')
  })
})

test('the family plan banner comes up at 30 minutes and the search stays open', async ({ page, context }) => {
  await page.goto('/')
  await startEpisode(page)
  await startCheck(page)
  await expect(page.getByText('It has been 30 minutes.')).toHaveCount(0)
  await context.clock.fastForward('30:10')
  await expect(page.getByText('It has been 30 minutes.')).toBeVisible()
  await button(page, 'See the family’s plan').click()
  await expect(title(page)).toHaveText('Get help')
  await button(page, 'Back to the checks').click()
  await expect(button(page, 'Didn’t help')).toBeVisible()
})

test('the family plan banner is in sight above the check, however much has been tried', async ({ page, context }) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await startEpisode(page)
  for (let i = 0; i < 5; i++) {
    await startCheck(page)
    await button(page, 'Couldn’t try').click()
  }
  await startCheck(page)
  await context.clock.fastForward('30:10') // comes up while the check is on the screen
  await expectClearOfBand(page, page.locator('.banner'))
  await expect(page.locator('.banner')).toContainText('It’s time to get help')
  await page.reload()
  await expectClearOfBand(page, page.locator('.banner'))
})

test('the family plan banner is in sight when there is no check left', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await startEpisode(page)
  const none = page.getByRole('heading', { name: 'No check to suggest right now' })
  while (await none.isHidden()) {
    await startCheck(page)
    await button(page, 'Couldn’t try').click()
    await expect(button(page, START).first().or(none)).toBeVisible()
  }
  await expect(page.getByText('Every check has been tried')).toBeVisible()
  await expectClearOfBand(page, page.locator('.banner'))
})

test('on a small phone, two options come in under what was just tried', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await startEpisode(page, { stool: '4' })
  let seen = 0
  for (let i = 0; i < 4; i++) {
    await startCheck(page)
    await button(page, 'Couldn’t try').click()
    await expect(button(page, START).first()).toBeVisible()
    if (await title(page).textContent() !== 'Two good options') continue
    seen++
    await expectClearOfBand(page, page.getByRole('list', { name: 'Already tried' }).getByRole('listitem').last())
  }
  expect(seen).toBeGreaterThan(0)
})

test('what was picked on the facts screen is kept when a search has started meanwhile', async ({ page, context }) => {
  await page.goto('/')
  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await page.getByLabel('Last poop').selectOption('4')
  const other = await context.newPage()
  await other.goto('/')
  await startEpisode(other)
  await expect.poll(async () => typesOf(await savedEvents(page))).toContain('redFlagAnswered')
  await button(page, 'Get help').click()
  await button(page, 'Check the emergency signs again').click()
  await button(page, 'None of these').click()
  await expect(page.getByLabel('Last poop')).toHaveValue('4')
  await button(page, 'Show the next check').click()
  await expect(button(page, START).first()).toBeVisible()
  expect((await savedEvents(page)).at(-2)).toMatchObject({ type: 'episodeStarted', data: { facts: { daysSinceStool: 4 } } })
})

for (const [how, leave] of Object.entries({
  'cancelling at the signs': async (page: Page) => { await button(page, 'Go back').click() },
  'an emergency': async (page: Page) => {
    await button(page, 'Choking').click()
    await button(page, 'They have help now').click()
  },
})) test(`what was picked on the facts screen is not used for a later upset, after ${how}`, async ({ page, context }) => {
  await page.goto('/')
  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await page.getByLabel('Last poop').selectOption('4')
  await button(page, 'Get help').click()
  await button(page, 'Check the emergency signs again').click()
  await leave(page)
  await expect(button(page, UPSET)).toBeVisible()

  const other = await context.newPage()
  await other.goto('/')
  await startEpisode(other)
  await expect(button(page, START).first()).toBeVisible()
  await button(page, 'Get help').click()
  await button(page, 'Check the emergency signs again').click()
  await button(page, 'None of these').click()
  await expect(button(page, START).first()).toBeVisible()
  expect(JSON.stringify(await savedEvents(page))).not.toContain('daysSinceStool')
})

test('Get help stays open when an answer is still being saved', async ({ page }) => {
  await page.goto('/')
  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await expect(title(page)).toHaveText('What do you know?')
  await page.evaluate(() => {
    const press = (name: string) => [...document.querySelectorAll('button')].find((one) => one.textContent === name)!.click()
    press('Show the next check')
    press('Get help')
  })
  await expect.poll(async () => typesOf(await savedEvents(page))).toContain('redFlagAnswered')
  await expect(button(page, 'Back to the checks')).toBeVisible()
  await expect(title(page)).toHaveText('Get help')
  await button(page, 'Back to the checks').click()
  await expect(button(page, START).first()).toBeVisible()
})

test('an episode can be stopped, after asking once', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page)
  await openMore(page)
  await button(page, 'Stop searching').click()
  await button(page, 'Keep going').click()
  await expect(button(page, START).first()).toBeVisible()
  await button(page, 'Stop searching').click()
  await button(page, 'Yes, stop').click()
  await expect(button(page, 'They’re upset now')).toBeVisible() // Home, not Welcome: there is a record now
})

test.describe('an episode left open for hours', () => {
  test.beforeEach(async ({ page, context }) => {
    await page.goto('/')
    await startEpisode(page)
    await startCheck(page)
    await button(page, 'Didn’t help').click()
    await expect(button(page, START).first()).toBeVisible()
    await context.clock.fastForward('10:00:00')
    await page.reload()
    await expect(title(page)).toHaveText('Is this a new upset?')
  })

  test('starts again from the emergency signs when it is a new upset', async ({ page }) => {
    await button(page, 'Yes, start again').click()
    await expect(title(page)).toHaveText('Is any of this happening now?')
    await button(page, 'None of these').click()
    await button(page, 'Show the next check').click()
    await expect(button(page, START).first()).toBeVisible()
    await expect(page.getByRole('list', { name: 'Already tried' })).toHaveCount(0)
  })

  test('asks the emergency signs again before carrying on with the same one', async ({ page }) => {
    await button(page, 'No, it’s the same one').click()
    await expect(title(page)).toHaveText('Is any of this happening now?')
    await button(page, 'None of these').click()
    await expect(button(page, START).first()).toBeVisible()
    await expect(page.getByRole('list', { name: 'Already tried' })).toBeVisible()
  })
})

test('Get help goes back to the emergency signs, so they can’t be skipped, and keeps the facts', async ({ page, context }) => {
  await page.goto('/')
  await startEpisode(page)
  await context.clock.fastForward('10:00:00')
  await button(page, 'No, it’s the same one').click()
  await button(page, 'Get help').click()
  await button(page, 'Back').click()
  await expect(title(page)).toHaveText('Is any of this happening now?')
  await button(page, 'None of these').click()
  await openMore(page)
  await button(page, 'Stop searching').click()
  await button(page, 'Yes, stop').click()

  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await page.getByLabel('Last poop').selectOption('4')
  await button(page, 'Get help').click()
  await button(page, 'Back').click()
  await expect(title(page)).toHaveText('What do you know?')
  await expect(page.getByLabel('Last poop')).toHaveValue('4')
  await button(page, 'Show the next check').click()
  await expect(page.getByText('No stool logged for 4 days.')).toBeVisible()
  await openMore(page)
  await button(page, 'Stop searching').click()
  await button(page, 'Yes, stop').click()
  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await expect(page.getByLabel('Last poop')).toHaveValue('') // last time's answers aren't about now
})

test('a tried check joins the trail above the next one, oldest first', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page)
  const names: string[] = []
  for (const answer of ['Didn’t help', 'Couldn’t try', 'Didn’t help']) {
    names.push((await startCheck(page)).name)
    await button(page, answer).click()
    const tried = page.getByRole('list', { name: 'Already tried' })
    await expect(tried.locator('strong')).toHaveText(names)
    await expect(tried.getByRole('listitem').last()).toContainText(answer)
    await expect(tried.getByRole('listitem').last()).toBeInViewport({ ratio: 0.9 })
    await expect(title(page)).toBeInViewport({ ratio: 1 })
    await expect(button(page, START).first()).toBeInViewport({ ratio: 1 })
  }
})

test('a double tap on "A child is upset now" does not pick the sign that appears under the finger', async ({ page }) => {
  await page.goto('/')
  const box = (await button(page, UPSET).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.touchscreen.tap(x, y)
  await page.touchscreen.tap(x, y)
  await expect(title(page)).toHaveText('Is any of this happening now?')
  await page.waitForTimeout(200) // a wrongly picked sign would have opened Get help by now
  await expect(title(page)).toHaveText('Is any of this happening now?')
  expect(await savedEvents(page)).toEqual([])
})

test('a double tap records one answer', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page)
  await startCheck(page)
  await button(page, 'Didn’t help').evaluate((element: HTMLElement) => { element.click(); element.click() })
  await expect(button(page, START).first()).toBeVisible()
  expect(typesOf(await savedEvents(page)).filter((type) => type === 'checkResult')).toHaveLength(1)
})

test('says so when an answer could not be saved, and stays on the same check', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 }) // short enough to scroll
  await page.goto('/')
  await startEpisode(page)
  const check = await startCheck(page)
  await breakSaving(page)
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await button(page, 'Didn’t help').click()
  await expect(page.getByRole('alert')).toContainText('couldn’t save')
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 })
  await expect(title(page)).toHaveText(check.title)
  await expect(button(page, 'Didn’t help')).toBeEnabled()
})

test('a second tab on the same phone shows the same check', async ({ page, context }) => {
  await page.goto('/')
  const other = await context.newPage()
  await other.goto('/')
  await startEpisode(page)
  const check = await startCheck(page)
  await expect(title(other)).toHaveText(check.title)
})

test('asks the browser to keep the data', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.storage.persist = async () => { document.documentElement.dataset.asked = 'yes'; return true }
  })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-asked', 'yes')
})

/** After this, `working` more events can be saved, then the phone is full. */
function breakSaving(page: Page, working = 0) {
  return page.evaluate((left) => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...event) {
      if (left-- > 0) return add.apply(this, event)
      throw new DOMException('The phone is full', 'QuotaExceededError')
    }
  }, working)
}

/** Every title shown from now on, even for a moment. */
async function watchTitles(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seenTitles: seen })
    new MutationObserver(() => {
      const now = document.querySelector('h1')?.textContent ?? ''
      if (seen.at(-1) !== now) seen.push(now)
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  return () => page.evaluate(() => (window as unknown as { seenTitles: string[] }).seenTitles)
}
