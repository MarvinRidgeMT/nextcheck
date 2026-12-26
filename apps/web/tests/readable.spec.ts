import { expect, test, type Page } from '@playwright/test'
import {
  ABOUT, button, expectClearOfBand, fillInName, NINE_AM, openDemo, openMore, SHARE, START, startCheck, startEpisode, title, UPSET,
} from './helpers'

/** Section 6: usable with one hand. Lists everything on the screen that is too small or runs off the side. */
function problems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const shown = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => e.checkVisibility())
    const name = (e: HTMLElement) => `${e.tagName} "${e.textContent?.trim().slice(0, 40)}"`
    const hasText = (e: HTMLElement) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
    const smallText = shown.filter((e) => hasText(e) && parseFloat(getComputedStyle(e).fontSize) < 18)
    const controls = shown.filter((e) => e.matches('button, select, input, textarea, a'))
    const small = controls.filter((e) => Math.round(e.getBoundingClientRect().height) < 56)
    const sideways = document.documentElement.scrollWidth > innerWidth ? ['The page scrolls sideways'] : []
    return [...smallText.map((e) => `small text: ${name(e)}`), ...small.map((e) => `small control: ${name(e)}`), ...sideways]
  })
}

test('every screen has big buttons and big text, also on a narrow phone', async ({ page, context }) => {
  await context.clock.install({ time: NINE_AM })
  await page.setViewportSize({ width: 320, height: 640 })
  const check = async (screen: string) => expect(await problems(page), screen).toEqual([])

  await page.goto('/')
  await expect(title(page)).toBeVisible()
  await check('Welcome')
  await button(page, 'Set up a child’s page first').click()
  await expect(title(page)).toHaveText('About them')
  await check('About them')
  await button(page, 'Fill this in').click()
  await check('Filling in About them')
  await page.getByLabel('First name or nickname').fill('Maximiliana-Example-Longname')
  await page.getByLabel('Phone numbers').fill('Mum 555-010-0199')
  await button(page, 'Done').click()
  await expect(title(page)).toHaveText(/^About Max/)
  await check('About them, filled in')
  await button(page, 'Back').click()
  await expect(button(page, ABOUT)).toBeVisible()
  await check('Home')
  await button(page, 'Today’s log').click()
  await expect(title(page)).toHaveText('Today’s log')
  await check('Today’s log')
  await page.getByRole('group', { name: 'Are they their usual self today?' }).getByRole('button', { name: 'No' }).click()
  await expect(page.getByText('Something is different')).toBeVisible()
  await check('Today’s log, with a change')
  await button(page, 'Done').click()
  await expect(page.getByText('Something is different')).toBeVisible()
  await check('Home, with a change')
  await button(page, 'Page for the doctor').click()
  await check('Page for the doctor')
  await button(page, 'Back').click()
  await button(page, 'Patterns').click()
  await check('Patterns')
  await button(page, 'Back').click()
  await button(page, 'How we tested this').click()
  await expect(page.getByText('Worth asking about')).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(2)
  await check('Lab')
  await button(page, 'Back').click()
  await button(page, SHARE).click()
  await expect(page.getByLabel('Link')).toBeVisible()
  await check('Share with another caregiver')
  await page.goto(`/#join=${crypto.randomUUID()}.${'x'.repeat(43)}.${'x'.repeat(43)}`)
  await expect(title(page)).toHaveText('Join this shared record?')
  await check('Join')
  await button(page, 'Not now').click()
  await button(page, UPSET).click()
  await expect(title(page)).toHaveText('Is any of this happening now?')
  await check('Red flags')
  await button(page, 'None of these').click()
  await expect(title(page)).toHaveText('What do you know?')
  await check('Facts')
  await button(page, 'Show the next check').click()
  await expect(button(page, START).first()).toBeVisible()
  await check('Offer')
  await openMore(page)
  await check('Offer, with More open')
  await startCheck(page)
  await context.clock.fastForward('30:10')
  await expect(page.getByText('It has been 30 minutes.')).toBeVisible()
  await check('Check, with the banner')
  await button(page, 'Helped').click()
  await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
  await check('Waiting')
  await context.clock.fastForward('10:10')
  await expect(title(page)).toHaveText('Still calm?')
  await check('Still calm?')
  await button(page, 'Get help').click()
  await expect(title(page)).toHaveText('Get help')
  await check('Get help')
  await context.clock.fastForward('05:00:00')
  await button(page, 'Back to the checks').click()
  await button(page, 'No, upset again').click()
  await expect(title(page)).toHaveText('Is this a new upset?')
  await check('Left open for hours')
})

