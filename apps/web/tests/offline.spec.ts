import { expect, test } from '@playwright/test'

test('opens with no network after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('NextCheck', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^A child who can’t speak is upset/ })).toBeVisible()
  // Without its file the font falls back with no signal, so ask the browser whether it really loaded.
  expect(await page.evaluate(async () => (await document.fonts.load('400 19px "Atkinson Hyperlegible Next Variable"')).map(({ status }) => status))).toEqual(['loaded'])
})
