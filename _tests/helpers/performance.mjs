import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PerformanceObserver, constants } from 'node:perf_hooks';
import { GCProfiler, getHeapStatistics } from 'node:v8';
import { stripVTControlCharacters } from 'node:util';
import Eleventy from '@11ty/eleventy';
import fs from "node:fs"
process.env.QUIRE_ENABLE_PERFORMANCE_METRICS=true; 

const isWorker = process.argv.includes('--worker');
const isBuild = process.argv.includes('--build');


let budget = undefined;

// capture the maximum average time
process.argv.forEach(arg => {
  const key = "--fail-after";
  if (arg.startsWith(key)) {
    budget = parseFloat(arg.substring(key.length+1));
  }
})

if (isWorker) {
  runWorker().catch((err) => {
    console.error('Worker error:', err);
    process.exit(1);
  });
} else {
   runCoordinator().catch((err) => {
    console.error('Coordinator error:', err);
    process.exit(1);
  });
}


/**
 * Runs the main process that coordinates the workers and tracks the results
 * 
 * @async
 */
async function runCoordinator() {
  const runInfo = [];
  const totalRuns = 4; // Set how many isolated runs you want
  const scriptPath = fileURLToPath(import.meta.url);

  console.log('Starting Eleventy run GC & Heap Profiling...\n');

  for (let i = 1; i <= totalRuns; i++) {
    console.log(`--- Run ${i} of ${totalRuns} ---`);

    const metrics = await new Promise((resolve, reject) => {
      // Spawn a fresh Node process for this run
      const params = ['--worker'];
      if (isBuild) {
        params.push("--build");
      }
      const child = fork(scriptPath, params, {
        // Inherit stdio so you still see live Eleventy & GC logs in real time,
        // plus 'ipc' so the worker can send back the final JSON metrics.
        stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
        env: {
          ...process.env,
          QUIRE_ENABLE_PERFORMANCE_METRICS: true
        }
      });

      let resultData = null;

      child.on('message', (msg) => {
        if (msg.type === 'METRICS') {
          resultData = msg.data;
        }
      });

      child.on('exit', (code) => {
        if (resultData) {
          resolve(resultData);
        } else {
          reject(new Error(`Worker exited prematurely with code ${code}`));
        }
      });

      child.on('error', reject);
    });

    runInfo.push(metrics);
    console.log(
      `Run ${i} finished in ${metrics.elapsed_ms}ms | Post-Run Heap Used: ${(
        metrics.post_heap /
        1024 /
        1024
      ).toFixed(2)} MB\n`
    );
  }

  console.log('Profiling complete. Summary:');
  let averageTime = printComparisonTable(runInfo);

  if (budget) {
    const status = averageTime > budget ? 'FAIL' : 'PASS';
    const percent = ((averageTime / budget) * 100).toFixed(0);
    console.log(`Budget: ${budget} ms | Mean: ${averageTime.toFixed(3)} ms | ${status} (${percent}% of budget)`);
  }

  if (budget && averageTime > budget) {
    console.error(`Average Execution time (${averageTime.toFixed(3)} ms) is over time budget ${budget} ms`)
    process.exit(9);
  }
  
  process.exit(0);
}

/**
 * Runs a worker to run Quire and track the GC and utilization of the results
 * 
 * @async
 * 
 */
async function runWorker() {
  const obs = setupPerformanceObserver();
  const gcProfiler = new GCProfiler();

  // Intercept stdout inside the worker to capture Eleventy's PERF logs
  const perfLogs = getPerformanceLogsFromConsole();
  const initialHeap = getHeapStatistics();
  const start = performance.now();
  gcProfiler.start();

  await runEleventy(isBuild);

  const gcProfile = gcProfiler.stop();
  const elapsed = (performance.now() - start).toFixed(4);
  const postRunHeap = getHeapStatistics();
  obs.disconnect();

  const gc = summarizeGarbageCollection(gcProfile, [
    initialHeap.used_heap_size,
    postRunHeap.used_heap_size,
  ]);

  // Parse logs
  const details = parsePerformanceLogs(perfLogs);

  // Send collected metrics back to the parent process
  process.send({
    type: 'METRICS',
    data: {
      elapsed_ms: elapsed,
      initial_heap: initialHeap.used_heap_size,
      post_heap: postRunHeap.used_heap_size,
      used_heap_size: postRunHeap.used_heap_size - initialHeap.used_heap_size,
      peak_heap: gc.peakHeap,
      gc_count: gc.total,
      gc_major: gc.major,
      gc_minor: gc.minor,
      gc_incremental: gc.incremental,
      details,
    },
  });

  // Force-kill this child process immediately so lingering watchers/sockets don't hang
  process.exit(0);
}

