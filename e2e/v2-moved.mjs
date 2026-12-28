// The user who was there before: they have what an earlier version kept for them, one that had two structures and an
// option to use the older one, and they had asked for that. The extension is updated in place, and the next tab runs
// Tidings as everybody has it, with everything they set.
// - Set in Gmail: two bundles pinned, in that order, the panel made wider (it is so from its first frame). Set on the
//   options page: a label hidden, the empty pane kept, a section of Home added, a key turned off.
// - Neither the option nor the word it left in the storage of Gmail's site is there any more after that.
// - What only the version before knows of the settings is not lost by what this one writes.
// - Bundles switched off before the update: the next tab is plain Gmail, and has all of it once they are switched on.
// What the version before kept is written down here as it wrote it (chrome.storage and the storage of Gmail's site). To
// have it run first, its Gmail open and its own notes made: the folder of such a build in FROM (1.0.476 was the last
// one).
//   FROM=<the build before> node e2e/v2-moved.mjs <extension dir>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, panel, report, stageIs, until } from './lib/v2.mjs';

const ext = process.argv[2];
const from = process.env.FROM;
const TINTS = { Work: ['rgb(22, 167, 101)', 'rgb(255, 255, 255)'], News: ['rgb(255, 173, 70)', 'rgb(0, 0, 0)'], Pay: ['rgb(164, 121, 226)', 'rgb(255, 255, 255)'] };
const mine = (...labels) => ({ labels, labelColors: Object.fromEntries(labels.filter((l) => TINTS[l]).map((l) => [l, TINTS[l][0]])), unread: false });
const MAILS = [mail(9, { ...mine('Work'), starred: true }), mail(8, mine('News')), mail(7, mine('Work')), mail(6, mine('Ads')), mail(5, mine('News')), mail(4, mine('Pay')), mail(3, { ...mine(), important: true }), mail(2, mine('Clients/Acme')), mail(1, mine())];
const gmail = await fakeGmail({ mails: MAILS, tints: TINTS, split: true, account: ACCOUNT, bar: true, title: `Inbox (0) - ${ACCOUNT} - Gmail`, quirks: { bySelf: 0 } });

const SETTINGS = 'settings:' + ACCOUNT;
const KEPT = { News: [{ id: 'thread-f:1', subject: 'Kept' }] };
const SYNC = {
  [SETTINGS]: {
    pinned: ['Pay', 'News'],
    hidden: ['Ads'],
    countMode: 'all',
    showNoLabel: true,
    hideDone: true,
    home: [
      { id: 'starred', name: 'Starred', query: 'is:starred' },
      { id: 'important', name: 'Important', query: 'is:important in:inbox' },
      { id: 'smi1x2y3z', name: 'Money', query: 'label:Pay' },
    ],
    include: KEPT,
  },
  prefs: { width: 320, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: false, keysOff: ['pin'] },
};
/** (The word, and the notes for the first moment of a tab, which are still in use: lib/app/firstLook.ts, lastHome.ts, atHand.ts.) */
const SITE = {
  'tidings-v2': '0',
  'gb-slot': JSON.stringify({ w: 320, bg: 'color-mix(in srgb, rgb(255, 255, 255) 96%, #6f8fbf)', mb: '16px' }),
  'gb-home-shape': JSON.stringify(['Starred', 'Important', 'Money'].map((n) => ({ n, c: 1 }))),
};

