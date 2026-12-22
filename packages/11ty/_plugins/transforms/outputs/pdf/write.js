import chalkFactory from '#lib/chalk/index.js'
import fs from 'fs-extra'
import path from 'node:path'
import * as sass from 'sass'
import { markPerformanceStart, markPerformanceEnd } from '#lib/performance/index.js'

/**
 * Nota bene:
 * Output must be written to a directory using Passthrough File Copy
 * @see https://www.11ty.dev/docs/copy/#passthrough-file-copy
 */
export default function (eleventyConfig) {
  const { input, output } = eleventyConfig.directoryAssignments
  const { publication } = eleventyConfig.globalData

  const logger = chalkFactory('transforms:pdf:writer')

  const pdfTemplatePath =
    path.join('_layouts', 'pdf.liquid')
  const coversTemplatePath =
    path.join('_layouts', 'pdf-cover-page.liquid')

  const inputDir = input
  const outputDir = process.env.ELEVENTY_ENV === 'production' ? 'public' : output

  const pdfOutputPath = path.join(outputDir, 'pdf.html')
  const coversOutputPath = path.join(outputDir, 'pdf-covers.html')

  fs.ensureDirSync(path.parse(pdfOutputPath).dir)

  /**
   * Render the PDF pages in a liquid layout that merges them into one file
   * Do the same for covers of the PDF pages.
   *
   * @param  {Object} collection collections.pdf with `sectionElement` and `coverPageData`
   */
  return async (collection) => {
    const performanceMark = markPerformanceStart('PDFGeneration')
    const publicationHtml = await eleventyConfig.javascript.shortcodes.renderFile(pdfTemplatePath, { pages: collection, publication }, 'liquid')

    const coversMarkups = collection.filter(collex => collex.coverPageData).map((collex) => collex.coverPageData)
    const coversHtml = await eleventyConfig.javascript.shortcodes.renderFile(coversTemplatePath, { covers: coversMarkups }, 'liquid')

    try {
      fs.writeFileSync(pdfOutputPath, publicationHtml)
    } catch (error) {
      logger.error(`Eleventy transform for PDF error writing combined HTML output for PDF. ${error}`)
    }

    if (coversMarkups.length > 0) {
      try {
        fs.writeFileSync(coversOutputPath, coversHtml)
      } catch (error) {
        logger.error(`Eleventy transform for PDF error writing covers HTML output for PDF. ${error}`)
      }
    }

    const sassOptions = {
      api: 'modern-compiler',
      loadPaths: [path.resolve('node_modules')],
      quietDeps: true,
      silenceDeprecations: [
        'color-functions',
        'global-builtin',
        'if-function',
        'import'
      ]
    }

    try {
      const fontsDir = path.join(inputDir, '_assets', 'fonts')
      const fonts = sass.compile(path.resolve(fontsDir, 'index.scss'), sassOptions)
      fonts.css = fonts.css.replaceAll('/_assets', '_assets')
      const stylesDir = path.join(inputDir, '_assets', 'styles')
      const application = sass.compile(path.resolve(stylesDir, 'application.scss'), sassOptions)
      const custom = sass.compile(path.resolve(stylesDir, 'custom.css'), sassOptions)
      fs.writeFileSync(path.join(outputDir, 'pdf.css'), fonts.css + application.css + custom.css)
    } catch (error) {
      logger.error(`Eleventy transform for PDF error compiling SASS. Error message: ${error}`)
    }
    markPerformanceEnd(eleventyConfig, performanceMark)
  }
}
