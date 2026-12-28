// The hurried user for the real Gmail (e2e/live/keys.js) on the stand-in: the tool pasted into a page of its own, and somebody
// who sends what it asks for. For the scripts that look whether it works: v2-live-keys.mjs, which also says what can be
// asked of them from outside (LIVE_...), v2-live-keys-notices.mjs and v2-live-keys-motion.mjs.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asReal } from './pane.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, toInbox, until } from './v2.mjs';

const dir = mkdtempSync(join(tmpdir(), 'live-keys-'));
const file = join(dir, 'live-keys.js');
execFileSync('sh', [fileURLToPath(new URL('../live/make.sh', import.meta.url)), file]);
const TOOL = readFileSync(file, 'utf8');
rmSync(dir, { recursive: true });

export const [SEED, KEYS, TRIPS = 0.8] = (process.env.LIVE_KEYS ?? '1,55').split(',').map(Number);
export const b = await launch(process.argv[2]);
export const page = await b.ctx.newPage();
export const MAILS = Array.from({ length: 24 }, (_, i) => mail(24 - i, { unread: false, labels: i % 3 ? ['Work'] : [] }));
const PAGE = Number(process.env.LIVE_PAGE ?? 0);
export const ALL = MAILS.map((f) => f.id);
/** The mails it may touch. */
const MINE = PAGE ? ALL.slice((PAGE - 1) * 8, PAGE * 8) : ALL;
/** Four pictures, as in the mail of live round 26: they come 0.7 to 1.6 s after the text. */
const picture = (high, nth) => `<img class="fake-picture" data-height="${high}" style="display:block;height:${high}px" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='600' height='${high}'><rect width='600' height='${high}' fill='#cde'/><!--${nth}--></svg>`)}">`;
export const lines = (n, from = 0) => Array.from({ length: n }, (_, i) => `<p style="margin:0;height:40px">Line ${from + i + 1}.</p>`).join('');
export const TEXT = `${picture(42, 1)}${lines(10)}${picture(262, 2)}${lines(40, 10)}${picture(300, 3)}${lines(10, 50)}${picture(300, 4)}${lines(10, 60)}`;
const MORE = {
  ...(process.env.LIVE_PICTURES ? { texts: Object.fromEntries(MAILS.map((m) => [m.id, TEXT])), pictures: [700, 1000, 1300, 1600] } : {}),
  ...(process.env.LIVE_AWAY ? { ahead: false } : {}),
};
/** Wide on purpose: this looks at the tool, and not at how quick the screen is. (GitHub's machines are slower than any user's.) */
export const WIDE = { picture: 4000, fresh: 1000, comes: 6000, up: 6000, owed: 15_000, empty: 500, opens: 3000 };
/** Emails one can be further down in. */
const CSS = 'div.a3s { min-height: 1400px; }';

/** A mailbox nobody has touched, and the tool pasted into it. */
export async function begin(more = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await page.evaluate(() => localStorage.clear());
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, replies: true, split: true, page: 8, labels: ['Work'], ...MORE, ...more }, CSS));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  if (process.env.LIVE_SLOW) await page.evaluate(() => void (window.gmail.newAfter = [600, 1200]));
  await asReal(page);
  // (Page by page: rows that come in later count as mail that changed.)
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, ALL.length, 30_000);
  await page.waitForTimeout(1500);
  check('the tool, pasted into the page, is ready', /^ready/.test(await page.evaluate(TOOL)), true);
}
/** What it asks for is sent, until it is done or stops. `breaks`: done to the page right before the first z's are sent. `quick`: it is asked again at once, however long it says to wait. */
export async function drive(options, breaks = '', { most = 400, quick = false } = {}) {
  const said = await page.evaluate(([ids, o]) => window.hammer.start(ids, o), [MINE, options]);
  if (!said.ready) return said;
  for (let i = 0; i < most; i++) {
    const to = await page.evaluate(() => window.hammer.next());
    if (to.stop || to.done) return to;
    if (breaks && (quick ? to.send === 'z z' : to.send?.startsWith('z z'))) await page.evaluate(`{ ${breaks} }`), (breaks = '');
    if (to.wait) await page.waitForTimeout(quick ? 10 : to.wait);
    else for (const key of to.send.split(' ')) await page.keyboard.press(key, { delay: 5 });
  }
  return { stop: 'it goes on for ever' };
}
export const why = (is) => (is.done ? 'done' : `${is.stop} ${JSON.stringify(is.detail ?? null)?.slice(0, 900)}`);
