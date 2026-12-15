import fs from 'node:fs'
import path from 'node:path'

export function getTestUrls() {
  return JSON.parse(
    fs.readFileSync(
      path.resolve('_tests/helpers/publication-urls.json'),
      'utf8'
    )
  )
}