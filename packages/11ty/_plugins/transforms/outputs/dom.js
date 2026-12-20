import { JSDOM as BaseJSDOM } from 'jsdom'

/**
 * Wrapper for `new JSDOM(html)` to protect from memory leaks
 */
let sharedWindow

export class JSDOM {
  constructor (html = '') {
    if (sharedWindow == undefined) {
      sharedWindow = new BaseJSDOM('').window
    }
    const { DOMParser, XMLSerializer } = sharedWindow
    const document = new DOMParser().parseFromString(html, 'text/html')
    this.window = { document, XMLSerializer }
    this.window.window = this.window
  }

  serialize () {
    const { document } = this.window
    return (document.doctype ? `<!DOCTYPE ${document.doctype.name}>` : '') +
      document.documentElement.outerHTML
  }
}
