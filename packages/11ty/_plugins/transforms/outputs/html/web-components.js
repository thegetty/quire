import fs from 'fs-extra'
import path from 'node:path'

/**
 * An Eleventy transform function to register web component modules in <head>
 *
 * @param      {Object}  root  Parsed document root (node-html-parser HTMLElement)
 * @return     {Object}  the root, modified in place
 */
export default function (root) {
  const webComponentPath = path.resolve('_includes', 'web-components')

  const webComponentModulePaths = fs
    .readdirSync(webComponentPath, { withFileTypes: true })
    .reduce((modulePaths, filePath) => {
      if (filePath.isDirectory()) {
        modulePaths.push(
          path.join('_assets', 'javascript', filePath.name, 'index.js')
        )
      }

      return modulePaths
    }, [])

  const head = root.querySelector('head')
  if (!head) return root

  const scriptTags = webComponentModulePaths
    .map((modulePath) => `<script type="module" src="/${modulePath}"></script>`)
    .join('')
  head.insertAdjacentHTML('beforeend', scriptTags)

  return root
}
