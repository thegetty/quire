import chalkFactory from '#lib/chalk/index.js'
import prettier from 'prettier'
import { markPerformanceStart, markPerformanceEnd } from '#lib/performance/index.js'

const logger = chalkFactory('transforms:format')

export default function (eleventyConfig) {
  /**
   * An Eleventy transform function to format ouput HTML using Prettier
   * @see https://prettier.io/docs/en/api.html
   *
   * @param      {String}  content
   * @return     {String}  transformed content
   */
  return async function (content) {
    const performanceMark = markPerformanceStart('HtmlFormatting')
    let result
    try {
      result = await prettier.format(content, { filepath: this.outputPath })
    } catch (error) {
      logger.error(`Eleventy transform error formatting output for ${this.outputPath}.\n${error}`)
    }
    markPerformanceEnd(eleventyConfig, performanceMark)
    return result || content
  }
}
