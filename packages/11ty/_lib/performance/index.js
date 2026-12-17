import { performance } from 'node:perf_hooks'

/**
 * Helper to initialize the performance timer
 *
 * @param {string} key - the performance tracking key
 */
export function markPerformanceStart (key) {
  performance.mark(`${key}Start`)

  // we could use this instead...
  // const bench = eleventyConfig.benchmarkManager.get("Quire");
  // const customTask = bench.get(key)
  // customTask.before()
  // return customTask
}

/**
 * Helper to terminate the performance timer and log the entry
 *
 * @param {string} key - the performance tracking key
 * @param {Object}  EleventyConfig - the eleventy config
 */
export function markPerformanceEnd (key, eleventyConfig) {
  performance.mark(`${key}End`)
  performance.measure(key, `${key}Start`, `${key}End`)
  const measure = performance.getEntriesByName(key)[0]

  if (process.env.QUIRE_ENABLE_PERFORMANCE_METRICS ? true : undefined === false) {
    return
  }

  if (eleventyConfig.globalData._quire_logging === undefined) {
    eleventyConfig.globalData._quire_logging = {}
  }
  if (eleventyConfig.globalData._quire_logging[key] === undefined) {
    eleventyConfig.globalData._quire_logging[key] = []
  }
  eleventyConfig.globalData._quire_logging[key].push(measure.duration.toFixed(4))
}
