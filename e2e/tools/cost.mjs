// What our code costs the browser: the new structure (N), the one in use (U) and Gmail's page without us (P), on the same
// stand-in for Gmail's page (e2e/lib/v2.mjs) with a big mailbox. Not a test: it says numbers, for whoever has to compare.
//   node e2e/tools/cost.mjs <extension dir> <what> [N,U,P] [slowed how many times] [runs]
// what:
//   idle     a minute in which nobody does anything, with the list on show and with an email up (IDLE=<seconds>)
//   keys     one key each: how long until something shows, how much work that is, the longest task
//   start    a tab from its beginning until our list stands, and the work of its first seconds
//   memory   heap, nodes and listeners after a forced collection, at the start and after 300 and 1,000 keys (KEYS=<numbers>;
//            SNAP=<path>: with a picture of the heap each time)
//   mail     mail that comes in, Gmail drawing its list anew, and small changes of Gmail's page all the time
// ROWS=<rows of a page of Gmail's>, MAILS=<how many>, LABELS=<how many>, SPLIT=0: the list alone.
// BY=1: which calls into our scripts took the time. DRAWS=1 (with BY=1): each step of style and layout, and who asked for it.
// PROFILE=1 (keys): which functions, with what they call. DRAWS and PROFILE say names of functions only for a build
// that was not made smaller (a config of vite's with build.minify: false).
//
// Script is counted by the browser's own trace: every call into a script of the extension (its address says so), with all
// that it calls. Layout that such a call forces is within it, and is counted as layout. Times are those of the page's
// thread (what the machine does besides is not in them), but for the time until something shows.
import fs from 'node:fs';
import { ELSEWHERE, fakeGmail, GMAIL, launch, mail, switchTab, until } from '../lib/v2.mjs';

const [, , EXT, WHAT = 'idle', WHO = 'N,U,P', RATE = '1', RUNS = '1'] = process.argv;
// (The fourth word is the folder for pictures of what failed to every other script: here they go to one of the machine's own.)
process.argv.splice(4);
const rate = Number(RATE);
const num = (name, or) => Number(process.env[name] ?? or);
const COUNT = num('MAILS', 150);
const PAGE = num('ROWS', 50);
const NAMES = Array.from({ length: num('LABELS', 30) }, (_, i) => `Label ${String(i + 1).padStart(2, '0')}`);
const MAILS = Array.from({ length: COUNT }, (_, i) => mail(COUNT - i, { unread: i % 3 === 0, starred: i % 11 === 0, important: i % 7 === 0, labels: i % 5 ? [NAMES[i % NAMES.length]] : [] }));
const MODE = { N: '1', U: '0', P: 'none' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mid = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const r1 = (x) => Math.round(x * 10) / 10;

/** A tab with that structure, not loaded yet. */
async function tab(b, who) {
  const page = await b.ctx.newPage();
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, MODE[who]);
  b.serve(await fakeGmail({ mails: MAILS.map((m) => ({ ...m, labels: [...m.labels] })), split: process.env.SPLIT !== '0', page: PAGE >= COUNT ? 0 : PAGE, quirks: { bySelf: 0 }, labels: NAMES, listMs: 400 }));
  const cdp = await b.ctx.newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  return { page, cdp };
}
/** Our list (or Gmail's, where it is used) stands with rows in it. Run in the page. */
const stands = (who) => {
  const rows = document.querySelectorAll(who === 'N' ? '#tidings-list [data-tidings-row]' : 'div[role="main"] tr.zA');
  if (who === 'N') return rows.length > 0 && /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? '');
  return [...rows].some((r) => r.offsetHeight > 0) && (who === 'P' || document.querySelector('gmail-bundles-panel')?.offsetWidth > 0);
};
const titleOf = () => (document.querySelector('#tidings-list > .tidings-head') ?? document.querySelector('gmail-bundles-header'))?.shadowRoot?.querySelector('h1')?.textContent ?? null;
/** The tab is at the whole inbox, and all it does at its start is over. */
async function begin(b, who) {
  const t = await tab(b, who);
  await t.page.goto(GMAIL + '#inbox');
  await until(t.page, stands, who, 60_000);
  await wait(rate > 1 ? 14_000 : 7_000);
  await t.page.locator('div.aeN a[href$="#inbox"]').first().click();
  await t.page.mouse.move(0, 0);
  await t.page.evaluate(() => document.activeElement?.blur());
  await wait(3000);
  return t;
}

