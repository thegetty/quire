/**
 * citations.spec.js
 *
 * Browser testing for the publication's citations and bibliography.
 *
 * These tests run on each platform's publication build, walking the sitemap to test each page.
 *
 **/

import { expect, test } from '@playwright/test'
// import { JSDOM } from 'jsdom'
import { readFile, readFileSync } from 'node:fs'
import MarkdownIt from 'markdown-it'
import yaml from 'js-yaml'
import path from 'node:path'
import { loadSitemapUrls } from './helpers/path-utils'

/**
 *
 * @param {String} html A string representation of some html
 * @returns {String} The html string with no line breaks or extra spaces
 */

function normalizeHTMLString(html) {
  return html
    .replace(/(\r\n|\r|\n|\t)/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

let siteURLs = !!process.env.QUIRE_TEST_PUB_PATHNAME ? [] : ['http://localhost:8080/pdf.html']
siteURLs = [...siteURLs, ...loadSitemapUrls(path.join('_site-test', 'sitemap.xml'))]

let essayPage
let bibliographyPage
test.beforeAll(() => {
  essayPage = siteURLs.find((url) => url.includes('essay'))
  bibliographyPage = siteURLs.find((url) => url.includes('bibliography'))

  expect(essayPage).toBeDefined()
  expect(bibliographyPage).toBeDefined()
})

test.describe('Footnotes', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(essayPage)
    await page.waitForLoadState('domcontentloaded')
  })

  test('Has footnotes section', async ({ page }) => {
    console.log('Testing "Has footnotes section"...')
    expect(page.url()).toBe(essayPage)
    expect(page.locator('.footnotes')).toBeDefined()
  })

  test('Footnote refs link to matching footnotes', async ({ page }) => {
    console.log('Testing footnote links')
    expect(page.url()).toBe(essayPage)
    const refAnchors = await page.locator('a.footnote-ref-anchor').all()
    expect(refAnchors).toBeDefined()
    for (const a of refAnchors) {
      const noteId = await a.getAttribute('href')
      const footnote = await page.locator(noteId)
      expect(footnote).toBeDefined()
      const returnLink = await footnote.getByRole('link')
      expect(returnLink).toBeDefined()

      await a.click()
      await expect(footnote).toBeInViewport()
      await returnLink.click()
      await expect(a).toBeInViewport()
    }
  })
})

test.describe('Pop-up citations', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(essayPage)
    await page.waitForLoadState('domcontentloaded')
  })

  test('Should appear/disappear with mouse interactions', async ({ page }) => {
    console.log('Testing pop-up citation interactions')
    expect(page.url()).toBe(essayPage)
    const citation = await page.locator('cite.quire-citation.expandable').first()
    expect(citation).toBeDefined()
    const citationButton = await citation.getByRole('button')
    expect(citationButton).toBeDefined()
    const citationPopup = await citation.locator('.quire-citation__content')
    expect(citationPopup).toBeDefined()

    expect(citationPopup).toBeHidden()
    await citationButton.click()
    expect(citationPopup).toBeVisible()
    await page.locator('body').click()
    expect(citationPopup).toBeHidden()
  })

  test('Should render full bibliographic entry in pop-up', async ({ page }) => {
    expect(page.url()).toBe(essayPage)
    const md = new MarkdownIt()
    const data = readFileSync(path.join('test-publication', 'content', '_data', 'references.yaml'))
    let references = yaml.load(data)

    const fullCitations = references?.entries?.map((entry) => entry.full)
    let fullCitationsHTML = new Set(
      fullCitations.map((citation) => normalizeHTMLString(md.renderInline(citation)))
    )

    const onPageCitations = await page
      .locator('cite.quire-citation.expandable .quire-citation__content')
      .all()

    for (let onPageCitation of onPageCitations) {
      const innerHTML = await onPageCitation.innerHTML()
      const normalizedInnerHTML = normalizeHTMLString(innerHTML)
      expect(fullCitationsHTML.has(normalizedInnerHTML)).toBeTruthy()
    }
  })

  test('Citations in pop-ups should match bibliography at foot of page', async ({ page }) => {
    expect(page.url()).toBe(essayPage)
    const popUpCitations = await page.locator('cite.quire-citation.expandable').all()
    expect(popUpCitations).toBeDefined()

    const footerBibliographySection = await page.locator(
      '.quire-page__content__references.backmatter'
    )
    expect(footerBibliographySection).toBeDefined()

    for (let citation of popUpCitations) {
      const citationContent = await citation.locator('.quire-citation__content')
      expect(citationContent).toBeDefined()
      let citationContentText = await citationContent.innerText()
      citationContentText = normalizeHTMLString(citationContentText)

      const footerEntry = await footerBibliographySection.getByText(citationContentText)
      expect(footerEntry).toBeDefined()
    }
  })
})

test.describe('Bibliography page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(bibliographyPage)
    await page.waitForLoadState('domcontentloaded')
  })

  test('All works in references.yaml should appear in Bibliography', async ({ page }) => {
    const md = new MarkdownIt()
    const data = readFileSync(path.join('test-publication', 'content', '_data', 'references.yaml'))
    const references = yaml.load(data)

    const fullReferencesEntries = references?.entries?.map((entry) => entry.full) ?? []
    const normalizedFullReferencesEntries = fullReferencesEntries.map((citation) =>
      normalizeHTMLString(md.renderInline(citation))
    )

    const bibliographyEntries = await page
      .locator('.quire-page__content__references > dl > dd')
      .all()
    const bibliographyEntriesHTML = await Promise.all(
      bibliographyEntries.map((bibliographyEntry) => bibliographyEntry.innerHTML())
    )
    const normalizedBibliographyEntries = new Set(
      bibliographyEntriesHTML.map((html) => normalizeHTMLString(html))
    )

    for (let normalizedFullReferencesEntry of normalizedFullReferencesEntries) {
      expect(normalizedBibliographyEntries.has(normalizedFullReferencesEntry)).toBeTruthy()
    }
  })

  test('Bibliography entries should be sorted alphabetically', async ({ page }) => {
    const bibliographyEntries = await page
      .locator('.quire-page__content__references > dl > dt')
      .all()
    const bibliographyEntriesText = await Promise.all(
      bibliographyEntries.map((bibliographyEntry) => bibliographyEntry.innerText())
    )
    const sortedBibliographyEntriesText = bibliographyEntriesText.toSorted()
    expect(bibliographyEntriesText).toEqual(sortedBibliographyEntriesText)
  })
})
