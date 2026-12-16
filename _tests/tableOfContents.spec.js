import { expect, test } from '@playwright/test'
import { getTestUrls } from './helpers/publication-urls.js'

let pageUrl;

test.beforeAll(() => {
  const TEST_URLS = getTestUrls();

  pageUrl = TEST_URLS.find((path) =>
    path.split('/').filter(Boolean).pop() === 'contents'
  );
  expect(pageUrl).toBeDefined();
})

test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl);
  await page.waitForLoadState('domcontentloaded');
})

test('table of contents has the correct page title', async ({ page }) => {
  await expect(page).toHaveTitle(/\S+/);
})

test('table of contents has a hero section', async ({ page }) => {
  const hero = page.locator('section.quire-page__header.hero');

  await expect(hero).toBeVisible();
})

test('hero section has an h1 with text', async ({ page }) => {
  const heroHeading = page.locator('section.quire-page__header.hero h1');

  await expect(heroHeading).toBeVisible();
  await expect(heroHeading).toHaveText(/\S+/);
})

test('table of contents has ordered lists', async ({ page }) => {
  const tocLists = page.locator('ol.table-of-contents-list');

  expect(await tocLists.count()).toBeGreaterThan(0);

  for (const list of await tocLists.all()) {
    await expect(list).toBeVisible()
  };
})

test('table of contents list items contain links', async ({ page }) => {
  const tocLists = page.locator('ol.table-of-contents-list');
  expect(await tocLists.count()).toBeGreaterThan(0);

  for (const list of await tocLists.all()) {
    const tocItems = list.locator('li');
    expect.soft(await tocItems.count()).toBeGreaterThan(0);

    for (const item of await tocItems.all()) {
      const links = item.locator('a');
      expect.soft(await links.count()).toBeGreaterThan(0);

      for (const link of await links.all()) {
        await expect.soft(link).toHaveAttribute('href', /\S+/);
      }
    }
  }
});

test('table of contents has navigation buttons', async ({ page }) => {
  const contentsButtons = page.locator('div.quire-contents-buttons');

  await expect(contentsButtons).toBeVisible();

  const previousLink = contentsButtons.locator('li.quire-nav-button.prev a');
  const nextLink = contentsButtons.locator('li.quire-nav-button.next a');

  await expect.soft(previousLink).toBeVisible();
  await expect.soft(nextLink).toBeVisible();

  await expect.soft(previousLink).toHaveAttribute('href', /\S+/)
  await expect.soft(nextLink).toHaveAttribute('href', /\S+/)
})
