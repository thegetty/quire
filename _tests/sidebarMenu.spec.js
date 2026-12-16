import { expect, test } from '@playwright/test'
import { getTestUrls } from './helpers/publication-urls.js'

let pageUrl;

test.beforeAll(() => {
  const TEST_URLS = getTestUrls();

  pageUrl = TEST_URLS.find((path) =>
    new URL(path).pathname == '/'
  ) || TEST_URLS[0];

  expect(pageUrl).toBeDefined();
});


test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl);
  await page.waitForLoadState('domcontentloaded');

  const menuButton = page.locator('#quire-controls-menu-button');
  
  await menuButton.click();

  await expect(page.locator('#site-menu')).toBeVisible();
});


test('sidebar has a table of contents with text and links', async ({ page }) => {
  const tocList = page.locator('#site-menu nav.quire-menu__list > ol');

  await expect(tocList).toBeVisible();

  const tocItems = tocList.locator('li');

  expect(await tocItems.count()).toBeGreaterThan(0);

  for (const item of await tocItems.all()) {
    const links = item.locator('a');

    expect.soft(await links.count()).toBeGreaterThan(0);

    for (const link of await links.all()) {
      await expect.soft(link).toHaveText(/\S+/);
      await expect.soft(link).toHaveAttribute('href', /\S+/);
    }
  }
});


test('sidebar has other format links', async ({ page }) => {
  const formats = page.locator('#site-menu .quire-menu__formats').filter({
    has: page.locator('#other-formats')
  });

  await expect(formats).toBeVisible();

  const links = formats.locator('a');

  expect(await links.count()).toBeGreaterThan(0);

  for (const link of await links.all()) {
    await expect.soft(link).toHaveText(/\S+/);
    await expect.soft(link).toHaveAttribute('href', /\S+/);
  }
});


test('sidebar has citations', async ({ page }) => {
  const citations = page.locator('#site-menu .quire-menu__formats').filter({
    has: page.locator('#cite-this-page')
  });

  await expect(citations).toBeVisible();

  const citationItems = citations.locator('.cite-this');

  expect(await citationItems.count()).toBeGreaterThan(0);

  for (const citation of await citationItems.all()) {
    const heading = citation.locator('.cite-this__heading');
    const text = citation.locator('.cite-this__text');

    await expect.soft(heading).toHaveText(/\S+/);
    await expect.soft(text).toHaveText(/\S+/);
  }
});


test('sidebar has copyright information', async ({ page }) => {
  const copyright = page.locator('#site-menu .quire-copyright');

  await expect(copyright).toBeVisible();

  const copyrightText = copyright.locator('p');

  await expect(copyrightText).toHaveText(/\S+/);

  const licenseLinks = copyright.locator('a[rel="license"]');

  expect(await licenseLinks.count()).toBeGreaterThan(0);

  for (const link of await licenseLinks.all()) {
    await expect.soft(link).toHaveAttribute('href', /\S+/);
  }
});


test('sidebar has footer links', async ({ page }) => {
  const footer = page.locator('#site-menu .quire-menu__footer');

  await expect(footer).toBeVisible();

  const footerLinks = footer.locator('ul.menu-list a');

  expect(await footerLinks.count()).toBeGreaterThan(0);

  for (const link of await footerLinks.all()) {
    await expect.soft(link).toHaveText(/\S+/);
    await expect.soft(link).toHaveAttribute('href', /\S+/);
  }
});


test('sidebar closes when menu button is clicked again', async ({ page }) => {
  const menuButton = page.locator('#quire-controls-menu-button')
  const menu = page.locator('#site-menu')

  await expect(menuButton).toHaveAttribute('aria-expanded', 'true')
  await expect(menu).toHaveClass(/is-expanded/)

  await menuButton.click()

  // TODO: it looks like the menuButton's aria-expanded attribute isn't
  // getting updated to false.

  // await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  await expect(menu).not.toHaveClass(/is-expanded/)
});
