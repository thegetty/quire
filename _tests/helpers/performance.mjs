import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PerformanceObserver, constants } from 'node:perf_hooks';
import { getHeapStatistics } from 'node:v8';
import { stripVTControlCharacters } from 'node:util';
import Eleventy from '@11ty/eleventy';
import test from 'ava'

const isWorker = process.argv.includes('--worker');
let workPromise = undefined;
if (isWorker) {
  runWorker().catch((err) => {
    console.error('Worker error:', err);
    process.exit(1);
  });
} else {
  worker = runCoordinator();
}

test.runIf(worker != undefined)("run performance test for worker", async (t) => {
    if (worker) {
     try {
       const averageTime = await worker;
       const budget = 1000;
        if (averageTime < budget) {
          t.fail(`average test execution took longer than performance budget ${budget}`);
      } catch (err) {
         console.error('Coordinator error:', err);
      }
    }
});

// ============================================================================
// COORDINATOR (Main Process)
// ============================================================================
async function runCoordinator() {
  const runInfo = [];
  const totalRuns = 4; // Set how many isolated runs you want
  const scriptPath = fileURLToPath(import.meta.url);

  console.log('Starting Eleventy run GC & Heap Profiling...\n');

  for (let i = 1; i <= totalRuns; i++) {
    console.log(`--- Run ${i} of ${totalRuns} ---`);

    const metrics = await new Promise((resolve, reject) => {
      // Spawn a fresh Node process for this run
      const child = fork(scriptPath, ['--worker'], {
        // Inherit stdio so you still see live Eleventy & GC logs in real time,
        // plus 'ipc' so the worker can send back the final JSON metrics.
        stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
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
  console.log(JSON.stringify(runInfo, null, 2));
  printComparisonTable(runInfo);

  
  process.exit(0);
}

// ============================================================================
// WORKER (Child Process - Isolated V8 Heap & Event Loop)
// ============================================================================
async function runWorker() {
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

  // Intercept stdout inside the worker to capture Eleventy's PERF logs
  const perfLogs = [];
  const originalWrite = process.stdout.write.bind(process.stdout);

  process.stdout.write = (chunk, encoding, callback) => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString();
    const cleanText = stripVTControlCharacters(text);

    if (
      cleanText.includes('PERF') ||
      (cleanText.includes('Copied') && cleanText.includes('Wrote'))
    ) {
      const lines = cleanText.split('\n').filter((line) => line.includes('PERF'));
      perfLogs.push(...lines);
    }

    return originalWrite(chunk, encoding, callback);
  };

  const initialHeap = getHeapStatistics();
  const start = performance.now();

  await startEleventyServer();

  const elapsed = (performance.now() - start).toFixed(4);
  const postRunHeap = getHeapStatistics();
  obs.disconnect();

  // Parse PERF logs safely
  const details = {};
  const regex =
    /^.+PERF:\s+(?<name>\w+)\s+\(ran\s+(?<count>\d+)\)\s+for a total of\s+(?<duration>[\d.]+)/;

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

async function startEleventyServer() {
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
  await elev.watch();
  await elev.serve();

  const { url, server } = await serverReadyPromise;
  console.log(`Eleventy is fully built and serving at ${url}`);

  await elev.stopWatch();
  try {
    await server.close();
  } catch (e) {}
}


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
      totalTime += run.elapsed_ms;
      row[`Run ${idx + 1}`] = metric.getValue(run);
    });
    tableRows.push(row);
  }
  const averageTime = totalTime / tableRows.length;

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
  return averageTime;
}
