import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * @function loadSitemapUrls
 *
 * @param {String} sitemapPath Path on disk to the sitemap
 *
 * @returns {Array} All URLs from the sitemap
 *
 * Loads a sitemap synchronously from disk (to mesh w/ playwright's declarative tests)
 **/
export const loadSitemapUrls = (sitemapPath = path.join('_site-test', 'sitemap.xml')) => {
  // Use the JSDOM's potted DOMParser implementation for the XML
  const dom = new JSDOM()
  const parser = new dom.window.DOMParser()

  let urls = []
  const body = readFileSync(sitemapPath).toString()
  const sitemap = parser.parseFromString(body, 'text/xml')

  sitemap.querySelectorAll('urlset > url > loc').forEach((loc) => {
    if (!loc.textContent) return
    urls.push(loc.textContent)
  })

  return urls
}

const BASE_URL = 'http://localhost:8080'
const SITE_URLS = loadSitemapUrls()

export const PUBLICATION_PATH = process.env.QUIRE_TEST_PUB_PATHNAME
  ? '/test-publication-pathname'
  : ''

/**
 * Returns the URL for a page in the test publication
 *
 * @param {string} pathname - Page path, e.g. 'contents/'
 * @returns {string}
 */
export const getPublicationUrl = (pathname = '') => {
  const base = `${BASE_URL}${PUBLICATION_PATH}/`

  return new URL(pathname.replace(/^\/+/, ''), base).href
}

/**
 * Wrapper for navigating to a valid path at the start of a test
 *
 * @param {Object} page - playwright page locator
 * @param {String} path - valid site path to test
 */
export const testWrapper = async (page, path) => {
  let url = SITE_URLS.find((e) => e.endsWith(path))
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
}
