import { expect, test } from "@playwright/test";
import { testWrapper } from "../helpers/shared.js";

test.beforeEach(async ({ page }) => {
  await testWrapper(page, "/about/");
});

test("about has the correct page title", async ({ page }) => {
  await expect(page).toHaveTitle(/\S+/);
});

test("about has a hero section", async ({ page }) => {
  const hero = page.locator("section.quire-page__header.hero");

  await expect(hero).toBeVisible();
});

test("hero section has an h1 with text", async ({ page }) => {
  const heroHeading = page.locator("section.quire-page__header.hero h1");

  await expect(heroHeading).toBeVisible();
  await expect(heroHeading).toHaveText(/\S+/);
});

test("Learn accordion starts closed", async ({ page }) => {
  const accordion = page.locator("#section-learn-more-accordion");
  const body = accordion.locator(".accordion-section__body");

  await expect(accordion).not.toHaveAttribute("open");
  await expect(body).not.toBeVisible();
});

test("Learn more accordion opens", async ({ page }) => {
  const accordion = page.locator("#section-learn-more-accordion");
  const summary = accordion.locator("summary");
  const body = accordion.locator(".accordion-section__body");

  await summary.click();
  await expect(accordion).toHaveAttribute("open", "");
  await expect(body).toBeVisible();
});