// ---- the browser's trace ----
const CATS = 'devtools.timeline,disabled-by-default-devtools.timeline,toplevel' + (process.env.DRAWS ? ',disabled-by-default-devtools.timeline.stack' : '');
async function traced(cdp, during) {
  const events = [];
  const got = (d) => events.push(...d.value);
  cdp.on('Tracing.dataCollected', got);
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { categories: CATS, transferMode: 'ReportEvents' });
  await during();
  await cdp.send('Tracing.end');
  await done;
  cdp.off('Tracing.dataCollected', got);
  return events;
}
const OURS = /^chrome-extension:/;
/** What the page's thread did: the thread with the most calls into Gmail's page or ours. `from`, `to`: only that part, in the trace's microseconds. */
function work(events, from = -Infinity, to = Infinity) {
  const calls = events.filter((e) => e.name === 'FunctionCall' && e.ph === 'X');
  const threads = new Map();
  for (const e of events) if (/^(FunctionCall|TimerFire|FireAnimationFrame|UpdateLayoutTree|Layout)$/.test(e.name)) threads.set(`${e.pid}/${e.tid}`, (threads.get(`${e.pid}/${e.tid}`) ?? 0) + 1);
  const main = [...threads].sort((a, b) => b[1] - a[1])[0]?.[0];
  const on = (e) => `${e.pid}/${e.tid}` === main && e.ts >= from && e.ts < to;
  const took = (e) => (e.tdur ?? e.dur ?? 0) / 1000;
  /** Only the outermost: what lies within another one is in it already. */
  const outer = (list) => {
    let end = -Infinity;
    return list.sort((a, b) => a.ts - b.ts || b.dur - a.dur).filter((e) => e.ts >= end && ((end = e.ts + e.dur), true));
  };
  const all = outer(calls.filter(on));
  const isOurs = (e) => OURS.test(e.args?.data?.url ?? '');
  const ours = outer(calls.filter((e) => on(e) && isOurs(e)));
  const draws = events.filter((e) => on(e) && e.ph === 'X' && /^(UpdateLayoutTree|Layout)$/.test(e.name));
  const inside = (list) => draws.filter((d) => list.some((c) => d.ts >= c.ts && d.ts < c.ts + c.dur));
  const sum = (list) => list.reduce((n, e) => n + took(e), 0);
  const tasks = events.filter((e) => on(e) && e.ph === 'X' && /RunTask$/.test(e.name));
  /** Timers and frames that led to a call into our code. */
  const fires = (name) => events.filter((e) => on(e) && e.ph === 'X' && e.name === name);
  const led = (list) => list.filter((f) => ours.some((c) => c.ts >= f.ts && c.ts < f.ts + f.dur));
  const by = {};
  for (const c of ours) {
    const name = `${c.args.data.functionName || '(a function)'}:${c.args.data.lineNumber}:${c.args.data.columnNumber}`;
    (by[name] ??= [0, 0])[0]++;
    by[name][1] += took(c);
  }
  return {
    'our script': r1(sum(ours) - sum(inside(ours))),
    'our calls': ours.length,
    'all script': r1(sum(all) - sum(inside(all))),
    'style+layout': r1(sum(draws)),
    'of it forced by us': r1(sum(inside(ours))),
    layouts: draws.filter((d) => d.name === 'Layout').length,
    timers: fires('TimerFire').length,
    'our timers': led(fires('TimerFire')).length,
    frames: fires('FireAnimationFrame').length,
    'our frames': led(fires('FireAnimationFrame')).length,
    'longest task': r1(Math.max(0, ...tasks.map(took))),
    'tasks over 50': tasks.filter((t) => took(t) > 50).length,
    // (DRAWS=1: each step of style and layout of more than half a millisecond, how many elements it was about, and where we asked for it.)
    draws: process.env.DRAWS ? draws.filter((d) => took(d) > 0.5).map((d) => { const f = (d.args?.beginData?.stackTrace ?? d.args?.data?.stackTrace ?? []).filter((x) => OURS.test(x.url)).map((x) => `${x.functionName}:${x.lineNumber}`); return `${d.name} ${r1(took(d))} ms, ${d.args?.elementCount ?? d.args?.beginData?.dirtyObjects ?? '?'} elements, at ${Math.round((d.ts - (draws[0]?.ts ?? 0)) / 1000)} ms ${f.slice(0, 6).join(' < ')}`; }) : [],
    by: Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 8).map(([k, [n, ms]]) => `${k} ${n}x ${r1(ms)}`),
    main,
  };
}
/** The middle one of each number. */
function middle(runs) {
  const out = {};
  for (const k of Object.keys(runs[0])) if (typeof runs[0][k] === 'number') out[k] = mid(runs.map((r) => r[k]));
  return out;
}
const line = (what, m) => console.log(`${what.padEnd(34)} ${Object.entries(m).map(([k, v]) => `${k} ${v}`).join(' | ')}`);
const parts = (runs) => (process.env.BY || process.env.PROFILE) && console.log('      ' + (runs.at(-1).by ?? []).join('\n      '));