/**
 * Summarizes a V8 GC profile: collections by type and the peak heap used
 *
 * @param {Object} profile - result of `GCProfiler.stop()`
 * @param {Array<Number>} heapSamples - other used heap sizes to include, in bytes
 *
 * @returns {Object} { total, major, minor, incremental, peakHeap }
 */
function summarizeGarbageCollection(profile, heapSamples = []) {
  const kinds = {
    MarkSweepCompact: 'major',
    Scavenge: 'minor',
    MinorMarkSweep: 'minor',
    IncrementalMarking: 'incremental',
  };
  const summary = { total: 0, major: 0, minor: 0, incremental: 0, peakHeap: Math.max(...heapSamples) };

  for (const { gcType, beforeGC, afterGC } of profile?.statistics ?? []) {
    summary.total++;
    if (kinds[gcType]) summary[kinds[gcType]]++;
    summary.peakHeap = Math.max(
      summary.peakHeap,
      beforeGC.heapStatistics.usedHeapSize,
      afterGC.heapStatistics.usedHeapSize
    );
  }
  return summary;
}

/**
 * Parses the console logs for performance entries
 * 
 * @param {array} perfLogs - the console output
 * 
 * @returns  {object}
 */
function parsePerformanceLogs(perfLogs) {
  const details = {};
  const regex = /^.+PERF:\s+(?<name>\w+)\s+\(ran\s+(?<count>\d+)\)\s+for a total of\s+(?<duration>[\d.]+)/;

  for (const line of perfLogs) {
    const match = line.match(regex);
    if (match?.groups) {
      const { name, count, duration } = match.groups;
      details[name] = {
        count: parseInt(count, 10),
        duration_ms: parseFloat(duration),
      };
    }
  }
  return details;
}

/**
 * Sets up the Performance Observer
 * 
 * Logs each garbage collection as it happens; counts for the run summary
 * come from the GC profile in `runWorker`
 *
 * @returns {PerformanceObserver} - the performance observer
 */
function setupPerformanceObserver() {
  const GC_KINDS = {
    [constants.NODE_PERFORMANCE_GC_MAJOR]: 'Major (Mark-Sweep-Compact)',
    [constants.NODE_PERFORMANCE_GC_MINOR]: 'Minor (Scavenge)',
    [constants.NODE_PERFORMANCE_GC_INCREMENTAL]: 'Incremental',
    [constants.NODE_PERFORMANCE_GC_WEAKCB]: 'Weak Callbacks',
  };

  let gcCount = 0;
  const toMB = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

  const obs = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      gcCount++;
      const kind = GC_KINDS[entry.detail?.kind] || 'Unknown';
      const duration = entry.duration.toFixed(2);
      const heap = getHeapStatistics();

      console.log(
        `[GC #${gcCount}] Type: ${kind.padEnd(28)} | ` +
        `Duration: ${duration.padStart(6)}ms | ` +
        `Used Heap: ${toMB(heap.used_heap_size).padStart(9)} | ` +
        `Total Heap: ${toMB(heap.total_heap_size).padStart(9)}`
      );
    }
  });

  obs.observe({ entryTypes: ['gc'] });
  return obs;
}

/**
 * Extracts out the performance logs from the console logs
 * 
 * @returns {array}
 */
function getPerformanceLogsFromConsole() {
  const perfLogs = [];
  const originalWrite = process.stdout.write.bind(process.stdout);

  process.stdout.write = (chunk, encoding, callback) => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString();
    const cleanText = stripVTControlCharacters(text);

    if (cleanText.includes('PERF') ||
      (cleanText.includes('Copied') && cleanText.includes('Wrote'))) {
      const lines = cleanText.split('\n').filter((line) => line.includes('PERF'));
      perfLogs.push(...lines);
    }

    return originalWrite(chunk, encoding, callback);
  };
  return perfLogs;
}

/**
 * Runs eleventy
 * 
 * @async
 */
async function runEleventy(runBuild) {
  let resolveServerReady;
  const serverReadyPromise = new Promise((resolve) => {
    resolveServerReady = resolve;
  });

  const elev = new Eleventy('.', '_site', {
    runMode: 'serve',
    config: function (eleventyConfig) {
      eleventyConfig.setServerOptions({
        ready: function (server) {
          const url = server.getServerUrl('localhost');
          resolveServerReady({ server, url });
        },
      });
    },
  });

  await elev.init();
  if (runBuild) {
    await elev.write()
    console.log(`Eleventy is fully built`);
  } else {
    await elev.watch();
    await elev.serve();
    const { url, server } = await serverReadyPromise;
    console.log(`Eleventy is fully built and serving at ${url}`);
    await elev.stopWatch();
    
    try {
      await server.close();
    } catch (e) {}
  }

}

