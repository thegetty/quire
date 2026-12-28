import esmock from 'esmock'
import path from 'node:path'
import test from 'ava'
import { PDFDocument, PDFName } from 'pdf-lib'

const IMAGE_SIZE = 50_000
const PDF_CONFIG = { filename: 'publication', outputDir: 'downloads' }

/**
 * Creates a PDF in which every page has its own width, to tell the pages apart, and its own image
 */
async function createPdf(widths, title) {
  const doc = await PDFDocument.create()
  if (title) { doc.setTitle(title) }

  for (const width of widths) {
    const page = doc.addPage([width, 500])
    const image = doc.context.stream(new Uint8Array(IMAGE_SIZE).fill(width % 256), {
      Type: 'XObject', Subtype: 'Image', Width: 250, Height: 200, ColorSpace: 'DeviceGray', BitsPerComponent: 8
    })
    page.node.setXObject(PDFName.of('Image'), doc.context.register(image))
  }

  return doc.save()
}

const pageWidths = (doc) => doc.getPages().map((page) => page.getWidth())
const outputPath = (name) => path.join('_site', 'downloads', name)

test.beforeEach(async (t) => {
  const { splitPdf } = await esmock('../../../src/lib/pdf/split.js', {
    '#lib/11ty/index.js': { paths: { output: '_site' } }
  })

  t.context.splitPdf = splitPdf
  t.context.publication = await createPdf([101, 102, 103, 104, 105, 106], 'Test Publication')
})

test('splitPdf should write the pages of each section in order', async (t) => {
  const { publication, splitPdf } = t.context

  const files = await splitPdf(publication, undefined, {
    'page-first': { startPage: 0, endPage: 0 },
    'page-middle': { startPage: 1, endPage: 3 },
    'page-last': { startPage: 5, endPage: 5 }
  }, PDF_CONFIG)

  t.deepEqual(Object.keys(files), [
    outputPath('publication-first.pdf'),
    outputPath('publication-middle.pdf'),
    outputPath('publication-last.pdf')
  ])

  const [first, middle, last] = await Promise.all(Object.values(files).map((file) => PDFDocument.load(file)))
  t.deepEqual(pageWidths(first), [101])
  t.deepEqual(pageWidths(middle), [102, 103, 104])
  t.deepEqual(pageWidths(last), [106])
  t.is(middle.getTitle(), 'Test Publication')
})

test('splitPdf should leave the images of other pages out of each file', async (t) => {
  const { publication, splitPdf } = t.context

  const files = await splitPdf(publication, undefined, {
    'page-one': { startPage: 1, endPage: 1 },
    'page-two': { startPage: 2, endPage: 3 }
  }, PDF_CONFIG)

  const [one, two] = Object.values(files)
  t.true(one.length < 1.5 * IMAGE_SIZE, `one page has ${one.length} bytes`)
  t.true(two.length < 2.5 * IMAGE_SIZE, `two pages have ${two.length} bytes`)
})

test('splitPdf should put the cover before the pages of its section', async (t) => {
  const { publication, splitPdf } = t.context
  const covers = await createPdf([201, 202])

  const files = await splitPdf(publication, covers, {
    'page-covered': { startPage: 2, endPage: 3, coverPage: 1 },
    'page-plain': { startPage: 4, endPage: 4 }
  }, PDF_CONFIG)

  const [covered, plain] = await Promise.all(Object.values(files).map((file) => PDFDocument.load(file)))
  t.deepEqual(pageWidths(covered), [202, 103, 104])
  t.deepEqual(pageWidths(plain), [105])
})

test('splitPdf should return no files without a PDF configuration', async (t) => {
  const { publication, splitPdf } = t.context

  t.deepEqual(await splitPdf(publication, undefined, { 'page-one': { startPage: 1, endPage: 1 } }), {})
})
