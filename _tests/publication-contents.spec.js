import { test, expect } from "@playwright/test";
import { getPublicationUrl } from "./helpers/publication-url";

// CONTRIBUTOR TESTS
test("contributors page displays contributor information", async ({ page }) => {
  await page.goto(getPublicationUrl("contributors/"));

  // Verify the page loads
  await expect(page).toHaveTitle(/Contributors/);

  // Verify contributor information appears
  await expect(page.locator(".quire-contributor__name")).toBeVisible();
});

// SIDEBAR MENU TESTS
test("license(s) icons appear in the sidebar menu", async ({ page }) => {
  await page.goto(getPublicationUrl());

  // Sidebar menu starts off closed
  await expect(page.locator(".is-expanded")).not.toBeAttached();

  // Open the menu
  await page.locator("#quire-controls-menu-button").click();

  // Find license icon(s)
  const licenseIcons = page.locator(".quire-copyright__icon");
  // await expect(licenseIcons).toHaveCount(2);

  // Verify at least one license icon exists
  await expect(licenseIcons.first()).toBeVisible();
});
