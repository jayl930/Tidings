// Tidings in a real browser. Gmail's page is the stand-in the unit tests run against (lib/fakepage/page.ts), bundled
// for the tab (e2e/v2/gmail.ts) and answered at Gmail's address; the extension is loaded beside it.
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { letters, plainLetters, reading } from './approved.mjs';
import { closeWelcome } from './close-welcome.mjs';
import { after, folder, show, taken, watched } from './failing.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const GMAIL = 'https://mail.google.com/mail/u/0/';
/** A page of Gmail's site that is not its app: none of our scripts does anything there. */
export const ELSEWHERE = 'https://mail.google.com/elsewhere';
/** The word a tab can be told, to be Gmail as it is without us (lib/app/flag.ts). */
export const PLAIN_KEY = 'tidings-v2';

const bundled = new Map();
/** Gmail's page as one script for the tab: a file of e2e/v2. */
async function script(file) {
  if (!bundled.has(file)) bundled.set(file, (await build({ entryPoints: [path.join(here, '../v2', file)], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', define: { 'import.meta.env.MODE': '"production"' }, write: false, logLevel: 'warning' })).outputFiles[0].text);
  return bundled.get(file);
}

// Gmail's page laid out as Gmail lays it out (measured live, 2026-12-24, with the menu folded). Its top bar,
// then a row that is as high as its tallest part: the menu, which Gmail's script gives the height the window
// leaves; two empty elements; the one column with everything else, which has a 16px left margin by a rule that
// goes by what stands before it; the side panel. In the column the white card, 16px short of the bottom, with
// the toolbar across and the list under it. In the split layout the list, a 5px divider and the pane share the
// width by the ratio Gmail writes on them. Nothing of the page itself scrolls.
// The toolbar over a list is one line, 20px high: from the left the select-all box with its arrow, 40px wide, 24px in from
// the edge of a bundle's list, and the buttons; at the right end the count with its two arrows and the button for the split
// layout (what is drawn on them is in e2e/lib/bar.mjs).
// A row is a flex box as high as what is in it: its cells, 20px, with 10px above and below. A conversation with
// attachments has their chips under its subject, which makes its row 80px; in the narrow list (.Zs) the subject
// has a line of its own and every row is 80px. Before the date is a cell of 28px for Gmail's clip, which is hidden where
// there are such chips (live round 18; its look here is made up). Under one class (T1fcme, on the list's view) Gmail's style sheet
// leaves the rows that are out of sight undrawn and counts each as 20px of cells until it has been drawn once.
// Gmail's notice is a dark box at the bottom left of the window, 24px right of where the menu ends and 24px from
// the bottom, as wide as what it says; no motion. (Out of sight, without bAp, its element is moved off the window by
// a style of its own. Its box is empty then: the stand-in may leave its words in it, and they take no room on the page.)
// That element is a line of the page all the same, 18px high and above the row, with a notice in it or without: the row
// starts 64px down with it, and 46px down whenever something takes it out of the layout (live round 26: our
// whole list went up by 18px for just as long as a notice was kept out of sight with display:none).
// Gmail's label menu lies over the page (z-index 7) where Gmail puts it; its look here is made up, but one that is seen.
// (All of the rest as measured live; what the chips add to a row of the narrow list was not, here nothing.)
// Gmail's search box: a form in its top bar, 48px high, with the input absolute in a positioned element that has no
// height of its own, and buttons that go by their place (live 2026-12-16). Made up: its colours and its place, and
// where the buttons stand in it: Search at the left end, the one that empties the box between the words and the options.
// The words of a search are marked in the rows of its list (span.il, yellow).
// Right of it, Gmail's buttons for support and for the settings, in a row of their own (made up, but for its names).
// Meet is a plain block in Gmail's column (made up: what it looks like is not ours to know).
// An email in the reader is longer than the one child of the part that scrolls: that is no higher than the part itself, and what
// is in it runs out of it (564 to 7100px of it, live round 24). Which box in there is the first as high as what it holds is
// not known: here it is the next one.
const LAYOUT = `
html, body { margin: 0; height: 100%; overflow: hidden; font: 14px sans-serif; background: #f6f8fc; }
header { position: fixed; top: 0; left: 0; right: 0; height: 64px; }
header form { position: absolute; top: 8px; left: 240px; display: flex; align-items: center; width: 720px; height: 48px; margin: 0; background: #e9eef6; border-radius: 24px; }
header form > button { flex: 0 0 40px; height: 40px; padding: 0; border: 0; border-radius: 20px; background: #b8c4d6; margin: 0 4px; }
header form > button[type="submit"] { order: -1; }
header form > button:nth-last-of-type(3) { order: 1; }
header form > div { flex: 1 1 auto; height: 20px; }
header form > div > div { position: relative; height: 0; }
header form input { position: absolute; top: 0; left: 0; width: 100%; height: 20px; padding: 0; border: 0; outline: none; background: transparent; color: #1f1f1f; font: 16px sans-serif; }
header form input::placeholder { color: #5e5e5e; opacity: 1; }
div.gb_Td { position: absolute; top: 0; right: 68px; display: flex; align-items: center; height: 64px; }
div.gb_v { flex: none; width: 40px; height: 40px; margin: 0 4px; border-radius: 50%; background: #ccd3df; }
div.meet { flex: 1 1 auto; padding: 24px; }
span.il { background: #ffe082; font-weight: 700; }
div.vY { position: fixed; top: 0; left: 50%; z-index: 9; }
div.b8 div.UD, div.b8 div.UB { display: none; }
/* (Whatever its box may still hold as it goes, nothing of the page moves for that.) */
div.b8 { line-height: 18px; }
div.b8 > div.J-J5-Ji { display: inline-block; }
div.b8:not(.bAp) div.vh { position: absolute; }
div.b8.bAp div.vh { position: fixed; left: 0; bottom: 0; margin: 24px 24px 24px 92px; display: flex; align-items: center; box-sizing: border-box; height: 52px; padding: 8px 52px 8px 24px; background: rgb(32, 33, 36); color: #fff; font: 400 14px/16px "Google Sans", Roboto, RobotoDraft, Helvetica, Arial, sans-serif; border-radius: 4px; max-width: 640px; min-width: 0; box-shadow: rgba(60, 64, 67, 0.3) 0 1px 3px 0, rgba(60, 64, 67, 0.15) 0 4px 8px 3px; z-index: 990; }
span.aT { display: flex; position: relative; }
span.bAq { display: block; margin: 10px 24px 10px 0; }
span.bAo { font-size: 0; margin-left: -16px; }
span.bAo span.a8k { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; height: 36px; padding: 0 8px; margin-left: 8px; border-radius: 4px; color: rgb(138, 180, 248); font-size: 14px; font-weight: 500; cursor: pointer; }
div.bBe { position: absolute; top: 16px; right: 16px; display: flex; width: 20px; height: 20px; cursor: pointer; outline: none; }
/* (What Gmail gives the focus to of an open email has no outline, however it came to it: live 2026-12-30.) */
div.nH[tabindex="-1"] { outline: none; }
div.bBe::before { content: ""; position: absolute; top: -10px; left: -10px; width: 40px; height: 40px; border-radius: 50%; }
div.bBe:hover::before { background: rgba(255, 255, 255, 0.08); }
div.bBe:focus::before { background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px #fff; }
div.bBf { width: 20px; height: 20px; opacity: 0.7; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M5 5l10 10M15 5L5 15' stroke='white' stroke-width='2'/%3E%3C/svg%3E"); }
div.aqk { display: flex; margin-top: 46px; }
div.aeN { flex: 0 0 68px; height: calc(100vh - 64px); overflow: hidden; }
div.aqn { flex: 0 0 0px; }
div.aqn + div.bkK { margin-left: 16px; }
div.bkK { flex: 1 1 auto; min-width: 0; overflow: hidden; }
/* (Gmail's script sizes it, from where it begins: gmail.ts.) */
div.bkK > div.nH { height: calc(100vh - 80px - var(--gmail-above, 0px)); margin-bottom: 16px; background: #fff; border-radius: 16px; overflow: hidden; }
div.aqk > div.nH:last-child { flex: 0 0 56px; }
div.bkK > div.nH, div.ar4, div.ar4 > div, div.AO, div.Tm, div.aeF, div.aeF > div.nH, div.bGI { display: flex; flex-direction: column; min-height: 0; }
div.ar4, div.ar4 > div, div.AO, div.Tm, div.aeF, div.aeF > div.nH, div.bGI { flex: 1 1 auto; }
div.G-atb { flex: 0 0 auto; box-sizing: border-box; height: 48px; padding: 14px 16px; }
div.aqK { display: flex; justify-content: space-between; }
div.G-tF { display: flex; height: 20px; }
div.G-Ni { display: flex; margin-left: -12px; padding-right: 8px; }
div.G-Ni.G-aE { margin-right: 20px; }
div.aqL, div.iH { padding-left: 12px; }
div.T-I, a.d-Na-JX-I { width: 20px; height: 20px; margin: 0 12px; }
/* (Gmail's buttons hear the mouse 10px around them, live 2026-12-30.) */
div.aeH div.T-I { position: relative; }
div.aeH div.T-I::before { content: ''; position: absolute; inset: -10px; }
div.aqK div.T-Pm { display: flex; width: 40px; margin-left: 0; }
div.aqK div.T-Pm > div, span.T-Jo { display: block; width: 20px; height: 20px; }
div.aqJ, div.ar5, div.ar5 > span.Di { display: flex; }
/* (An email is white by these as well, each by itself: read off real Gmail in its light theme, 2026-12-29. Of a picture on its way out the first of them hid the next email.) */
/* (In a dark theme they go with the card: whoever makes that dark names them too.) */
:where(div.Tm:has(h2.hP):not(:has(div.S3 h2.hP)), div.a98.iY) { background: #fff; }
div.Tm:has(h2.hP):not(:has(div.S3 h2.hP)) { overflow-y: auto; }
div.Tm:has(h2.hP):not(:has(div.S3 h2.hP)) > div.aeF { overflow: visible; }
div.Tm:has(h2.hP):not(:has(div.S3 h2.hP)) > div.aeF > div.nH { flex: none; }
div.fake-top { display: flex; padding: 20px 0 8px 46px; }
div.S3 div.fake-top { padding-left: 72px; }
div.ha { flex: 1 1 auto; }
h2.hP { display: inline; margin: 0; font-size: 22px; line-height: 28px; font-weight: 400; }
h2.hP + div { display: inline-flex; vertical-align: top; }
div.ahR { display: flex; margin: 4px 4px 0 0; line-height: 20px; white-space: nowrap; background: #ddd; border-radius: 4px; }
div.hN { padding: 0 6px; }
div.hO { width: 15px; overflow: hidden; }
/* (Three of 36px, a button of 40 in each; the box around what scrolls is positioned, and nothing in it: read off real Gmail, 2026-12-29.) */
div.AO:has(h2.hP):not(:has(div.S3 h2.hP)) { position: relative; }
div.bHJ { display: flex; justify-content: flex-end; flex: none; width: 108px; height: 40px; margin: -6px 18px 0 16px; }
div.bHJ > div { width: 20px; height: 20px; margin: 10px 8px; background: #999; }
div.bh { padding-left: 46px; }
div.a3s { min-height: 1600px; }
div.S3 div.bh { padding-left: 72px; }
div.Nr { display: flex; flex: 1 1 auto; min-height: 0; }
div.Nu { flex: 1 0 0%; max-height: 100%; overflow-y: auto; }
div.Nu.tf { min-width: 360px; }
div.Nu.S3 { min-width: 344px; }
div.Nt { flex: 0 0 3px; border: solid rgba(100, 121, 143, 0.12); border-width: 0 1px; background: rgba(255, 255, 255, 0.1); cursor: col-resize; }
table.F { width: 100%; border-collapse: collapse; table-layout: fixed; }
tr.zA { display: flex; padding: 10px 0; }
tr.zA td { flex: 0 0 auto; height: 20px; line-height: 20px; padding: 0; white-space: nowrap; overflow: hidden; }
tr.zA td.yX { flex-basis: 168px; }
tr.zA td.a4W { flex: 1 1 0; min-width: 0; height: auto; }
ul.bqY { display: none; }
div.yi, div.ar, div.at, div.au, div.av, div.y6 { display: inline; }
div.xS { height: 20px; overflow: hidden; }
div.brd { height: 30px; margin: 7px 0 3px; }
tr.zA td.yf { flex-basis: 28px; }
img.yE { width: 16px; height: 16px; margin: 2px 6px; vertical-align: top; content: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M5 1h6v14H5z' fill='%235f6368'/%3E%3C/svg%3E"); }
div.ae4.Zs tr.zA { flex-wrap: wrap; }
div.ae4.Zs tr.zA td.a4W { flex: 0 0 100%; height: 20px; }
/* (Gmail's names fill what the narrow line has left, whatever room of ours is part of that: v2-row-hover.mjs has how. Here that is always as much.) */
div.ae4.Zs tr.zA td.yX { flex-basis: 182px; }
.T1fcme tr.zA { content-visibility: auto; contain-intrinsic-height: auto 20px; }
tr.btb { outline: 1px solid #888; outline-offset: -1px; }
span.zF { font-weight: 700; }
div.J-M { position: absolute; z-index: 7; box-sizing: border-box; width: 260px; padding: 8px 0; background: #fff; border-radius: 4px; box-shadow: rgba(0, 0, 0, 0.2) 0 2px 6px 2px; }
div.J-M.fake-wide { width: calc(100vw - 144px); }
div.J-M > div.fake-title, div.fake-find, div.J-LC, div.J-JK { height: 28px; line-height: 28px; padding: 0 16px; overflow: hidden; white-space: nowrap; }
div.J-Kh { margin: 6px 0; border-top: 1px solid #ddd; }
`;

/** The address Gmail's page is signed in with. */
export const ACCOUNT = 'someone@example.com';

/** A conversation in the inbox, the `n`th: a higher number is newer mail. */
export const mail = (n, more = {}) => ({
  id: 'thread-f:' + (1000 + n),
  inbox: true,
  unread: true,
  starred: false,
  important: false,
  attachment: false,
  labels: [],
  labelColors: {},
  senders: ['Sender ' + n],
  subject: 'Subject ' + n,
  ...more,
});
export const idOf = (n) => 'thread-f:' + (1000 + n);

/**
 * Gmail's page as the tab is given it: without a title, as Gmail's own is until it has something to show.
 * `setup`: see e2e/v2/gmail.ts. `css`: more rules for the page, after its own (a theme of Gmail's, say).
 * `file`: the page's script, one of e2e/v2 that has gmail.ts in it.
 */
export async function fakeGmail(setup, css = '', file = 'gmail.ts') {
  const data = JSON.stringify({ account: ACCOUNT, ...setup }).replace(/</g, '\\u003c');
  return letters(`<!doctype html><html><head><meta charset="utf-8"><style>${LAYOUT}${css}</style></head><body><script>window.tidingsSetup = ${data};</script><script>${await script(file)}</script></body></html>`);
}

/**
 * What every browser of these tests is started with: letters are smoothed in grey. Where the machine smooths them in
 * colour (GitHub's does, and so may a screen of few pixels), the browser does so only for what is not on a layer of its
 * own at that moment: the same words look otherwise in our list than in Gmail's, and otherwise in the last frame of a
 * motion than in the next one, with nothing else about them different. (A Mac has no such letters at all.)
 */
export const GREY = '--disable-lcd-text';

/**
 * A browser with the extension in it. What Gmail's address answers with is the test's to say (`serve(html)`:
 * every page loaded from then on: a mailbox nobody has touched, so nothing that was written down about the one
 * before is left in the browser). Each tab keeps a record of every word the stage was at, from before
 * anything of the page ran (`stages(page)`). `profile`: the folder of a browser that is to be opened again. `bars`: with
 * scroll bars, which Playwright otherwise leaves out.
 */
export async function launch(ext, profile = '', { bars = false, offer = false } = {}) {
  const fresh = !profile || !existsSync(profile);
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, GREY],
    ...(bars && { ignoreDefaultArgs: ['--hide-scrollbars'] }),
    viewport: { width: 1280, height: 800 },
  });
  if (fresh) await closeWelcome(ctx);
  let body = '<!doctype html><title>Gmail</title>';
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body }));
  await ctx.addInitScript(reading);
  // What the stage was at, each time it came to be something else by the time anyone could have looked, and
  // the email Gmail had up at that moment.
  await ctx.addInitScript(() => {
    window.__stages = [];
    const note = () => {
      const s = document.documentElement?.getAttribute('data-tidings-stage') ?? null;
      if (window.__stages.at(-1)?.[0] !== s) window.__stages.push([s, window.gmail?.opened ?? null]);
    };
    new MutationObserver(note).observe(document, { attributes: true, childList: true, subtree: true, attributeFilter: ['data-tidings-stage'] });
    note();
  });
  const errs = [];
  // What Gmail was not told of is written down in the browser, and the next tab does it (lib/app/owed.ts): to its own
  // mailbox, not to that of the next scene. Forgotten before anything of the first page with that has run.
  let mailboxes = 0;
  const anew = (n) => {
    if (!location.href.startsWith('https://mail.google.com/') || Number(localStorage.getItem('fake-mailbox')) >= n) return;
    for (const key of Object.keys(localStorage)) if (key.startsWith('tidings-owed')) localStorage.removeItem(key);
    localStorage.setItem('fake-mailbox', n);
  };
  const watch = (page) => {
    page.on('pageerror', (e) => errs.push(String(e)));
    // (Told to this page alone: told to all of them it fails while another one is closing.)
    let told = 0;
    const written = plainLetters(page).catch(() => {}); // (The tab may be closed by then.)
    for (const way of ['goto', 'reload']) {
      const go = page[way];
      page[way] = async (...how) => {
        await written;
        if (told !== mailboxes) await page.addInitScript(anew, (told = mailboxes));
        return go.apply(page, how);
      };
    }
    watched(page);
  };
  ctx.pages().forEach(watch);
  ctx.on('page', watch);
  const b = {
    ctx,
    errs,
    /** `same`: it is the mailbox of the page before, as the next tab finds it. */
    serve(html, { same = false } = {}) {
      body = html;
      if (!same) mailboxes++;
    },
    /** The user sets something on the options page: it is kept in the browser's synced storage (`key` without its area). */
    async keep(key, value) {
      const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
      await sw.evaluate(([k, v]) => chrome.storage.sync.set({ [k]: v }), [key, value]);
    },
    /** What is kept there under `key`. None: nothing is. */
    async kept(key) {
      const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
      return sw.evaluate(async (k) => (await chrome.storage.sync.get(k))[k] ?? null, key);
    },
    async close() {
      await taken();
      await ctx.close();
    },
  };
  // (`offer`: the script is about the offer to archive old mail, lib/app/oldMail.ts. For all others that was answered long ago.)
  if (!offer) for (const account of [ACCOUNT, 'u0']) await b.keep('oldmail:' + account, { answered: true });
  return b;
}

