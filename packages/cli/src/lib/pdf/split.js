import path from 'node:path'

import { PDFDocument } from 'pdf-lib'
import { paths } from '#lib/11ty/index.js'

/**
 * @function copyMetadata(source,target) -- copies the document information that `source` has to `target`
 *
 * @param {PDFDocument} source
 * @param {PDFDocument} target
 */
function copyMetadata(source,target) {
  const fields = ['Author', 'CreationDate', 'Creator', 'ModificationDate', 'Producer', 'Subject', 'Title']

  for (const field of fields) {
    const value = source[`get${field}`]()
    if (value !== undefined) {
      target[`set${field}`](value)
    }
  }
}

/**
 * @function splitPdf(file,pageMap) -- sections out individual PDFs from `file` according to `pageMap`
 * 
 * @param {ArrayBuffer} file - PDF file to split
 * @param {Object} pageMap - page map to split PDf by
 * 
 * Creates individual PDFs by copying only the pages in the range from `file` (page boxes are copied along).
 * NB: Copying the whole document and removing pages would leave their images and fonts in every file, see #1436
 * Returns a map of file paths to PDF binary data for serialization
 */

export async function splitPdf(file,coversFile,pageMap,pdfConfig) {

  if (!pdfConfig) { 
    return {}
  }

  const { filename, outputDir } = pdfConfig

  const pdfDoc = await PDFDocument.load(file)

  const coversDoc = (coversFile !== undefined) ? await PDFDocument.load(coversFile) : undefined

  let resultFiles = {}

  for ( const [pageId, pageConfig] of Object.entries(pageMap) ) {
    const { endPage, startPage, coverPage } = pageConfig

    // TODO: Set the PDF's sectional doc metadata
    
    const sectionDoc = await PDFDocument.create()
    copyMetadata(pdfDoc,sectionDoc)

    const pageIndices = pdfDoc.getPageIndices().filter( (p) => p >= startPage && p <= endPage )
    const pages = await sectionDoc.copyPages(pdfDoc,pageIndices)
    pages.forEach( (page) => sectionDoc.addPage(page) )

    if (coversDoc && coverPage !== undefined && coverPage >= 0) {
      // NB: `copyPages()` sets page sizing + other metadata on the way into the target PDF
      const cover = await sectionDoc.copyPages(coversDoc,[coverPage])
      sectionDoc.insertPage(0,cover[0])
    }

    const section = await sectionDoc.save()

    const sectionId = pageId.replace(/^page-/g,'')
    const sectionFn = `${filename}-${sectionId}.pdf`
    const sectionFp = path.join( paths.output, outputDir, sectionFn )

    resultFiles[sectionFp] = section
  }

  return resultFiles
}
    