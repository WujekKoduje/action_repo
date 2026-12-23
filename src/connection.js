/* Is this visitor on a slow connection?

   Chrome, Edge and Samsung Internet say so themselves, and pass on the wish to
   save data. Safari and Firefox don't, so the speed is also measured: how fast
   did the last few files of this page come in? Nothing extra is downloaded. */
const SLOW_BYTES_PER_MS = 125; // 1 Mbit/s: a full photo takes well over a second
const RECENT = 8; // files; a phone that finds better signal is fast again soon
const ENOUGH = 60 * 1024; // bytes needed before a measurement says anything
const MIN_FILE = 20 * 1024; // smaller files measure the delay, not the speed

const recent = [];

function note(entry) {
  // transferSize is 0 when the file came from the cache.
  if (!entry.transferSize || !(entry.encodedBodySize >= MIN_FILE)) return;
  if (!entry.responseStart || entry.responseEnd <= entry.responseStart) return;
  recent.push({ from: entry.responseStart, to: entry.responseEnd, bytes: entry.encodedBodySize });
  if (recent.length > RECENT) recent.shift();
}

try {
  new PerformanceObserver((list) => list.getEntries().forEach(note)).observe({
    type: 'resource',
    buffered: true,
  });
} catch {
  /* no measuring in this browser: treated as fast */
}

// Bytes per millisecond while anything was arriving. Files that arrive side by
// side share the line, so their time counts once.
export function speedOf(files) {
  let bytes = 0;
  let busy = 0;
  let end = -Infinity;
  [...files].sort((a, b) => a.from - b.from).forEach((f) => {
    bytes += f.bytes;
    busy += Math.max(0, f.to - Math.max(f.from, end));
    end = Math.max(end, f.to);
  });
  return bytes < ENOUGH ? null : bytes / Math.max(busy, 1);
}

export function isSlow() {
  const c = navigator.connection;
  if (c?.saveData || /(^|-)[23]g$/.test(c?.effectiveType || '')) return true;
  const speed = speedOf(recent);
  return speed != null && speed < SLOW_BYTES_PER_MS;
}
