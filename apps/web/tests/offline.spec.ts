import { expect, test } from '@playwright/test'

test('opens with no network after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'NextCheck' })).toBeVisible()
})