/** The tab is Gmail as it is without us from its next page on, through reloads (or, with `yes` false, it is not any more). */
export const withoutUs = (page, yes = true) => page.evaluate(([key, on]) => (on ? sessionStorage.setItem(key, 'none') : sessionStorage.removeItem(key)), [PLAIN_KEY, yes]);

/** Every word the stage was at since the tab's page began, in order. */
export const stages = (page) => page.evaluate(() => window.__stages.map(([s]) => s));
/** The same, each with the email Gmail had up at the moment the stage came to be that. */
export const stagesWith = (page) => page.evaluate(() => window.__stages);
/** Forget them: what follows is recorded from here. */
export const forget = (page) => page.evaluate(() => void (window.__stages = window.__stages.slice(-1)));

/** How the page stands, as the user sees it. */
export const sight = (page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
    const id = (r) => r.getAttribute('data-tidings-row');
    const width = (el) => (el ? Math.round(el.getBoundingClientRect().width) : null);
    const left = (el) => (el ? Math.round(el.getBoundingClientRect().left) : null);
    const host = document.getElementById('tidings-list');
    const column = document.querySelector('div.nH.bkK');
    return {
      stage: document.documentElement.getAttribute('data-tidings-stage'),
      rows: rows.map(id),
      cursor: rows.filter((r) => r.classList.contains('btb')).map(id),
      unread: rows.filter((r) => r.classList.contains('zE')).map(id),
      // The panel of bundles: there or not, and how (wide, rail).
      panel: document.documentElement.getAttribute('data-tidings-panel'),
      // Our list and Gmail's column: how wide each stands on the page, and where.
      list: width(host),
      column: width(column),
      listLeft: left(host),
      columnLeft: left(column),
      // The email Gmail's reader has up.
      email: document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null,
      address: location.hash.replace(/^#/, ''),
      steps: history.length,
    };
  });

