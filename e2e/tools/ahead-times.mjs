// How long mail of a further page takes to be up where Gmail goes to the list it is in, whose mail it then loads ahead (on),
// and where it stays at its inbox (off: AHEAD_KEY, lib/app/flag.ts). (lib/fakepage/ahead.ts, live round 24.) Not a test: it says numbers.
//   node e2e/tools/ahead-times.mjs <extension dir> [on,off] [seed]
// CLICK=1: the ways of someone who has just clicked a bundle instead (`clicks`).
// Two ways, with pages of 20 rows: a click on a bundle whose 10 mails are all on the second page, 6 s, Enter, j, j, e; and
// the same from a row of the third page of the whole inbox. A number is the ms from the key (or the mouse) until the email
// stands in its place in full, read in every frame. SAY=1: where Gmail was, too.
import { barLook } from '../lib/bar.mjs';
import { asReal } from '../lib/pane.mjs';
import { ELSEWHERE, fakeGmail, GMAIL, launch, mail } from '../lib/v2.mjs';

const [, , EXT, WHO = 'on,off', SEED = '1'] = process.argv;
process.argv.splice(4);
const MAILS = Array.from({ length: 70 }, (_, i) => {
  const n = 70 - i;
  return mail(n, { unread: false, labels: n > 35 && n <= 45 ? ['Far'] : ['Near'] });
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** In the page: which email stands in its place in full, from which moment on, and where Gmail was. */
function film() {
  if (window.top !== window) return;
  const me = (window.__up = { from: 0, said: [], at: [], hand: true });
  for (const type of ['keydown', 'mousedown']) addEventListener(type, (e) => void (e.isTrusted && !me.hand && ((me.hand = true), (me.from = performance.now()))), true);
  const look = () => {
    const at = document.elementFromPoint(innerWidth * 0.75, innerHeight * 0.6);
    const text = at?.closest('div.a3s');
    const card = text?.closest('#tidings-email-still, div[role="main"], div.nH.bkK > *');
    let much = 1;
    for (let el = text; el && el !== document.body; el = el.parentElement) much *= Number(getComputedStyle(el).opacity);
    const up = text && much > 0.97 ? Number(/Subject (\d+)/.exec(card?.querySelector('h2.hP')?.textContent ?? '')?.[1] ?? 0) : null;
    if (me.said.at(-1)?.[1] !== up) me.said.push([performance.now(), up]);
    if (me.at.at(-1)?.[1] !== location.hash) me.at.push([performance.now(), location.hash]);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

async function ways(kind) {
  const b = await launch(EXT);
  const out = [];
  for (const way of ['a bundle', 'page 3']) {
    const page = await b.ctx.newPage();
    await page.addInitScript(film);
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true, page: 20, ahead: kind === 'on', seed: Number(SEED), labels: ['Far', 'Near'], listMs: 400 }, barLook()));
    await page.goto(GMAIL + '#inbox');
    await wait(3000);
    await asReal(page, { loadsAhead: true });
    // (Gmail has the mail of its first page by then, and what it loaded of the others while our code read the whole inbox is thrown away.)
    await wait(32_000);
    /** Does it, and says how long it took until another email than before stood there. */
    const step = async (what, does) => {
      const was = await page.evaluate(() => { const me = window.__up; me.hand = false; me.said = me.said.slice(-1); me.at = me.at.slice(-1); return me.said[0]?.[1] ?? null; });
      await does();
      const from = Date.now();
      let up;
      while (!(up = await page.evaluate((w) => { const me = window.__up; const it = me.said.find(([t, n]) => t > me.from && n && n !== w); return it && [Math.round(it[0] - me.from), it[1]]; }, was)) && Date.now() - from < 8000) await wait(20);
      out.push([`${way}: ${what}`, up ? up[0] : 'never']);
      if (process.env.SAY) console.log(kind, way, what, was, '->', up, JSON.stringify(await page.evaluate(() => { const me = window.__up; return me.at.map(([t, h]) => [Math.round(t - me.from), h]); })));
      await wait(1500);
    };
    const press = (k) => page.keyboard.press(k);
    const panel = async (key) => {
      const at = await page.evaluate((k) => { const row = document.getElementById('tidings-panel')?.shadowRoot?.querySelector(`[data-key="${k}"]`); row?.scrollIntoView({ block: 'nearest' }); const r = row?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; }, key);
      if (!at) throw new Error(`there is no ${key} in the panel`);
      await page.mouse.click(...at);
      await page.mouse.move(640, 5);
    };
    if (way === 'a bundle') await panel('label:Far');
    else {
      // (Our whole inbox, and the cursor on the fifth row of what is Gmail's third page.)
      await press('g');
      await press('i');
      await wait(1000);
      for (let i = 0; i < 44; i++) await press('j');
    }
    await wait(6000);
    await step('Enter', () => press('Enter'));
    await step('j', () => press('j'));
    await step('j again', () => press('j'));
    await step('e', () => press('e'));
    await page.close();
  }
  await b.close();
  return out;
}

/**
 * How it goes on from a click on a bundle whose 14 mails are all on the second page: at once Enter; j, j, j, Enter; 3 s, Enter; and Enter after 1 s, then j through ten mails, one each second.
 */
async function clicks(kind) {
  const b = await launch(EXT);
  const out = [];
  const mails = Array.from({ length: 70 }, (_, i) => mail(70 - i, { unread: false, labels: 70 - i > 33 && 70 - i <= 47 ? ['Far'] : ['Near'] }));
  for (const [way, before, more] of [['at once', [], 0], ['j j j', ['j', 'j', 'j'], 0], ['3 s', [3000], 0], ['1 s, then ten', [1000], 10]]) {
    const page = await b.ctx.newPage();
    await page.addInitScript(film);
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    b.serve(await fakeGmail({ mails, quirks: { bySelf: 0 }, split: true, page: 20, ahead: kind === 'on', seed: Number(SEED), labels: ['Far', 'Near'], listMs: 400 }, barLook()));
    await page.goto(GMAIL + '#inbox');
    await wait(3000);
    await asReal(page, { loadsAhead: true });
    await wait(32_000);
    const at = await page.evaluate(() => { const r = document.getElementById('tidings-panel')?.shadowRoot?.querySelector('[data-key="label:Far"]')?.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.click(...at);
    for (const x of before) await (typeof x === 'number' ? wait(x) : page.keyboard.press(x));
    for (let i = 0; i <= more; i++) {
      const was = await page.evaluate(() => { const me = window.__up; const last = me.said.at(-1)?.[1] ?? null; me.hand = false; me.said = me.said.slice(-1); return last; });
      const from = Date.now();
      await page.keyboard.press(i ? 'j' : 'Enter');
      let up;
      while (!(up = await page.evaluate((w) => { const me = window.__up; const it = me.said.find(([t, n]) => t > me.from && n && n !== w); return it && Math.round(it[0] - me.from); }, was)) && Date.now() - from < 8000) await wait(20);
      out.push([`${way}: ${i ? `j ${i}` : 'Enter'}`, up ?? 'never']);
      if (process.env.SAY) console.log(kind, way, i, up, JSON.stringify(await page.evaluate(() => [window.__up.said.at(-1)[1], location.hash])));
      await wait(Math.max(0, 1000 - (Date.now() - from)));
    }
    await page.close();
  }
  await b.close();
  return out;
}

const found = {};
for (const who of WHO.split(',')) found[who] = Object.fromEntries(await (process.env.CLICK ? clicks : ways)(who));
const whos = Object.keys(found);
console.log('ms until the email is up'.padEnd(28), whos.map((w) => w.padEnd(8)).join(''));
for (const what of new Set(whos.flatMap((w) => Object.keys(found[w])))) console.log(what.padEnd(28), whos.map((w) => String(found[w][what] ?? '-').padEnd(8)).join(''));
