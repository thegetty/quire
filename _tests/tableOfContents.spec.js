import { expect, test } from '@playwright/test'
import { getTestUrls } from './helpers/publication-urls.js'

let pageUrl;

test.beforeAll(() => {
  const TEST_URLS = getTestUrls()

  pageUrl = TEST_URLS.find((path) =>
    path.split('/').filter(Boolean).pop() === 'contents'
  )
})

test(`table of contents works`, async ({ page }) => {
  console.log("pageUrl: ", pageUrl);
  await page.goto(pageUrl)
  await page.waitForLoadState('domcontentloaded')
  await expect.soft(page).toHaveTitle('Contents | New Deal Photography')
})  