/**
 * Where things stand on the page, in px to one decimal: [left, top, width, height], null for what takes no
 * room. Gmail's own list, divider and pane are those of the view Gmail has on show.
 */
export const boxes = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r && (r.width || r.height) ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null;
    };
    const q = (s) => document.querySelector(s);
    const main = q('div[role="main"]');
    const ours = document.getElementById('tidings-list');
    const side = document.getElementById('tidings-panel');
    const card = q('div.nH.bkK > div.nH');
    return {
      row: box(q('div.aqk')),
      menu: box(q('div.aeN')),
      // The panel of bundles: whether it is there and how (wide, rail), where it stands, its corners.
      panelWord: document.documentElement.getAttribute('data-tidings-panel'),
      panel: box(side),
      panelCorners: side ? getComputedStyle(side).borderRadius : null,
      // The header of our list, and the band under it.
      head: box(ours?.querySelector(':scope > .tidings-head')),
      band: box(ours?.querySelector(':scope > .tidings-band')),
      column: box(q('div.nH.bkK')),
      card: box(card),
      // The corners of the card on its left side.
      cardLeft: card ? [getComputedStyle(card).borderTopLeftRadius, getComputedStyle(card).borderBottomLeftRadius] : null,
      gList: box(main?.querySelector('.Nu.tf')),
      gDivide: box(main?.querySelector('.Nt')),
      gPane: box(main?.querySelector('.Nu.S3')),
      gRow: box(main?.querySelector('tr.zA')),
      host: box(ours),
      hostCorners: ours ? getComputedStyle(ours).borderRadius : null,
      divide: box(document.getElementById('tidings-divide')),
      pane: box(document.getElementById('tidings-pane')),
      scroller: box(ours?.querySelector('.tf')),
      firstRow: box(ours?.querySelector('[data-tidings-row]')),
      cursorRow: box(ours?.querySelector('[data-tidings-row].btb')),
      // How far the page itself is scrolled (it never should be), and how high it is against the window.
      scrolled: [document.documentElement.scrollTop, document.body.scrollTop],
      over: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - innerHeight,
    };
  });

