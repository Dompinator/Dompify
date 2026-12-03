// Shared "radio clock".
//
// Every station is a 24/7 broadcast: what you hear is computed purely from wall-clock
// time (see universalSync.ts). That only lines listeners up if their clocks agree, and
// many devices are off by several seconds. This module measures how far this device is
// from the server's clock (via the HTTP `Date` header of our own host) and exposes
// `syncNow()`, which every sync calculation uses instead of `Date.now()`.

let offsetMs = 0;

// The Date header only has 1 s resolution, so small differences are noise. Only
// correct devices that are clearly off; accurate clocks are left untouched.
const APPLY_THRESHOLD_MS = 2000;
const SAMPLE_COUNT = 5;

/** Current time in the shared broadcast timeline (ms since epoch). */
export function syncNow(): number {
  return Date.now() + offsetMs;
}

async function sampleOffsetMs(): Promise<number | null> {
  try {
    const url = `${location.href.split('#')[0].split('?')[0]}?_clk=${Date.now()}`;
    const t0 = Date.now();
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    const t1 = Date.now();
    const header = res.headers.get('date');
    if (!header) return null;
    const serverMs = Date.parse(header);
    if (!Number.isFinite(serverMs)) return null;
    // `Date` is floored to the second, so the true instant is ~500 ms later on average.
    return serverMs + 500 - (t0 + t1) / 2;
  } catch {
    return null;
  }
}

export async function refreshServerClock(): Promise<void> {
  const samples: number[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const s = await sampleOffsetMs();
    if (s !== null) samples.push(s);
    await new Promise((r) => setTimeout(r, 250));
  }
  if (samples.length < 3) return; // not enough data: keep the previous offset
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)];
  offsetMs = Math.abs(median) >= APPLY_THRESHOLD_MS ? Math.round(median) : 0;
}
