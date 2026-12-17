import { JSDOM } from 'jsdom'
import { readFile, readFileSync } from 'node:fs'
/**
 * @function loadSitemapUrls
 * 
 * @param {String} sitemapPath Path on disk to the sitemap
 * 
 * @returns {Array} All URLs from the sitemap
 * 
 * Loads a sitemap synchronously from disk (to mesh w/ playwright's declarative tests)
 **/ 
export const loadSitemapUrls = (sitemapPath) => {  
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