/**
 * The panel of bundles as the user sees it: how it stands (wide, rail, null when it is not there), whether
 * it shows the keys' mark, what its footer says, and its entries from the top: each with its key, its name,
 * its count and whether it shows something new (the wide panel only), whether it is the one on screen (`on`)
 * and the one the keys are on (`cur`), and where it stands. `lines`: where the lines between the groups stand.
 */
export const panel = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r && (r.width || r.height) ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null;
    };
    const root = document.getElementById('tidings-panel')?.shadowRoot;
    const aside = root?.querySelector('aside');
    return {
      word: document.documentElement.getAttribute('data-tidings-panel'),
      focused: !!aside?.classList.contains('focused'),
      head: box(root?.querySelector('.head')),
      title: root?.querySelector('.head .title')?.textContent ?? null,
      list: box(root?.querySelector('.list')),
      foot: box(root?.querySelector('.foot')),
      // What stands in it, by name.
      views: [...(root?.querySelectorAll('.foot > *') ?? [])].map((e) => e.title),
      lines: [...(root?.querySelectorAll('.sep') ?? [])].map(box),
      // (Not the row of a bundle that is gone and can still be seen leaving.)
      rows: [...(root?.querySelectorAll('[data-key]:not(.leaving)') ?? [])].map((r) => ({
        key: r.getAttribute('data-key'),
        name: r.querySelector('.name')?.textContent ?? null,
        count: r.querySelector('.c')?.textContent ?? null,
        fresh: !!r.querySelector('.new'),
        on: r.classList.contains('on'),
        cur: r.classList.contains('cur'),
        done: r.classList.contains('done'),
        // Its mark: the house, a square in its colour, or (on the rail) a short line.
        mark: r.querySelector('.home-ic') ? 'house' : r.querySelector('.mark.dash') ? 'line' : 'square',
        color: r.querySelector('.sq') ? getComputedStyle(r.querySelector('.sq')).backgroundColor : null,
        box: box(r),
      })),
    };
  });

