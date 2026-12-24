// The new structure in a real browser. Gmail's page is the stand-in the unit tests run against
// (lib/fakepage/page.ts), bundled for the tab (e2e/v2/gmail.ts) and answered at Gmail's address; the
// extension is loaded beside it and switched to the new structure for the tab, the way it is for a
// live check: sessionStorage 'tidings-v2' = '1', then a reload.
import { build } from 'esbuild';
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeWelcome } from './close-welcome.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const GMAIL = 'https://mail.google.com/mail/u/0/';
/** A page of Gmail's site that is not its app: none of our scripts does anything there. */
export const ELSEWHERE = 'https://mail.google.com/elsewhere';
export const V2_KEY = 'tidings-v2';

let bundled;
/** Gmail's page as one script for the tab. */
const script = async () =>
  (bundled ??= (await build({ entryPoints: [path.join(here, '../v2/gmail.ts')], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, logLevel: 'warning' })).outputFiles[0].text);

// Gmail's row laid out as Gmail lays it out: its sidebar, then the one column with everything else; in its
// split layout the list and the email side by side.
const LAYOUT = `
html, body { margin: 0; height: 100%; font: 14px sans-serif; }
div.aqk { display: flex; height: 100%; }
div.aeN { flex: 0 0 256px; display: flex; flex-direction: column; }
div.bkK { flex: 1 1 auto; min-width: 0; }
div.Nr.Nm { display: flex; }
div.Nu.S3 { flex: 1 1 auto; }
table.F { width: 100%; border-collapse: collapse; }
tr.zA { height: 40px; }
tr.btb { outline: 1px solid #888; }
`;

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

/** Gmail's page as the tab is given it. `setup`: see e2e/v2/gmail.ts. */
export async function fakeGmail(setup) {
  const data = JSON.stringify(setup).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Gmail</title><style>${LAYOUT}</style></head><body><script>window.tidingsSetup = ${data};</script><script>${await script()}</script></body></html>`;
}

/**
 * A browser with the extension in it. What Gmail's address answers with is the test's to say (`serve(html)`:
 * every page loaded from then on). Each tab keeps a record of every word the stage was at, from before
 * anything of the page ran (`stages(page)`).
 */
export async function launch(ext) {
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    viewport: { width: 1280, height: 800 },
  });
  closeWelcome(ctx);
  let body = '<!doctype html><title>Gmail</title>';
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body }));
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
  const watch = (page) => page.on('pageerror', (e) => errs.push(String(e)));
  ctx.pages().forEach(watch);
  ctx.on('page', watch);
  return {
    ctx,
    errs,
    serve: (html) => void (body = html),
    close: () => ctx.close(),
  };
}

/** The tab is switched to the new structure ('1'), away from it ('0'), or left to what the browser says (null). */
export const switchTab = (page, to) => page.evaluate(([key, v]) => (v === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, v)), [V2_KEY, to]);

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

/** Waits until the page stands as `test` (run in the page, handed `arg`) says. */
export const until = (page, test, arg, ms = 15_000) => page.waitForFunction(test, arg, { timeout: ms, polling: 20 });
export const stageIs = (page, stage, ms) => until(page, (s) => document.documentElement.getAttribute('data-tidings-stage') === s, stage, ms);

const checks = [];
/** One thing that has to hold. A line starting with FAIL fails the script (e2e/run-all.mjs). */
export function check(what, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  checks.push(ok);
  if (!ok) console.log(`FAIL ${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
}
/** The end of a script: how many held, and the page's errors. */
export function report(errs) {
  console.log(`${checks.filter(Boolean).length} of ${checks.length} checks held`);
  console.log('errors', errs);
}
