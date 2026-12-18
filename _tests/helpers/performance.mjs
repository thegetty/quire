import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PerformanceObserver, constants } from 'node:perf_hooks';
import { getHeapStatistics } from 'node:v8';
import { stripVTControlCharacters } from 'node:util';
import Eleventy from '@11ty/eleventy';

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

  if (budget && averageTime > budget) {
    console.error(`Average Execution time (${averageTime}) is over time budget ${budget}`)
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
  const { obs, gcCount } = setupPerformanceObserver();

  // Intercept stdout inside the worker to capture Eleventy's PERF logs
  const perfLogs = getPerformanceLogsFromConsole();
  const initialHeap = getHeapStatistics();
  const start = performance.now();

  await runEleventy(isBuild);

  const elapsed = (performance.now() - start).toFixed(4);
  const postRunHeap = getHeapStatistics();
  obs.disconnect();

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
      gc_count: gcCount,
      details,
    },
  });

  // Force-kill this child process immediately so lingering watchers/sockets don't hang
  process.exit(0);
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
  return { obs, gcCount };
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
 * @param {Array} runInfo 
 * 
 * @returns {Float} the average time
 */
function printComparisonTable(runInfo) {
  const toMB = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

  // Collect all unique PERF metric names across every run
  const allPerfKeys = Array.from(
    new Set(runInfo.flatMap((run) => Object.keys(run.details || {})))
  ).sort();

  const tableRows = [];

  // 1. Add top-level summary metrics
  const summaryMetrics = [
    { label: 'Total Elapsed', getValue: (r) => `${r.elapsed_ms} ms` },
    { label: 'Initial Heap', getValue: (r) => toMB(r.initial_heap) },
    { label: 'Post-Run Heap', getValue: (r) => toMB(r.post_heap) },
    { label: 'Net Heap Delta', getValue: (r) => toMB(r.used_heap_size) },
    { label: 'GC Cycles', getValue: (r) => r.gc_count },
  ];

  let totalTime = 0;
  for (const metric of summaryMetrics) {
    const row = { Metric: metric.label };
    runInfo.forEach((run, idx) => {
      totalTime += parseFloat(run.elapsed_ms);
      row[`Run ${idx + 1}`] = metric.getValue(run);
    });
    tableRows.push(row);
  }
  let averageTime = totalTime / parseFloat(tableRows.length);

  // 2. Add Eleventy PERF breakdown metrics
  for (const key of allPerfKeys) {
    const row = { Metric: `PERF: ${key}` };
    runInfo.forEach((run, idx) => {
      const detail = run.details?.[key];
      row[`Run ${idx + 1}`] = detail
        ? `${detail.duration_ms.toFixed(2)}ms (${detail.count}x)`
        : '—';
    });
    tableRows.push(row);
  }

  console.log('\n=== Side-by-Side Run Comparison ===');
  console.table(tableRows);
  averageTime = averageTime.toFixed(3)
  console.log(`Average Execution Time: ${averageTime} ms`)
  return averageTime;
}
