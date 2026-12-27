// The way of an ordinary day, by hand, in the new structure (N) and in the one in use (U), on the same stand-in for
// Gmail's page (e2e/lib/v2.mjs) at the times real Gmail takes (e2e/lib/pane.mjs). Not a test: it says numbers and what was
// seen, for whoever has to compare.
//   node e2e/tools/day-times.mjs <extension dir> [N,U] [seed]
// The tab is opened, the first bundle clicked, its first mail opened and read, j, j, e, e, z, r and Escape, Escape, l and a
// pick, the next bundle, Enter, F5, Escape, Home, a click on a mail there. SAY=1: everything that was on show, step by step.
//
// Every frame is read right before it is painted, in the same way for both: which rows are in front, which one the cursor
// is on, the name over the list, whose email stands in the email's place and how much of it is seen, where the list and the
// first row stand, and how wide the panel is. For each step then:
// - `answer`: ms from the key (or the mouse) until what was asked for is in a frame,
// - `rest`: until the last frame in which something changed,
// - what was on show for less than 100 ms and went again, and what moved twice.
// (The stand-in does not know the keys Gmail has for an email, and the structure in use leaves much to those: there Enter is
// a click on the row, and what goes from an email that is up, from the first j to the pick of a label, is left out. And
// there an email comes up at a click sooner than at its address, which real Gmail has the other way round: live round 24.)
import { barLook } from '../lib/bar.mjs';
import { asReal } from '../lib/pane.mjs';
import { ELSEWHERE, fakeGmail, GMAIL, launch, mail, switchTab, until } from '../lib/v2.mjs';

