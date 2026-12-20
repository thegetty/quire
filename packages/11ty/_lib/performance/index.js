import { performance, PerformanceMark } from 'node:perf_hooks'

/**
 * Helper to initialize the performance timer
 *
 * Returns a start mark to pass to `markPerformanceEnd`, so each call is timed
 * from its own start even when calls with the same key overlap. The mark is
 * not added to the global performance timeline, so nothing accumulates.
 *
 * @param {string} key - the performance tracking key
 * @return {PerformanceMark|undefined} undefined when metrics are disabled
 */
export function markPerformanceStart (key) {
  if (!process.env?.QUIRE_ENABLE_PERFORMANCE_METRICS) {
    return
  }
  return new PerformanceMark(key)

  // we could use this instead...
  // const bench = eleventyConfig.benchmarkManager.get("Quire");
  // const customTask = bench.get(key)
  // customTask.before()
  // return customTask
}

/**
 * Helper to terminate the performance timer and log the entry
 *
 * The measure and log entry are named after the start mark's key.
 *
 * @param {Object}  EleventyConfig - the eleventy config
 * @param {PerformanceMark} startMark - the mark returned by `markPerformanceStart`
 *
 */
export function markPerformanceEnd (eleventyConfig, startMark) {
  if (!startMark) return

  const { name: key, startTime } = startMark
  const measure = performance.measure(key, { start: startTime })
  performance.clearMeasures(key)

  if (eleventyConfig.globalData._quire_logging === undefined) {
    eleventyConfig.globalData._quire_logging = {}
  }
  if (eleventyConfig.globalData._quire_logging[key] === undefined) {
    eleventyConfig.globalData._quire_logging[key] = []
  }
  eleventyConfig.globalData._quire_logging[key].push(measure.duration.toFixed(4))
}
