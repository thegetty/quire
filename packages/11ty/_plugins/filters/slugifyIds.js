/**
 * Slugify all ids in a DOM
 *
 * @param   {Object}   HTML Document element
 * @param   {Function} slugifyFn Function to slugify ids strings
 */
export default (documentElement, eleventyConfig) => {
  const slugify = eleventyConfig.getFilter('slugify')

  Array
    .from(documentElement.querySelectorAll('[id]'))
    .forEach((element) => {
      element.setAttribute('id', slugify(element.getAttribute('id')))
    })
}