const [, , EXT, WHO = 'N,U', SEED = '1'] = process.argv;
process.argv.splice(4);
const LABELS = ['Work', 'Alpha', 'News', 'Receipts'];
const MAILS = Array.from({ length: 42 }, (_, i) => {
  const n = 42 - i;
  return mail(n, { unread: n % 3 === 0, starred: n % 11 === 0, important: n % 7 === 0, labels: n % 5 < 4 ? [LABELS[n % 5]] : [] });
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Run in the page: from here on every frame is written down, each time something in it is another. */
function film() {
  if (window.top !== window) return;
  const me = (window.__day = { from: 0, said: [], hand: false });
  addEventListener('DOMContentLoaded', () => (me.from ||= 0));
  for (const type of ['keydown', 'mousedown']) addEventListener(type, (e) => void (e.isTrusted && !me.hand && ((me.hand = true), (me.from = performance.now()))), true);
  const num = (words) => Number(/Subject (\d+)/.exec(words ?? '')?.[1] ?? 0) || null;
  const much = (el) => {
    let all = 1;
    for (; el && el !== document.body; el = el.parentElement) all *= Number(getComputedStyle(el).opacity);
    return all;
  };
  const look = () => {
    const t = performance.now();
    const rows = [...document.querySelectorAll('tr.zA')].map((r) => [r, r.getBoundingClientRect()]).filter(([, r]) => r.width && r.bottom > 60 && r.top < innerHeight);
    const front = rows.filter(([r, b]) => { const el = document.elementFromPoint(b.left + b.width / 2, Math.min(innerHeight - 2, b.top + b.height / 2)); return el && r.contains(el) && much(r) > 0.3; });
    const at = document.elementFromPoint(innerWidth * 0.75, innerHeight * 0.6);
    const text = at?.closest('div.a3s');
    const card = text?.closest('#tidings-email-still, div[role="main"], div.nH.bkK > *');
    const seen = text ? much(text) : 0;
    const head = (document.querySelector('#tidings-list > .tidings-head') ?? document.querySelector('gmail-bundles-header'))?.shadowRoot?.querySelector('h1');
    const panel = document.getElementById('tidings-panel') ?? document.querySelector('gmail-bundles-panel');
    const cursor = front.find(([r]) => r.classList.contains('btb'));
    const now = {
      name: head?.getClientRects().length ? head.textContent : null,
      email: seen < 0.03 ? null : `${num(card?.querySelector('h2.hP')?.textContent)}${seen < 0.97 ? ' fading' : ''}`,
      rows: front.map(([r]) => num(r.textContent)).join(' '),
      cursor: cursor ? num(cursor[0].textContent) : null,
      place: front.length ? front[0][1].left.toFixed() + ' ' + front[0][1].width.toFixed() : null,
      top: front.length ? front[0][1].top.toFixed() : null,
      panel: panel ? panel.getBoundingClientRect().width.toFixed() : null,
      menu: [...document.querySelectorAll('#tidings-picker, gmail-bundles-picker, div.J-M')].some((m) => m.getClientRects().length && m.checkVisibility({ visibilityProperty: true, opacityProperty: true })),
      box: !!document.querySelector('[contenteditable="true"]')?.getClientRects().length,
    };
    const was = me.said.at(-1);
    if (!was || JSON.stringify(was.now) !== JSON.stringify(now)) me.said.push({ at: t, now });
    me.last = t;
  };
  const beat = document.createElement('div');
  beat.style.cssText = 'position: fixed; top: 0; left: 0; width: 1px; height: 1px; pointer-events: none; visibility: hidden;';
  let n = 0;
  new ResizeObserver(look).observe(beat);
  const tick = () => {
    if (!beat.isConnected) document.documentElement?.append(beat);
    beat.style.width = `${1 + (n = (n + 1) % 2)}px`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const bundleAt = (n) => {
  const rows = [...((document.getElementById('tidings-panel') ?? document.querySelector('gmail-bundles-panel'))?.shadowRoot?.querySelectorAll('[data-key]') ?? [])];
  const row = n === 'home' ? rows[0] : rows.filter((r) => r.getAttribute('data-key').startsWith('label:'))[n];
  const r = row?.getBoundingClientRect();
  return r ? [r.left + r.width / 2, r.top + r.height / 2, row.getAttribute('data-key')] : null;
};

/** What was on show in one step, thing by thing: each value with the ms from which it was there. */
function told(said, from) {
  const out = {};
  for (const { at, now } of said) for (const [k, v] of Object.entries(now)) {
    const all = (out[k] ??= []);
    if (!all.length || all.at(-1)[1] !== v) all.push([Math.round(at - from), v]);
  }
  return out;
}
/** What was there for less than 100 ms between two other things (not where it goes over from place to place, in steps). */
function short(t) {
  const words = [];
  for (const k of ['name', 'rows', 'cursor', 'menu', 'box']) t[k]?.forEach(([at, v], i, all) => { const next = all[i + 1]; if (i && next && next[0] - at < 100) words.push(`${k} "${String(v).slice(0, 60)}" for ${next[0] - at} ms at ${at}`); });
  const mails = (t.email ?? []).map(([at, v]) => [at, v === null ? null : v.split(' ')[0]]).filter(([, v], i, all) => !i || all[i - 1][1] !== v);
  mails.forEach(([at, v], i) => { const next = mails[i + 1]; if (i && next && next[0] - at < 100) words.push(`email ${v} for ${next[0] - at} ms at ${at}`); });
  return words;
}
/** How often a place changed, with more than 100 ms of rest in between. */
function twice(t) {
  const words = [];
  for (const k of ['place', 'top', 'panel']) {
    const moves = (t[k] ?? []).slice(1).filter(([, v], i) => v !== null && t[k][i][1] !== null);
    const runs = moves.filter(([at], i) => !i || at - moves[i - 1][0] > 100);
    if (runs.length > 1) words.push(`${k} moves at ${runs.map(([at, v]) => `${at} (${v})`).join(', ')}`);
  }
  return words;
}

async function day(who) {
  const b = await launch(EXT);
  const page = await b.ctx.newPage();
  await page.addInitScript(film);
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, who === 'N' ? '1' : '0');
  const html = (mails) => fakeGmail({ mails, quirks: { bySelf: 0 }, split: true, seed: Number(SEED), labels: LABELS, replies: true, listMs: 400 }, barLook());
  const out = [];
  const real = () => asReal(page);
  /** One step: what is done, how it is known that the answer is there (`is`, handed what is on show), and how long it is watched. */
  const step = async (what, does, is, ms = 3000, tab = false) => {
    if (!tab) await page.evaluate(() => { const me = window.__day; me.said = me.said.slice(-1); me.hand = false; me.from = performance.now(); });
    try {
      await does();
    } catch (e) {
      out.push({ what, answer: `not done: ${String(e).split('\n')[0].slice(0, 80)}`, rest: '-', odd: [] });
      return;
    }
    await wait(ms);
    const { said, from } = await page.evaluate(() => ({ said: window.__day.said, from: window.__day.from }));
    const first = said[0]?.now;
    const answer = said.slice(tab ? 0 : 1).find(({ now }) => is(now, first));
    const t = told(said, from);
    out.push({ what, answer: answer ? Math.round(answer.at - from) : 'never', rest: said.length > 1 ? Math.round(said.at(-1).at - from) : 0, odd: [...short(t), ...twice(t)] });
    if (process.env.SAY) console.log(`${who} ${what}: ${JSON.stringify(t)}`);
  };
  const now = () => page.evaluate(() => window.__day.said.at(-1).now);
  const click = async (n) => { const at = await page.evaluate(bundleAt, n); if (!at) throw new Error(`no bundle ${n}`); await page.mouse.click(at[0], at[1]); await page.mouse.move(640, 5); };
  const onRow = async (n) => { const list = who === 'N' ? '#tidings-list' : 'div[role="main"]'; const r = await page.locator(`${list} tr.zA${n === undefined ? '.btb' : ''} td.a4W >> visible=true`).nth(n ?? 0).boundingBox({ timeout: 2000 }); await page.mouse.click(r.x + 60, r.y + r.height / 2); await page.mouse.move(640, 5); };
  const press = (k) => page.keyboard.press(k);
  const enter = () => (who === 'N' ? press('Enter') : onRow(0));
  const escape = async () => {
    if (who === 'N') return press('Escape');
    const at = await page.evaluate(() => { const x = [...document.querySelectorAll('div.aeH [role="button"]')].find((e) => /^Back/.test(e.title) && e.offsetWidth); const r = x?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; });
    if (at) await page.mouse.click(...at); else await press('Escape');
  };
  const full = (x) => x.email && !/fading/.test(x.email);
  b.serve(await html(MAILS.map((m) => ({ ...m, labels: [...m.labels] }))));
  await step('the tab is opened: rows', () => page.goto(GMAIL + '#inbox', { waitUntil: 'commit' }), (x) => x.rows && x.panel > 0, 9000, true);
  await real();
  await step('a click on the first bundle', () => click(0), (x, a) => x.rows && x.rows !== a.rows && x.name !== a.name);
  const first = (await now()).rows.split(' ')[0];
  await step('Enter on its first mail', enter, (x) => full(x) && x.email === first, 4000);
  if (who === 'N') for (const n of [1, 2]) await step(`j, the ${n === 1 ? 'first' : 'second'}`, () => press('j'), (x, a) => full(x) && x.email !== a.email, 2500);
  if (who === 'N') {
    let out;
    for (const n of [1, 2]) {
      out = (await now()).email;
      await step(`e, the ${n === 1 ? 'first' : 'second'}: the next mail`, () => press('e'), (x, a) => full(x) && x.email !== a.email, 2500);
    }
    await step('z: the row is back', () => press('z'), (x) => x.rows.split(' ').includes(out), 5000);
    await step('r: the reply box', () => press('r'), (x) => x.box, 1500);
    await step('Escape in it', () => press('Escape'), (x) => !x.box, 1500);
    await step('Escape: the list', escape, (x, a) => x.place !== a.place && !x.email, 2500);
    await step('l: the picker', () => press('l'), (x) => x.menu, 1200);
    await page.keyboard.type('wor', { delay: 80 });
    await wait(300);
    await step('the pick, and Escape', async () => { await press('Enter'); await press('Escape'); }, (x) => x.rows && !x.menu, 2500);
  }
  await step('a click on the next bundle', () => click(1), (x, a) => x.rows && x.rows !== a.rows && x.name !== a.name);
  const next = (await now()).rows.split(' ')[0];
  await step('Enter there', enter, (x) => full(x) && x.email === next, 6000);
  const mails = await page.evaluate(() => window.gmail.order.map((id) => { const f = window.gmail.box.get(id); return { ...f, labels: [...f.labels] }; }));
  b.serve(await html(mails), { same: true });
  await step('F5: the email', () => page.reload({ waitUntil: 'commit' }), full, 7000, true);
  await real();
  await step('Escape after it', escape, (x, a) => x.rows && !x.email && x.place !== a.place, 4000);
  await step('a click on Home', () => click('home'), (x, a) => x.rows && x.name !== a.name);
  await step('a click on a mail there', () => onRow(1), full, 4000);
  await b.close();
  return out;
}

const found = {};
for (const who of WHO.split(',')) found[who] = await day(who);
const whos = Object.keys(found);
const all = [...new Set(whos.flatMap((w) => found[w].map((s) => s.what)))];
console.log(`${'ms: answer / rest'.padEnd(38)} ${whos.map((w) => w.padEnd(16)).join('')}`);
for (const what of all) console.log(`${what.padEnd(38)} ${whos.map((w) => { const s = found[w].find((x) => x.what === what); return (s ? `${s.answer} / ${s.rest}` : '-').padEnd(16); }).join('')}`);
for (const w of whos) for (const s of found[w]) if (s.odd.length) console.log(`${w} ${s.what}: ${s.odd.join('; ')}`);
