import { JSDOM as BaseJSDOM } from 'jsdom'

let sharedWindow

/**
 * Wrapper for `new JSDOM(html)` to protect from memory leaks. By wrapping
 * the calls, it should make it easier to garbage collected.
 *
 * Memory profiling found lots of JSDOM strings in memory, and caused an EOM Error on a large publication
 */
export class JSDOM {
  /**
   * creates a JSDOM wrapper that can be better garbage-collected.
   *
   * @param {string} html - the HTML String
   */
  constructor (html = '') {
    if (sharedWindow === undefined) {
      sharedWindow = new BaseJSDOM('').window
    }
    const { DOMParser, XMLSerializer } = sharedWindow
    const document = new DOMParser().parseFromString(html, 'text/html')
    this.window = { document, XMLSerializer }
    this.window.window = this.window
  }

  /**
   * Serializes the DOM back to a string
   *
   * @returns String
   */
  serialize () {
    const { document } = this.window
    return (document.doctype ? `<!DOCTYPE ${document.doctype.name}>` : '') +
      document.documentElement.outerHTML
  }
}