/** The header above our list: where it stands, the name it says, what it says is new, and whether it shows the house. */
export const header = (page) =>
  page.evaluate(() => {
    const host = document.querySelector('#tidings-list > .tidings-head');
    const root = host?.shadowRoot;
    const r = host?.getBoundingClientRect();
    return {
      box: r && (r.width || r.height) ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null,
      name: root?.querySelector('h1')?.textContent ?? null,
      fresh: root?.querySelector('.bh-new')?.textContent ?? null,
      home: !!root?.querySelector('.bh-home'),
    };
  });

/**
 * The whole inbox in our list, by a click on "Inbox" in Gmail's own menu: it has no entry in our panel, and a
 * tab starts on Home. For whatever is about the rows of the inbox. (The mouse goes out of the way again.)
 */
export async function toInbox(page) {
  await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''), null, 30_000);
  // (In its first line: a name that is broken over two has nothing of itself in the middle of the box around both.)
  const at = await page.locator('div.aeN a[href$="#inbox"]').evaluate((a) => a.getClientRects()[0].toJSON());
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.move(0, 0);
  // (Nor does the link keep the focus the click gave it.)
  await page.evaluate(() => document.activeElement?.blur());
  await until(page, () => document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent === 'Inbox');
}

/** Gmail is where it is to be with nothing asked of it: at its inbox, or, behind our list, on the list the user looks at (lib/engine/ahead.ts), with that on show. In the page: `gmailRests()` (e2e/v2/gmail.ts). */
export const resting = (page, ms) => until(page, () => window.gmailRests(), null, ms);

