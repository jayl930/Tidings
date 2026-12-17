/** Debug trace, on when the page has localStorage['gb-debug'] = '1'. */
let on: boolean | undefined;
export function dbg(...args: unknown[]) {
  if (on === undefined) {
    try {
      on = localStorage.getItem('gb-debug') === '1';
    } catch {
      on = false;
    }
  }
  if (on) console.info('[gmail-bundles] dbg', Math.round(performance.now()), ...args);
}

/**
 * Where a slow frame of ours went, with the debug trace on: `lap('name')`
 * after each step of a long task, `laps('what')` at its end logs the steps
 * when it took over a frame. Off, it costs one check. Live profiling can't
 * see a content script (Chrome leaves it out of long-frame reports), so this
 * is how an open email's frame is split up in real Gmail (QA 2026-12-17).
 */
let lapAt = 0;
let lapList: string[] = [];
export function lapStart() {
  if (on === false) return;
  if (on === undefined) {
    try {
      on = localStorage.getItem('gb-debug') === '1';
    } catch {
      on = false;
    }
  }
  if (!on) return;
  lapAt = performance.now();
  lapList = [];
}
export function lap(name: string) {
  if (!on || !lapAt) return;
  const now = performance.now();
  const d = now - lapAt;
  if (d >= 2) lapList.push(`${name} ${Math.round(d)}`);
  lapAt = now;
}
export function laps(what: string, start: number) {
  if (!on || !lapAt) return;
  lap('rest');
  const total = performance.now() - start;
  if (total >= 16) dbg('slow', what, Math.round(total), 'ms:', lapList.join(', '));
  lapAt = 0;
}

/** With the debug trace on: logs `what` when it took 4ms or more since `start` (performance.now()). */
export function slow(what: string, start: number) {
  if (!on) return;
  const d = performance.now() - start;
  if (d >= 4) dbg('slow', what, Math.round(d), 'ms');
}
