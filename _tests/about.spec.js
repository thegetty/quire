import { expect, test } from "@playwright/test";
import { testWrapper } from "../helpers/shared.js";

test.beforeEach(async ({ page }) => {
  await testWrapper(page, "/about/");
});

test("about has the correct page title", async ({ page }) => {
  await expect(page).toHaveTitle("About | New Deal Photography");
});

test("about has a hero section", async ({ page }) => {
  const hero = page.locator("section.quire-page__header.hero");

  await expect(hero).toBeVisible();
});

test("hero section has an h1 with text", async ({ page }) => {
  const heroHeading = page.locator("section.quire-page__header.hero h1");

  await expect(heroHeading).toBeVisible();
  await expect(heroHeading).toHaveText("About");
});