const sw = async (b) => b.ctx.serviceWorkers()[0] ?? (await b.ctx.waitForEvent('serviceworker'));
const kept = async (b, area, key) => (await sw(b)).evaluate(async ([a, k]) => (await chrome.storage[a].get(k))[k] ?? null, [area, key]);
/** Until what is kept there under `key` is as `test` has it: what it is then. (Kept is a moment later than set, and how long that takes is the machine's to say.) */
const keptOnce = async (b, area, key, test) => {
  for (const end = Date.now() + 15_000; ; await new Promise((r) => setTimeout(r, 50))) {
    const now = await kept(b, area, key);
    if (test(now)) return now;
    if (Date.now() > end) throw new Error(`waited 15 s in vain for ${key} to be kept as ${test}: ${JSON.stringify(now)}`);
  }
};
const wide = async (page) => Math.round((await page.evaluate(() => document.getElementById('tidings-panel')?.getBoundingClientRect().width)) ?? 0);
const word = (page) => page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), ['tidings-v2']);
const press = async (page, ...keys) => {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
  }
};
const click = (page, name) => page.evaluate((n) => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun')].find((r) => r.querySelector('.name')?.textContent === n).click(), name);
const home = (page) => until(page, () => [...document.querySelectorAll('#tidings-list .tidings-card')].map((c) => c.textContent).join() === 'Starred1,Important1,Money1');

const errs = [];
/** A browser of that user: the version before is in it, in the folder it stays in, with what it kept (`local`: beside the option); then the browser is closed and opened again with this version in that folder. */
async function updated(local = {}) {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'tidings-moved-'));
  const [folder, profile] = [path.join(at, 'extension'), path.join(at, 'profile')];
  fs.cpSync(from ?? ext, folder, { recursive: true });
  let b = await launch(folder, profile);
  b.serve(gmail);
  await (await sw(b)).evaluate(async ([sync, more]) => {
    await chrome.storage.sync.set(sync);
    await chrome.storage.local.set({ earlierVersion: true, ...more });
  }, [SYNC, local]);
  const page = await b.ctx.newPage();
  await page.goto(ELSEWHERE);
  await page.evaluate((site) => Object.entries(site).forEach(([k, v]) => localStorage.setItem(k, v)), { ...SITE, 'gb-off': local.bundlesOn === false ? '1' : '0' });
  if (from) {
    // (A word it was not asked for in this tab: it goes by the option.)
    await page.goto(GMAIL + '#inbox');
    if (local.bundlesOn === false) await page.waitForTimeout(2500);
    else {
      await until(page, () => document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelectorAll('.bun').length >= 6, null, 30_000);
      await page.waitForTimeout(2500);
      check('(the build before ran the older structure, by the option)', await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun .name')].map((x) => x.textContent).slice(0, 4)), ['Home', 'Pay', 'News', 'Work']);
    }
    await page.goto(ELSEWHERE);
  }
  check('(what the version before leaves is there)', [await kept(b, 'local', 'earlierVersion'), (await word(page)).every(Boolean)], [true, true]);
  // (Not SYNC: that build has put away what it had no more use for.)
  const before = await kept(b, 'sync', SETTINGS);
  if (process.env.SHOW) console.log(await page.evaluate(() => JSON.stringify({ ...localStorage })));
  await b.ctx.close();
  const version = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).version;
  if (from) console.log(`     updated in place: ${version(folder)} to ${version(ext)}`);
  fs.rmSync(folder, { recursive: true });
  fs.cpSync(ext, folder, { recursive: true });
  b = await launch(folder, profile);
  b.serve(gmail);
  return {
    b,
    before,
    async over() {
      errs.push(...b.errs);
      await b.close();
      fs.rmSync(at, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

// ---- the next tab ----
{
  const { b, before, over } = await updated();
  const page = await b.ctx.newPage();
  await page.addInitScript(() => {
    // How wide the panel is in the first frame it is in.
    const look = () => {
      const el = document.getElementById('tidings-panel');
      if (!el) return void requestAnimationFrame(look);
      window.__first = Math.round(el.getBoundingClientRect().width);
    };
    requestAnimationFrame(look);
  });
  await page.goto(GMAIL + '#inbox');
  await stageIs(page, 'list-split'); // (The empty pane is on show, as the user wants it.)
  await until(page, () => /3/.test(document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="home"] .c')?.textContent ?? ''));
  check('it runs Tidings as everybody has it, and nothing of the older structure', await page.evaluate(() => [!!document.getElementById('tidings-list'), !!document.querySelector('gmail-bundles-panel, gmail-bundles-header, #gmail-bundles-first-load')]), [true, false]);
  check(
    'the bundles that were pinned are first, in their order, with their counts and colours, and the hidden one is not there',
    (await panel(page)).rows.map((r) => [r.name, r.count, r.color].join(' ')),
    ['Home 3 ', `Pay 1 ${TINTS.Pay[0]}`, `News 2 ${TINTS.News[0]}`, `Work 2 ${TINTS.Work[0]}`, 'Acme 1 rgb(116, 119, 117)', 'No label 3 rgb(116, 119, 117)'],
  );
  check('the panel is as wide as it was made, from the first frame on', [await page.evaluate(() => window.__first), await wide(page)], [320, 320]);
  await home(page); // (The section that was added is the last.)
  check('the option and the word it left are gone', [await keptOnce(b, 'local', 'earlierVersion', (v) => v === null), await word(page)], [null, [null]]);
  await click(page, 'Work');
  await page.waitForTimeout(400);
  await press(page, 'ArrowLeft', 'p');
  await page.waitForTimeout(600);
  check('the key that was turned off does nothing', (await kept(b, 'sync', SETTINGS)).pinned, ['Pay', 'News']);
  await b.keep('prefs', { ...SYNC.prefs, keysOff: [] });
  await page.waitForTimeout(600); // (The tab hears of it after that.)
  await press(page, 'p');
  const after = await keptOnce(b, 'sync', SETTINGS, (s) => s?.pinned.length === 3);
  check('turned on again it pins, and nothing else in the settings is lost', [after.pinned, after.hidden, after.home, after.include], [['Pay', 'News', 'Work'], ['Ads'], before.home, before.include]);
  await page.reload();
  await stageIs(page, 'list-split');
  await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun .c').length === 6);
  check('loaded again it is the same', [(await panel(page)).rows.map((r) => r.name), await wide(page), await word(page)], [['Home', 'Pay', 'News', 'Work', 'Acme', 'No label'], 320, [null]]);
  await over();
}

// ---- bundles were off ----
{
  const { b, over } = await updated({ bundlesOn: false });
  const page = await b.ctx.newPage();
  await page.goto(GMAIL + '#inbox');
  await until(page, () => document.querySelectorAll('div[role="main"] tr.zA').length === 9);
  await page.waitForTimeout(1000);
  check('bundles were off before the update: the next tab is plain Gmail', await page.evaluate(() => [!!document.getElementById('tidings-panel'), !!document.querySelector('gmail-bundles-panel'), document.documentElement.hasAttribute('data-tidings-stage')]), [false, false, false]);
  check('the option and the word it left are gone here too', [await keptOnce(b, 'local', 'earlierVersion', (v) => v === null), await word(page)], [null, [null]]);
  await press(page, 'Shift+Backslash');
  await stageIs(page, 'list-split');
  await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun .c').length === 6);
  await home(page);
  check('switched on, all of it is there', [(await panel(page)).rows.map((r) => r.name), await wide(page)], [['Home', 'Pay', 'News', 'Work', 'Acme', 'No label'], 320]);
  await over();
}

report(errs);