/** What a tab asks of Gmail at its start is over: the inbox was read, the search for Home was made, and Gmail is where it is to be after that. For whatever goes by where Gmail is, or by the length of the tab's history. */
export async function begun(page) {
  const done = () => window.gmail?.presses > 0 && !window.gmail.refreshing && window.gmail.searched && window.gmailRests();
  await until(page, done, null, 30_000);
  await page.waitForTimeout(300);
  await until(page, done);
}

/** A click on the bundle `key` in the panel, with the mouse, in the middle of its row. */
export async function clickBundle(page, key) {
  const at = await page.evaluate((k) => {
    const row = [...(document.getElementById('tidings-panel')?.shadowRoot?.querySelectorAll('[data-key]') ?? [])].find((r) => r.getAttribute('data-key') === k);
    const r = row?.getBoundingClientRect();
    return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
  }, key);
  if (!at) throw new Error(`the panel has no bundle ${key}`);
  await page.mouse.click(at[0], at[1]);
}

/** Waits until the page stands as `test` (run in the page, handed `arg`) says. What was waited for is said when it does not come. */
export async function until(page, test, arg, ms = 15_000) {
  try {
    return await page.waitForFunction(test, arg, { timeout: ms, polling: 20 });
  } catch (e) {
    if (e?.name !== 'TimeoutError') throw e;
    throw new Error(`waited ${ms / 1000} s in vain for ${String(test).replace(/\s+/g, ' ').slice(0, 400)}${arg === undefined || arg === null ? '' : `, with ${JSON.stringify(arg).slice(0, 200)}`}`);
  }
}
/** What stands beside the panel is on its way: it glides over when an email folds the panel, and back (lib/engine/glide.ts), and the rows of our list with it, which set off a frame later (lib/engine/slides.ts). */
const gliding = () => document.getAnimations().some((a) => a.constructor.name === 'Animation' && a.timeline === document.timeline && a.playState === 'running' && a.effect.target.matches('#tidings-list, div.nH.bkK, div.Tm, [data-tidings-glides]'));
/** The stage has this word, and the page stands: a box that is read while it glides over is on its way to its place. */
export const stageIs = async (page, stage, ms) => {
  await until(page, (s) => document.documentElement.getAttribute('data-tidings-stage') === s, stage, ms);
  if (!(await page.evaluate(gliding))) return;
  await until(page, `!(${gliding})()`);
  await page.waitForTimeout(50);
};

