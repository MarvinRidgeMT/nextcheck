import { expect, test, type Page } from '@playwright/test'
import { button, NINE_AM, startCheck, startEpisode, title } from './helpers'

/** Section 6: usable with one hand. Lists everything on the screen that is too small or runs off the side. */
function problems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const shown = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => e.checkVisibility())
    const name = (e: HTMLElement) => `${e.tagName} "${e.textContent?.trim().slice(0, 40)}"`
    const hasText = (e: HTMLElement) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
    const smallText = shown.filter((e) => hasText(e) && parseFloat(getComputedStyle(e).fontSize) < 18)
    const controls = shown.filter((e) => e.matches('button, select, input, a'))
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
  await check('Home')
  await button(page, 'Add another phone').click()
  await expect(page.getByLabel('Link')).toBeVisible()
  await check('Add another phone')
  await page.goto(`/#join=${crypto.randomUUID()}.${'x'.repeat(43)}.${'x'.repeat(43)}`)
  await expect(title(page)).toHaveText('Join this shared record?')
  await check('Join')
  await button(page, 'Not now').click()
  await button(page, 'Something’s wrong').click()
  await expect(title(page)).toHaveText('Is any of this happening now?')
  await check('Red flags')
  await button(page, 'None of these').click()
  await expect(title(page)).toHaveText('What do you know?')
  await check('Facts')
  await button(page, 'Show the next check').click()
  await expect(button(page, /^Start: /).first()).toBeVisible()
  await check('Offer')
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

test('each new screen starts at the top, with its title focused', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Something’s wrong').click()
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
  await button(page, 'Stop searching').click()
  await button(page, 'Yes, stop').click()
  await startEpisode(page)
  await expect(page.getByRole('list', { name: 'Already tried' })).toHaveCount(0)
})
