import path from 'node:path'

/**
 * Eleventy configuration paths
 * @see https://www.11ty.dev/docs/config/#configuration-options
 *
 * Resolve the absolute path to the Eleventy configuration module,
 * `eleventyRoot` is _relative_ to `main.js`, the CLI entry point.
 * Both `input` and `output` are _relative_ to the `config` module.
 *
 * @todo
 * - refactor the paths module as a concern of the `lib/quire` module
 * - refactor resolving an absolute path to the correct eleventy version root;
 *   this needs to use the correct `quire-11ty` version for the project
 *   and correctly resolve the path to the target of the 'latest' symlink
 */
export const projectRoot = process.cwd()

/**
 * Use the publication root as the Eleventy configuration root.
 * @todo refactor how and *when* the eleventyRoot is determined:
 *  - we only need eleventyRoot for cli commands that run 11ty
 *  - paths module is a concern of the `quire` module
 *  - global quire-cli installation
 *  - local quire-cli installation
 *
 *  For an excellent developer experience, the quire-11ty code should be
 *  installed into an `11ty` or `quire-11ty` directory in the `projectRoot`
 *  this will allow us to more easily manage symlinks for local development
 *  using unpublished `quire-11ty` code.
 *  @example
 *  ```sh
 *  blargh/
 *    .git/
 *    .gitignore
 *    .node-version
 *    .quire-version
 *    11ty@ --> /Users/mph/Code/Getty/quire/packages/11ty
 *    content/
 *    CHANGELOG.md
 *    LICENSE
 *    README.md
 *    package.json
 *    package-lock.json
 *  ```
 *  Installing to a directory will allow more cleanly `eject` and `uneject`
 *  using a symlink or single directory `rm -rf`.
 *  Should the `11ty` directory be a dot directory to hide the complexity from
 *  users or should it be visible to be more explicit when project is ejected?
 */
export const eleventyRoot = projectRoot

const inputDir = path.join(projectRoot, 'content')

export default {
  /**
   * An abolsute path to eleventy config module
   */
  config: path.join(eleventyRoot, '.eleventy.js'),
  /**
   * Paths _relative to_ the eleventy config module
   */
  input: path.relative(eleventyRoot, inputDir),
  output: path.relative(eleventyRoot, path.join(projectRoot, '_site')),
  epub: path.relative(eleventyRoot, path.join(projectRoot, '_epub')),
  /**
   * Paths _relative to_ the `input` directory
   */
  data: '_computed',
  includes: path.relative(inputDir, path.join(eleventyRoot, '_includes')),
  layouts: path.relative(inputDir, path.join(eleventyRoot, '_layouts')),
  public: './public',
}