test('every demo screen has big buttons and big text, also on a narrow phone', async ({ page }) => {
  await page.clock.install({ time: NINE_AM })
  await page.setViewportSize({ width: 320, height: 640 })
  const check = async (screen: string) => expect(await problems(page), screen).toEqual([])
  await openDemo(page)
  await check('Home in the demo')
  expect((await page.locator('.demo').boundingBox())!.height, 'the strip is one line').toBeLessThanOrEqual(58)
  for (const [name, heading, back] of [
    ['Today’s log', 'Today’s log', 'Done'], ['About Maya', 'About Maya', 'Back'], ['Page for the doctor', 'For the doctor: Maya', 'Back'],
    ['Patterns', 'Patterns', 'Back'], ['How we tested this', 'How we tested this', 'Back'],
  ] as const) {
    await button(page, name).click()
    await expect(title(page)).toHaveText(heading)
    await check(`${heading} in the demo`)
    await button(page, back).last().click()
  }
  await button(page, SHARE).click()
  await expect(page.getByText('Sharing is off in the demo')).toBeVisible()
  await check('Sharing is off')
  await button(page, 'Done').click()
  await button(page, UPSET).click()
  await expect(title(page)).toHaveText('Is any of this happening now?')
  await check('Red flags in the demo')
  await button(page, 'Get help').click()
  await expect(title(page)).toHaveText('Get help')
  await check('Get help in the demo')
  await button(page, 'Back').click()
  await button(page, 'None of these').click()
  await check('Facts in the demo')
  await button(page, 'Show the next check').click()
  await expect(title(page)).toHaveText('Two good options')
  await check('Offer in the demo')
  await startCheck(page)
  await check('Check in the demo')
  await expectClearOfBand(page, title(page))
  await button(page, 'Helped').click()
  await expect(title(page)).toHaveText('Good. Now wait 10 minutes.')
  await check('Waiting in the demo')
})

test('Welcome shows everything at 390x844, and both main buttons on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByText('NextCheck doesn’t diagnose.')).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 320, height: 640 })
  for (const name of ['A child is upset now', 'Try it with Maya, a made-up child']) await expect(button(page, name)).toBeInViewport({ ratio: 1 })
})

test('each new screen starts at the top, with its title focused', async ({ page }) => {
  await page.goto('/')
  await button(page, UPSET).click()
  await button(page, 'None of these').click()
  await expect(title(page)).toHaveText('What do you know?')
  await expect(title(page)).toBeFocused()
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('focus moves to the check when it is started, even though its title stays the same', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page, { loud: 'yes' })
  await startCheck(page)
  await expect(title(page)).toBeFocused()
})

test('a new episode starts with nothing tried', async ({ page }) => {
  await page.goto('/')
  await startEpisode(page)
  await openMore(page)
  await button(page, 'Stop searching').click()
  await button(page, 'Yes, stop').click()
  await startEpisode(page)
  await expect(page.getByRole('list', { name: 'Already tried' })).toHaveCount(0)
})

test('zoomed in to 200%, the name still shows and nothing scrolls sideways', async ({ page }) => {
  await page.goto('/')
  await fillInName(page)
  for (const [width, height] of [[195, 422], [160, 320]] as const) {
    await page.setViewportSize({ width, height })
    const name = page.locator('.who')
    await expect(name).toHaveText('Maya')
    expect(await name.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('zoomed in, the demo leaves most of the screen for the check, and Get help stays', async ({ page }) => {
  await page.setViewportSize({ width: 160, height: 320 })
  await openDemo(page)
  await expect(page.locator('.demo')).toBeInViewport()
  await startEpisode(page)
  await startCheck(page)
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await expect(button(page, 'Get help')).toBeInViewport({ ratio: 1 })
  const covered = await page.evaluate(() => {
    const stuck = [...document.querySelectorAll('.head, .band, .demo')].map((one) => one.getBoundingClientRect().bottom)
    return Math.max(...stuck)
  })
  expect(covered).toBeLessThan(320 / 2)
})

test('on a short screen, the demo’s band never lies over the next check', async ({ page }) => {
  await openDemo(page)
  for (const [width, height] of [[160, 320], [740, 330]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/?demo')
    await startEpisode(page)
    const clear = async () => {
      const [band, heading] = [await page.locator('.band').boundingBox(), await title(page).boundingBox()]
      expect(heading!.y, `${width}x${height}`).toBeGreaterThanOrEqual(band!.y + band!.height)
    }
    await clear()
    await startCheck(page)
    await clear()
  }
})

test('on a phone held sideways, the answer buttons don’t cover the check', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 330 })
  await page.goto('/')
  await startEpisode(page)
  await startCheck(page)
  await expectClearOfBand(page, title(page))
  const [now, actions] = [await page.locator('.now').boundingBox(), await page.locator('.actions').boundingBox()]
  expect(actions!.y).toBeGreaterThanOrEqual(now!.y + now!.height)
})

test('the band says whose record it is, and is red only for an emergency', async ({ page }) => {
  await page.goto('/')
  await fillInName(page)
  const band = page.locator('.band')
  const red = 'rgb(160, 35, 16)'
  await expect(band).toContainText('Maya')
  await expect(band).not.toHaveCSS('background-color', red)
  await button(page, UPSET).click()
  await expect(band).toContainText('Maya')
  await expect(band).toHaveCSS('background-color', red)
  await button(page, 'Get help').click()
  await expect(title(page)).toHaveText('Get help')
  await expect(band).toContainText('Maya')
  await expect(band).toHaveCSS('background-color', red)
})
