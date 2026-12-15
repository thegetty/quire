import { test, expect } from "@playwright/test";
import { getPublicationUrl } from "./helpers/publication-url";

test("contributors page displays contributor information", async ({ page }) => {
  await page.goto(getPublicationUrl("contributors/"));

  // Verify the page loads
  await expect(page).toHaveTitle(/Contributors/);

  // Verify contributor information appears
  await expect(
    page.locator("#judith-keller .quire-contributor__name")
  ).toBeVisible();
});

test("license(s) icons appear in the sidebar menu", async ({ page }) => {
  await page.goto(getPublicationUrl());

  // Open the menu
  await page.locator("#quire-controls-menu-button").click();

  // Find license icons
  const licenseIcons = page.locator(".quire-copyright__icon");
  await expect(licenseIcons).toHaveCount(2);

  // Verify at least one license icon exists
  await expect(licenseIcons.first()).toBeVisible();
});
