import { parse } from 'node-html-parser'
import filterOutputs from '../filter.js'
import path from 'node:path'
import registerWebComponents from './web-components.js'
import { markPerformanceStart, markPerformanceEnd } from '#lib/performance/index.js'

/**
 * Content transforms for html output
 */
export default function (eleventyConfig, collections, content) {
  markPerformanceStart('HtmlGeneration')
  const slugifyIds = eleventyConfig.getFilter('slugifyIds')
  /**
   * Remove pages excluded from this output type
   */
  const pages = collections.html.map(({ outputPath }) => outputPath)
  const { ext } = path.parse(this.outputPath)
  content = pages.includes(this.outputPath) ? content : undefined

  if (content && ext === '.html') {
    const root = parse(content, { comment: true })
    /**
     * Remove elements excluded from this output type
     */
    filterOutputs(root, 'html')
    /**
     * Add web component script tags to <head>
     */
    registerWebComponents(root)
    slugifyIds(root)
    content = root.toString()
  }

  markPerformanceEnd('HtmlGeneration', eleventyConfig)
  return content
}
