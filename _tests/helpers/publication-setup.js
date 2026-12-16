/**
 * @script publication-setup.js
 * 
 * Stages publications in the site test directory so they can be tested 
 * with and without a pathname.
 * 
 * Executed in first step of the playwright config.
 * 
 **/ 

import fs from 'node:fs'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'

/**
 * @function loadSitemapUrls
 *
 * @param {String} sitemapPath Path on disk to the sitemap
 *
 * @returns {Array} All URLs from the sitemap
 *
 * Loads a sitemap synchronously from disk (to mesh w/ playwright's declarative tests)
 **/
const loadSitemapUrls = (sitemapPath) => {
  // Use the JSDOM's potted DOMParser implementation for the XML
  const dom = new JSDOM()
  const parser = new dom.window.DOMParser()

  let urls = []
  const body = readFileSync(sitemapPath).toString()
  const sitemap = parser.parseFromString(body, 'text/xml')

  sitemap.querySelectorAll('urlset > url > loc').forEach( loc => {
    if (!loc.textContent) return
    urls.push(loc.textContent)
  })
  return urls
}

// Test publication type locations
const publication = path.join('test-publication','_site')
const pathnamePublication = path.join('test-publication-pathname', '_site')
const pathnameSitemap = path.join(pathnamePublication, 'sitemap.xml')

// Destination mounts
const site = '_site-test'
const pathnameSite = path.join(site, 'test-publication-pathname')
const sitemap = path.join(site, 'sitemap.xml')

if (fs.existsSync(site)) {
  fs.rmSync(site, {recursive: true, force: true})  
}
fs.mkdirSync(site)

// Copy with pathname if the env var is set
if (!!process.env.QUIRE_TEST_PUB_PATHNAME) {
  console.log("Pub pathing it",pathnamePublication, pathnameSite)
  fs.cpSync(pathnamePublication, pathnameSite, {recursive: true})  
  fs.cpSync(pathnameSitemap, sitemap)
} else {
  fs.cpSync(publication, site, {recursive: true})
}

// Add the PDF, URLs from the prime publication, and URLs from the pathed publication
let siteURLs = !!process.env.QUIRE_TEST_PUB_PATHNAME ? [] : [ 'http://localhost:8080/pdf.html' ]
siteURLs = siteURLs.concat(loadSitemapUrls(path.join('_site-test','sitemap.xml')))

// write the publication urls to a json file for use in tests
fs.writeFileSync(
  path.resolve('_tests/helpers/publication-urls.json'),
  JSON.stringify(siteURLs)
)