/**
 * Prints out the full comparison table and summarizes the average output time
 *
 * Each row is one metric, with its unit in the label and plain numbers in the
 * cells, followed by the mean, min, max, and spread ((max - min) / mean) across
 * runs. Eleventy PERF steps are sorted slowest first, each followed by a row
 * with its call count unless the step ran exactly once in every run. A run
 * without a value is left blank and out of that row's statistics.
 *
 * @param {Array} runInfo
 *
 * @returns {Number} the average elapsed time of a run, in ms
 */
function printComparisonTable(runInfo) {
  const MB = 1024 * 1024;
  const round = (value, decimals) => Number(value.toFixed(decimals));

  /**
   * @param {Array<Number|undefined>} values - one value per run
   * @param {Number} decimals
   * @returns {Object} table row: Run 1..n, Mean, Min, Max, Spread %
   */
  const statsRow = (values, decimals) => {
    const row = {};
    values.forEach((value, idx) => {
      if (value !== undefined) row[`Run ${idx + 1}`] = round(value, decimals);
    });
    const present = values.filter((value) => value !== undefined);
    const mean = present.reduce((sum, value) => sum + value, 0) / present.length;
    const min = Math.min(...present);
    const max = Math.max(...present);
    // Whole-number rows (counts) still show a fractional mean
    row.Mean = round(mean, Math.max(decimals, 1));
    row.Min = round(min, decimals);
    row.Max = round(max, decimals);
    row['Spread %'] = mean ? round(((max - min) / mean) * 100, 1) : 0;
    return { row, mean };
  };

  const rows = {};

  // 1. Top-level summary metrics
  const elapsed = statsRow(runInfo.map((run) => parseFloat(run.elapsed_ms)), 2);
  rows['Elapsed (ms)'] = elapsed.row;
  rows['Initial Heap (MB)'] = statsRow(runInfo.map((run) => run.initial_heap / MB), 2).row;
  rows['Post-Run Heap (MB)'] = statsRow(runInfo.map((run) => run.post_heap / MB), 2).row;
  rows['Net Heap Delta (MB)'] = statsRow(runInfo.map((run) => run.used_heap_size / MB), 2).row;
  rows['Peak Heap (MB)'] = statsRow(runInfo.map((run) => run.peak_heap / MB), 2).row;
  rows['GC Total'] = statsRow(runInfo.map((run) => run.gc_count), 0).row;
  rows['GC Major (mark-sweep)'] = statsRow(runInfo.map((run) => run.gc_major), 0).row;
  rows['GC Minor (scavenge)'] = statsRow(runInfo.map((run) => run.gc_minor), 0).row;
  rows['GC Incremental (marking)'] = statsRow(runInfo.map((run) => run.gc_incremental), 0).row;

  // 2. Eleventy PERF breakdown, slowest step first
  const perfKeys = Array.from(
    new Set(runInfo.flatMap((run) => Object.keys(run.details || {})))
  );
  const perfSteps = perfKeys
    .map((key) => {
      const counts = runInfo.map((run) => run.details?.[key]?.count);
      return {
        key,
        duration: statsRow(runInfo.map((run) => run.details?.[key]?.duration_ms), 2),
        calls: statsRow(counts, 0),
        // A step that ran exactly once in every run gets no calls row
        ranOnce: counts.every((count) => count === undefined || count === 1),
      };
    })
    .sort((a, b) => b.duration.mean - a.duration.mean);

  for (const { key, duration, calls, ranOnce } of perfSteps) {
    rows[`PERF ${key} (ms)`] = duration.row;
    if (!ranOnce) rows[`PERF ${key} (calls)`] = calls.row;
  }

  console.log('\n=== Side-by-Side Run Comparison ===');
  console.table(rows);
  console.log(`Average Execution Time: ${elapsed.mean.toFixed(3)} ms`)
  let mode = 'preview';
  if (isBuild) {
    mode = 'build';
  }
    try {
      fs.writeFileSync(`Quire_perf_${mode}_${performance.now()}.json`, JSON.stringify(rows, null, 2), 'utf8')
    } catch (e) {
      logger.error(`Error writing out performance log data ${e}}`)
    }
  return elapsed.mean;
}