const checks = [];
const began = Date.now();
/**
 * One thing that has to hold. A line starting with FAIL fails the script (e2e/run-all.mjs), and where the pictures of it
 * are stands under it (failing.mjs). With CLOCK=1 each says when it was looked at: for whoever has to make a script shorter.
 */
export function check(what, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  checks.push(ok);
  after(what);
  if (process.env.CLOCK) console.log(`${((Date.now() - began) / 1000).toFixed(1)} s: ${what}`);
  if (ok) return;
  console.log(`FAIL ${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
  show(what, got);
}
/** The time on the page's own clock. */
export const clock = (page) => page.evaluate(() => performance.now());
/** From here on the page writes down when Gmail was told of each change, and which email it had up at that moment: [kind, ms on its clock, email]. */
export const listen = (page) =>
  page.evaluate(() => {
    const { did } = window.gmail;
    window.__told = [];
    did.push = (...changes) => {
      for (const d of changes) window.__told.push([d.op.type, performance.now(), window.gmail.opened]);
      return Array.prototype.push.apply(did, changes);
    };
  });
export const told = (page) => page.evaluate(() => window.__told);
/** Those times, for whoever reads along: no check goes by them, for a busy machine takes longer. */
export const times = (what, from, changes) => console.log(`     ${what}: ${changes.map(([kind, at]) => `${kind} ${Math.round(at - from)} ms`).join(', ')}`);
/** The end of a script: how many held, and the page's errors. */
export function report(errs) {
  const held = checks.filter(Boolean).length;
  console.log(`${held} of ${checks.length} checks held${held < checks.length ? `; pictures of the others are in ${folder()}` : ''}`);
  console.log('errors', errs);
}
