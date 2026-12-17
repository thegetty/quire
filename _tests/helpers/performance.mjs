import { PerformanceObserver, constants } from 'node:perf_hooks';
import { getHeapStatistics } from 'node:v8';
import { stripVTControlCharacters } from 'node:util';
import Eleventy from "@11ty/eleventy";




/**
 * SET UP Garbage Collection Debug info
 */

// Map GC kind constants to human-readable names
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
    
    // Snapshot the current V8 heap statistics immediately after GC
    const heap = getHeapStatistics();

    console.log(
      `[GC #${gcCount}] Type: ${kind.padEnd(28)} | ` +
      `Duration: ${duration.padStart(6)}ms | ` +
      `Used Heap: ${toMB(heap.used_heap_size).padStart(9)} | ` +
      `Total Heap: ${toMB(heap.total_heap_size).padStart(9)}`
    );
  }
});

// Start observing 'gc' performance entries
obs.observe({ entryTypes: ['gc'] });


/**
 * extract the performance log data from the console
 */
let perfLogs = [];
// Helper to inspect chunks written to stdout/stderr
function interceptStream(stream) {
  const originalWrite = stream.write.bind(stream);

  stream.write = (chunk, encoding, callback) => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString();
    // Remove Chalk's ANSI color codes so string matching is reliable
    const cleanText = stripVTControlCharacters(text);

    if (cleanText.includes('PERF') || (cleanText.includes("Copied") && cleanText.includes("Wrote"))) {
      // Split by newline in case multiple log lines were flushed together
      const lines = cleanText.split('\n').filter((line) => line.includes('PERF'));
      perfLogs.push(...lines);
    }

    // Pass the original colored output through to your terminal as normal
    return originalWrite(chunk, encoding, callback);
  };
}

// Hook into both stdout (console.log) and stderr (console.error / debug logs)
interceptStream(process.stdout);




/**
 * run 11ty
 */
async function startEleventyServer() {
  let resolveServerReady;
  const serverReadyPromise = new Promise((resolve) => {
    resolveServerReady = resolve;
  });

  const elev = new Eleventy(".", "_site", {
    runMode: "serve",
    config: function (eleventyConfig) {
      eleventyConfig.setServerOptions({
        // Fires once the server has initialized and is ready for HTTP requests
        ready: function (server) {
          const url = server.getServerUrl("localhost");
          resolveServerReady({ server, url });
        },
      });


    },
  });


  // 1. Initialize configuration and template engine
  await elev.init();

  // 2. Run the initial build and start watching for file changes
  await elev.watch();

  // 3. Start the HTTP dev server
  await elev.serve();

  // Wait until the dev server reports it is listening
  const { url, server } = await serverReadyPromise;
  console.log(`Eleventy is fully built and serving at ${url}`);
  await elev.stopWatch();
  try {
    await server.close();
  } catch(e) {}

  // FIXME: cannot get 11ty to completely be killed

}

async function main() {
  const runInfo = [];
  console.log('Starting Eleventy run GC & Heap Profiling...\n');
  
  const initialHeap = getHeapStatistics();
  console.log(`Initial Heap Used: ${toMB(initialHeap.used_heap_size)}\n`);
  // FIXME: multiple runs fail because 11ty cannot be sufficiently killed between runs
  const totalRuns = 1;
  for (let i = 1; i <= totalRuns; i++) {
    perfLogs = [];
    console.log(`--- Run ${i} of ${totalRuns}} ---`);
    const start = performance.now();
    
    await startEleventyServer();

    
    const elapsed = (performance.now() - start).toFixed(4);
    const postRunHeap = getHeapStatistics();
    console.log(`Run ${i} finished in ${elapsed}ms | Post-Run Heap Used: ${toMB(postRunHeap.used_heap_size)}\n`);
    runInfo[runInfo.length] = {
      elapsed_ms: elapsed,
      initial_heap: initialHeap.used_heap_size,
      post_heap: postRunHeap.used_heap_size,
      used_heap_size: postRunHeap.used_heap_size - initialHeap.used_heap_size,
      gc_count: gcCount,
      details: Object.fromEntries(new Map(perfLogs.map(line => {
        const regex = /^.+PERF:\s+(?<name>\w+)\s+\(ran\s+(?<count>\d+)\)\s+for a total of\s+(?<duration>[\d.]+)/;
        const match = line.match(regex);
        const { name, count, duration} = match.groups
        return [name, { count:parseInt(count), duration_ms: parseFloat(duration)}]

      })))
    }
  }

  obs.disconnect();
  // const keys = Array.from(runInfo[0].details.keys());
  // keys.sort()
  // console.log(`run\telapsed\t\tused heap\t|\t` + keys.join('\t'));
  // runInfo.forEach((run, index) => {
  //   let line = `${index}\t${run.elapsed_ms}\t${run.used_heap_size}\t|`;
  //   keys.forEach(key => {
  //     line += `\t${run.details.get(key)?.count} (${run.details.get(key)?.duration_ms}ms)`
  //   });
  //   console.log(line);
  // })
  console.log(JSON.stringify(runInfo, null, 2));

    process.exit(0);
}

main().catch((err) => {
  console.error('Error during profiling run:', err);
  process.exit(1);
});
