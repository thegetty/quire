/**
 * citations.spec.js
 *
 * Browser testing for the publication's citations and bibliography.
 *
 * These tests run on each platform's publication build, walking the sitemap to test each page.
 *
 **/

import { expect, test } from "@playwright/test";
// import { JSDOM } from 'jsdom'
import { readFile, readFileSync } from "node:fs";
import path from "node:path";
import { loadSitemapUrls } from "./helpers/path-utils";

let siteURLs = !!process.env.QUIRE_TEST_PUB_PATHNAME
  ? []
  : ["http://localhost:8080/pdf.html"];
siteURLs = [
  ...siteURLs,
  ...loadSitemapUrls(path.join("_site-test", "sitemap.xml")),
];

let essayPage;
let bibliographyPage;
test.beforeAll(() => {
  essayPage = siteURLs.find((url) => url.includes("essay"));
  bibliographyPage = siteURLs.find((url) => url.includes("bibliography"));

  expect(essayPage).toBeDefined();
  expect(bibliographyPage).toBeDefined();
});

test.describe("Footnotes", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(essayPage);
    await page.waitForLoadState("domcontentloaded");
  });

  test("Has footnotes section", async ({ page }) => {
    console.log('Testing "Has footnotes section"...');
    expect(page.url()).toBe(essayPage);
    expect(page.locator(".footnotes")).toBeDefined();
  });

  test("Footnote refs link to matching footnotes", async ({ page }) => {
    console.log("Testing footnote links");
    expect(page.url()).toBe(essayPage);
    const refAnchors = await page.locator("a.footnote-ref-anchor").all();
    expect(refAnchors).toBeDefined();
    for (const a of refAnchors) {
      const noteId = await a.getAttribute("href");
      const footnote = await page.locator(noteId);
      expect(footnote).toBeDefined();
      const returnLink = await footnote.getByRole("link");
      expect(returnLink).toBeDefined();

      await a.click();
      await expect(footnote).toBeInViewport();
      await returnLink.click();
      await expect(a).toBeInViewport();
      await expect(returnLink).not.toBeInViewport();
    }
  });
});