// ---- an idle minute ----
async function idle(who) {
  const secs = num('IDLE', 60);
  const found = { list: [], email: [] };
  for (let i = 0; i < Number(RUNS); i++) {
    const b = await launch(EXT);
    const t = await begin(b, who);
    for (const [what, first] of [['list', null], ['email', 'Enter']]) {
      if (first) {
        await t.page.keyboard.press('j');
        await wait(400);
        await t.page.keyboard.press(first);
        await wait(6000);
      }
      await wait(6000);
      found[what].push(work(await traced(t.cdp, () => wait(secs * 1000))));
    }
    await b.close();
  }
  for (const what of ['list', 'email']) line(`${who} idle ${secs}s, ${what}`, middle(found[what])), parts(found[what]);
}

// ---- one key ----
/** What a key can change of what is in sight. Run in the page, in each frame: the first one with something else, and the last. */
const watchFrames = () => {
  const sign = () => {
    const ours = document.getElementById('tidings-list');
    const rows = [...(ours ?? document.querySelector('div[role="main"]') ?? document).querySelectorAll(ours ? '[data-tidings-row]' : 'tr.zA')];
    const at = rows.findIndex((r) => r.classList.contains('btb'));
    const head = (document.querySelector('#tidings-list > .tidings-head') ?? document.querySelector('gmail-bundles-header'))?.shadowRoot?.querySelector('h1')?.textContent;
    const up = [...document.querySelectorAll('div[role="main"] h2.hP')].find((h) => h.isConnected);
    return [rows.length, at, rows[0]?.getAttribute('id') ?? rows[0]?.getAttribute('data-tidings-row'), head, up?.getAttribute('data-thread-perm-id'), document.documentElement.getAttribute('data-tidings-stage'), !!document.getElementById('tidings-picker'), document.querySelectorAll('div[role="main"] .at, #tidings-list .at').length].join('|');
  };
  const from = performance.now();
  const was = sign();
  const me = (window.__cost = { first: null, last: null });
  let seen = was;
  const look = () => {
    if (window.__cost !== me) return;
    const now = sign();
    if (now !== seen) {
      seen = now;
      me.last = performance.now() - from;
      me.first ??= me.last;
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
async function profiled(t, how, ms) {
  await t.cdp.send('Profiler.enable');
  await t.cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await t.cdp.send('Profiler.start');
  await how();
  await wait(ms);
  const { profile } = await t.cdp.send('Profiler.stop');
  const nodes = new Map(profile.nodes.map((n) => [n.id, { ...n, own: 0 }]));
  profile.samples.forEach((id, i) => (nodes.get(id).own += profile.timeDeltas[i] / 1000));
  const total = {};
  const go = (n, above) => {
    const { functionName, url, lineNumber } = n.callFrame;
    const name = OURS.test(url) && functionName ? `${functionName}:${lineNumber + 1}` : null;
    const here = name && !above.has(name) ? new Set([...above, name]) : above;
    let all = n.own;
    for (const c of n.children ?? []) all += go(nodes.get(c), here);
    if (name && !above.has(name)) total[name] = (total[name] ?? 0) + all;
    return all;
  };
  go(nodes.get(profile.nodes[0].id), new Set());
  return Object.entries(total).sort((a, b) => b[1] - a[1]).slice(0, num('TOP', 40)).map(([k, v]) => `${r1(v)} ${k}`);
}
async function oneKey(t, how, ms) {
  if (process.env.PROFILE) return { by: await profiled(t, how, ms) };
  await t.page.evaluate(watchFrames);
  const events = await traced(t.cdp, async () => {
    await how();
    await wait(ms);
  });
  const shown = await t.page.evaluate(() => {
    const got = window.__cost;
    window.__cost = null;
    return [got.first, got.last];
  });
  const w = work(events);
  return { shown: Math.round(shown[0] ?? -1), 'last change': Math.round(shown[1] ?? -1), 'our script': w['our script'], 'all script': w['all script'], 'style+layout': w['style+layout'], 'forced by us': w['of it forced by us'], layouts: w.layouts, 'longest task': w['longest task'], 'tasks over 50': w['tasks over 50'], by: [...w.by, ...w.draws] };
}
const bundleAt = (key) => {
  const row = [...((document.getElementById('tidings-panel') ?? document.querySelector('gmail-bundles-panel'))?.shadowRoot?.querySelectorAll('[data-key]') ?? [])].find((r) => r.getAttribute('data-key') === key);
  row?.scrollIntoView({ block: 'nearest' });
  const r = row?.getBoundingClientRect();
  return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
};
async function keys(who) {
  const found = {};
  const add = (what, one) => {
    (found[what] ??= []).push(one);
    if (process.env.SAY) line(`${who} ${what}`, middle([one])), parts([one]);
  };
  const b = await launch(EXT);
  const t = await begin(b, who);
  const press = (k) => () => t.page.keyboard.press(k);
  const ms = rate > 1 ? 2500 : 1500;
  for (let i = 0; i < Number(RUNS); i++) {
    if (!i) for (let n = 0; n < 3; n++) await press('j')(), await wait(150);
    await wait(1000);
    add('j', await oneKey(t, press('j'), ms));
    // (The stand-in for Gmail's page does not know its keys for an email, and the structure in use leaves them to Gmail: there it is the mouse.)
    const row = await t.page.locator(`${who === 'N' ? '#tidings-list' : 'div[role="main"]'} tr.btb td.a4W`).first().boundingBox();
    add('an email', await oneKey(t, who === 'N' ? press('Enter') : () => t.page.mouse.click(row.x + 60, row.y + row.height / 2), ms));
    await wait(4500);
    if (who === 'N') add('j in the email', await oneKey(t, press('j'), ms)), await wait(4500);
    const back = await t.page.evaluate(() => {
      const b = [...document.querySelectorAll('div.aeH [role="button"]')].find((x) => /^Back/.test(x.title) && x.offsetWidth);
      const r = b?.getBoundingClientRect();
      return r && [r.left + r.width / 2, r.top + r.height / 2];
    });
    add('back to the list', await oneKey(t, who === 'N' ? press('Escape') : async () => (back ? t.page.mouse.click(...back) : t.page.evaluate(() => void (location.hash = '#inbox'))), ms));
    if (who === 'P') continue;
    await wait(1500);
    add('e', await oneKey(t, press('e'), ms));
    await wait(1500);
    add('z', await oneKey(t, press('z'), ms));
    await wait(2500);
    add('l and a pick', await oneKey(t, async () => {
      await press('l')();
      await wait(rate > 1 ? 1500 : 600);
      await t.page.keyboard.type(NAMES[20 + i].slice(-2), { delay: 60 });
      await wait(300);
      await press('Enter')();
    }, ms));
    await press('Escape')();
    await wait(2500);
    {
      const at = await t.page.evaluate(bundleAt, `label:${NAMES[i + 1]}`);
      if (at) add('a click on a bundle', await oneKey(t, () => t.page.mouse.click(...at), ms));
      await wait(1500);
      const link = await t.page.locator('div.aeN a[href$="#inbox"]').first().boundingBox();
      add('to the inbox', await oneKey(t, () => t.page.mouse.click(link.x + link.width / 2, link.y + link.height / 2), ms));
      await t.page.evaluate(() => document.activeElement?.blur());
      await t.page.mouse.move(0, 0);
      await wait(1500);
    }
  }
  await b.close();
  for (const [what, runs] of Object.entries(found)) line(`${who} ${what}`, middle(runs)), parts(runs);
}

// ---- the start of a tab ----
async function start(who) {
  const found = [];
  const b = await launch(EXT);
  for (let i = 0; i < Number(RUNS); i++) {
    const t = await tab(b, who);
    let stood = 0;
    const events = await traced(t.cdp, async () => {
      await t.page.goto(GMAIL + '#inbox', { waitUntil: 'commit' });
      await until(t.page, stands, who, 60_000);
      await t.page.evaluate(() => performance.mark('cost-stands'));
      stood = await t.page.evaluate(() => performance.now());
      await wait(rate > 1 ? 12_000 : 6_000);
    });
    const at = Math.max(...events.filter((e) => e.name === 'cost-stands' || e.args?.data?.message === 'cost-stands').map((e) => e.ts), -Infinity);
    const until_ = work(events, -Infinity, at === -Infinity ? Infinity : at);
    const whole = work(events);
    found.push({ 'list stands at': Math.round(stood), 'our script till then': until_['our script'], 'longest task till then': until_['longest task'], 'our script': whole['our script'], 'all script': whole['all script'], 'style+layout': whole['style+layout'], 'forced by us': whole['of it forced by us'], 'longest task': whole['longest task'], 'tasks over 50': whole['tasks over 50'], by: whole.by });
    await t.page.close();
  }
  await b.close();
  line(`${who} start`, middle(found));
  parts(found);
}

// ---- what grows ----
async function held(t) {
  for (let i = 0; i < 3; i++) await t.cdp.send('HeapProfiler.collectGarbage');
  const got = Object.fromEntries((await t.cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  return { 'heap kB': Math.round(got.JSHeapUsedSize / 1024), nodes: got.Nodes, listeners: got.JSEventListeners, 'elements in the page': await t.page.evaluate(() => document.getElementsByTagName('*').length) };
}
async function memory(who) {
  const b = await launch(EXT);
  const t = await begin(b, who);
  const marks = (process.env.KEYS ?? '300,1000').split(',').map(Number);
  let sent = 0;
  const press = async (k, ms = 90) => (sent++, await t.page.keyboard.press(k), await wait(ms));
  const rest = async () => {
    for (let i = 0; i < 2; i++) await t.page.keyboard.press('Escape'), await wait(400);
    await t.page.locator('div.aeN a[href$="#inbox"]').first().click();
    await t.page.mouse.move(0, 0);
    await t.page.evaluate(() => document.activeElement?.blur());
    await wait(9000);
  };
  /** (SNAP=<path>: what the heap holds at that moment, for the browser's own tools.) */
  const snap = async (when) => {
    if (!process.env.SNAP) return;
    const out = fs.createWriteStream(`${process.env.SNAP}-${who}-${when}.heapsnapshot`);
    const chunk = (c) => out.write(c.chunk);
    t.cdp.on('HeapProfiler.addHeapSnapshotChunk', chunk);
    await t.cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
    t.cdp.off('HeapProfiler.addHeapSnapshotChunk', chunk);
    await new Promise((r) => out.end(r));
  };
  await rest();
  line(`${who} at the start`, await held(t));
  await snap(0);
  let round = 0;
  for (const mark of marks) {
    while (sent < mark) {
      round++;
      // Down and up the list, an email opened, read on and left, archived and brought back, a star, from bundle to bundle.
      for (let i = 0; i < 5; i++) await press('j');
      await press('Enter', 500);
      await press('j', 500);
      await press('j', 500);
      await press('Escape', 300);
      await press('e', 250);
      await press('z', 700);
      await press('s', 150);
      await press('s', 300);
      for (let i = 0; i < 4; i++) await press('k');
      if (who !== 'P') {
        for (const n of [round % 6, (round + 1) % 6]) {
          const at = await t.page.evaluate(bundleAt, `label:${NAMES[n + 1]}`);
          if (at) sent++, await t.page.mouse.click(...at), await wait(400);
        }
        await t.page.locator('div.aeN a[href$="#inbox"]').first().click();
        await t.page.evaluate(() => document.activeElement?.blur());
        await wait(300);
      }
    }
    await rest();
    line(`${who} after ${sent} keys`, await held(t));
    await snap(mark);
  }
  await b.close();
}

// ---- what Gmail does by itself ----
async function mailIn(who) {
  const b = await launch(EXT);
  const t = await begin(b, who);
  const scene = async (what, does, ms, times = Number(RUNS)) => {
    const runs = [];
    for (let i = 0; i < times; i++) {
      runs.push(work(await traced(t.cdp, async () => (await does(i), await wait(ms)))));
      await wait(1500);
    }
    const { by, main, ...m } = { ...middle(runs), by: null, main: null };
    line(`${who} ${what}`, m);
    parts(runs);
  };
  await scene('one mail comes in', (i) => t.page.evaluate((m) => (window.gmail.arrive(m), window.gmail.catchUp()), mail(5000 + i, { labels: [NAMES[0]] })), 3000);
  await scene('Gmail draws its list anew', () => t.page.evaluate(() => { const g = window.gmail; const v = g.list(); g.redraw(v); }), 2000);
  // (As the real page does: an attribute here, a tooltip there, ten times a second.)
  await scene('100 small changes in the list', () => t.page.evaluate(async () => { for (let i = 0; i < 100; i++) { document.querySelectorAll('div[role="main"] tr.zA')[i % 20]?.classList.toggle('fake-touch'); await new Promise((r) => setTimeout(r, 20)); } }), 500, 1);
  await scene('100 small changes beside it', () => t.page.evaluate(async () => { for (let i = 0; i < 100; i++) { document.querySelector('header').classList.toggle('fake-touch'); await new Promise((r) => setTimeout(r, 20)); } }), 500, 1);
  await t.page.keyboard.press('Enter');
  await wait(6000);
  await scene('100 small changes, an email up', () => t.page.evaluate(async () => { for (let i = 0; i < 100; i++) { document.querySelector('div[role="main"] .a3s')?.classList.toggle('fake-touch'); await new Promise((r) => setTimeout(r, 20)); } }), 500, 1);
  await b.close();
}

for (const who of WHO.split(',')) await { idle, keys, start, memory, mail: mailIn }[WHAT](who);
