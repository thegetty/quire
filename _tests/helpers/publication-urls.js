import fs from 'node:fs'
import path from 'node:path'

/**
 * @function getTestUrls
 *  * 
 * @returns {Array} All the URLs from the JSON file of URLs generated in
 * publication-setup.js
 * 
 **/ 
export function getTestUrls() {
  return JSON.parse(
    fs.readFileSync(
      path.resolve('_tests/helpers/publication-urls.json'),
      'utf8'
    )
  );
}