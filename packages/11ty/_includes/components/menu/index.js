import { html } from '#lib/common-tags/index.js'

const navigationCache = new WeakMap()

/**
 * Menu
 *
 * This controls the global table of contents for the publication, which is
 * available on all pages. For users with Javascript enabled, this menu is hidden
 * by default. Users with JS disabled will always see the menu in its expanded state.
 *
 * @param      {Object}  eleventyConfig
 * @param      {Object}  params
 */
export default function (eleventyConfig) {
  const citation = eleventyConfig.getFilter('citation')
  const copyright = eleventyConfig.getFilter('copyright')
  const eleventyNavigation = eleventyConfig.getFilter('eleventyNavigation')
  const linkList = eleventyConfig.getFilter('linkList')
  const menuHeader = eleventyConfig.getFilter('menuHeader')
  const menuList = eleventyConfig.getFilter('menuList')
  const menuResources = eleventyConfig.getFilter('menuResources')

  const { resource_link: resourceLinks } = eleventyConfig.globalData.publication

  /**
    * The navigation tree is the same for every page, so build it once per
    * `collections.menu` array (a new array is created on each build)
    */
  const getNavigation = (menuCollection) => {
    if (!menuCollection) {
      return eleventyNavigation(menuCollection)
    }
    if (!navigationCache.has(menuCollection)) {
      console.log('Building navigation tree for menu collection')
      navigationCache.set(menuCollection, eleventyNavigation(menuCollection))
    }
    return navigationCache.get(menuCollection)
  }

  return function (params) {
    const { collections, pageData } = params

    if (!pageData) return

    const footerLinks = resourceLinks.filter(({ type }) => type === 'footer-link')

    return html`
      <div
        class="quire-menu menu"
        role="banner"
        id="site-menu__inner"
      >
        ${menuHeader({ currentURL: pageData.url })}
        <nav id="nav" class="quire-menu__list menu-list" role="navigation" aria-label="full">
          <h3 class="visually-hidden">Table of Contents</h3>
          ${menuList({ currentURL: pageData.url, navigation: getNavigation(collections.menu) })}
        </nav>

        ${menuResources()}

        <div class="quire-menu__formats">
          <h6>Cite this Page</h6>
          <div class="cite-this">
            <span class="cite-this__heading">
              Chicago
            </span>
            <span class="cite-this__text">
            ${citation({ context: 'page', page: pageData, type: 'chicago' })}
            </span>
          </div>

          <div class="cite-this">
            <span class="cite-this__heading">
              MLA
            </span>
            <span class="cite-this__text">
              ${citation({ context: 'page', page: pageData, type: 'mla' })}
            </span>
          </div>
        </div>

        <footer class="quire-menu__footer" role="contentinfo">
          ${copyright()}
          ${linkList({ links: footerLinks, classes: ['menu-list'] })}
        </footer>
      </div>
    `
  }
}
