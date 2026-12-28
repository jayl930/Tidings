// The hurried user for the real Gmail (e2e/live/keys.js), on the stand-in: that the tool itself works, before anybody
// takes it to a real mailbox. It is put together by its own script, pasted into a page that is there already, and asked
// what to send, as a person or a tool does it there.
// - A run with rounds of mail brought back with an email open: every kind of what comes behind the z's, nothing wrong is
//   said, and the mailbox is as before but for what was read. The inbox has three pages, so Gmail is not at its first one
//   for much of it: it stands on the page the user is on (lib/engine/ahead.ts), as it will on the real one.
// - It does notice: a picture that is up for longer than it is told, an email that is not where it was, or its text (by where
//   that stands, not by how far the email is scrolled), another email in its place, a change Gmail is never told of.
// - Asked again at once, it sends the z's while the email is still rising into its place, or right behind a Space: that
//   motion, and the rest of that scroll, are no fault (live, 1.0.476: 18 and 44 px). A text that stands 18px off is.
// - Something it found by itself (seed 41): an email that was read far down is closed, and the next one opened stands at
//   its start.
// - The picture that stands over an email for the frames in which Gmail builds it anew after its own Undo
//   (lib/engine/rebuilt.ts) is no trip away from an email that has just come up: it goes through with that.
// More of it: LIVE_KEYS="<seed>,<keys>[,<how much of it with mail brought back>]" node e2e/v2-live-keys.mjs <extension dir>. LIVE_SAY=1 says every round, LIVE_OWN=1
// goes by the tool's own limits. LIVE_PAGE=2 gives it the mails of Gmail's second page alone (8 rows each);
// LIVE_PICTURES=1: the mails have pictures that come late, LIVE_SLOW=1: Gmail takes 0.6 to 1.2 s for a mail it has not loaded, LIVE_AWAY=1: Gmail does
// not stand on the list the user looks at. LIVE_ONLY=1: nothing but that one run.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asReal } from './lib/pane.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, toInbox, until } from './lib/v2.mjs';

const dir = mkdtempSync(join(tmpdir(), 'live-keys-'));
const file = join(dir, 'live-keys.js');
execFileSync('sh', [fileURLToPath(new URL('live/make.sh', import.meta.url)), file]);
const TOOL = readFileSync(file, 'utf8');
rmSync(dir, { recursive: true });

const [SEED, KEYS, TRIPS = 0.8] = (process.env.LIVE_KEYS ?? '1,55').split(',').map(Number);
const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const MAILS = Array.from({ length: 24 }, (_, i) => mail(24 - i, { unread: false, labels: i % 3 ? ['Work'] : [] }));
const PAGE = Number(process.env.LIVE_PAGE ?? 0);
const ALL = MAILS.map((f) => f.id);
/** The mails it may touch. */
const MINE = PAGE ? ALL.slice((PAGE - 1) * 8, PAGE * 8) : ALL;
/** Four pictures, as in the mail of live round 26: they come 0.7 to 1.6 s after the text. */
const picture = (high, nth) => `<img class="fake-picture" data-height="${high}" style="display:block;height:${high}px" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='600' height='${high}'><rect width='600' height='${high}' fill='#cde'/><!--${nth}--></svg>`)}">`;
const lines = (n, from = 0) => Array.from({ length: n }, (_, i) => `<p style="margin:0;height:40px">Line ${from + i + 1}.</p>`).join('');
const TEXT = `${picture(42, 1)}${lines(10)}${picture(262, 2)}${lines(40, 10)}${picture(300, 3)}${lines(10, 50)}${picture(300, 4)}${lines(10, 60)}`;
const MORE = {
  ...(process.env.LIVE_PICTURES ? { texts: Object.fromEntries(MAILS.map((m) => [m.id, TEXT])), pictures: [700, 1000, 1300, 1600] } : {}),
  ...(process.env.LIVE_AWAY ? { ahead: false } : {}),
};
/** Wide on purpose: this looks at the tool, and not at how quick the screen is. (GitHub's machines are slower than any user's.) */
const WIDE = { picture: 4000, fresh: 1000, comes: 6000, up: 6000, owed: 15_000, empty: 500, opens: 3000 };
/** Emails one can be further down in. */
const CSS = 'div.a3s { min-height: 1400px; }';

/** A mailbox nobody has touched, and the tool pasted into it. */
async function begin(more = {}) {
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
async function drive(options, breaks = '', { most = 400, quick = false } = {}) {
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
const why = (is) => (is.done ? 'done' : `${is.stop} ${JSON.stringify(is.detail ?? null)?.slice(0, 900)}`);
const mailbox = () => page.evaluate(() => [...window.gmail.box].map(([id, f]) => [id, f.inbox, f.starred].join(' ')).join());

await begin();
{
  const was = await mailbox();
  const is = await drive({ seed: SEED, keys: KEYS, trips: TRIPS, limits: process.env.LIVE_OWN ? {} : WIDE });
  check('it goes through to its end', why(is), 'done');
  const says = await page.evaluate(() => window.hammer.report());
  if (process.env.LIVE_SAY) for (const r of says.trips) console.log(`     ${JSON.stringify(r)}`);
  const by = (what) => [...new Set(says.trips.map((r) => r[what]))].sort().join(', ');
  console.log(`     ${says.keys} keys, ${says.trips.length} rounds with mail brought back: from ${by('how')}, and then ${by('then')}; pictures up for ${says.trips.flatMap((r) => r.pictures).join(' ')} ms; Gmail owed something until ${says.trips.map((r) => r.owed).join(' ')} ms`);
  const ups = says.last.filter((x) => /^(open|next|outOpen)$/.test(x.what)).map((x) => `${x.what} ${x.settled}`);
  if (process.env.LIVE_SAY) console.log(`     the last emails that were asked for, up when it looked after so many ms: ${ups.join(', ')}`);
  if (!process.env.LIVE_ONLY) check('with rounds of every way there', [by('how'), says.trips.length >= 5, says.trips.some((r) => r.pictures.length), says.trips.some((r) => r.down > 0)], ['email to email, the list, the list, at once', true, true, true]);
  check(`it knows where Gmail stood behind the list: ${JSON.stringify(says.gmailAt)}`, says.gmailAt["the user's list"] > 0, true);
  check('the list is as at the start, and so is the mailbox', [says.listAsAtTheStart, (await mailbox()) === was], [true, true]);
}

/** Each is broken from the z's on, and what the tool says of it. */
const BROKEN = [
  ['the picture is up for more than 5 ms', { limits: { picture: 5 } }, '', /the picture is up for more than 5 ms/],
  ['the picture stands over an email that has just come up', { limits: { fresh: 1e6 } }, '', /the picture came over/],
  // (Told so for one frame. Put on the page itself, it is taken off again before a frame shows it.)
  ['another email stands in its place', {}, "const e = window.__eyes; const each = e.each; e.each = (t, f) => { e.each = each; each(t, { ...f, stage: 'read-split', email: 'thread-f:9', picture: false }); };", /thread-f:9 is up in the place of/],
  // (Every 0.7 s, for the first round with nothing behind the z's may be a later one. With text that is still in sight further down.)
  ['the text of the email goes 60px down by itself, and the email is scrolled as far as before', { seed: 45, texts: Object.fromEntries(MAILS.map((m) => [m.id, TEXT])) }, "const st = document.head.appendChild(document.createElement('style')); st.textContent = 'div.a3s { transform: translateY(60px); }'; setInterval(() => (st.disabled = !st.disabled), 700);", /what is read in the email st(ood|ands) -?\d+ px from its place/],
  ['Gmail is never told of a change', { limits: { owed: 4000 } }, "setInterval(() => localStorage.setItem('tidings-owed:x:y', '[{}]'), 50);", /^Gmail is still owed \d/],
];
for (const [what, options, js, says] of process.env.LIVE_ONLY ? [] : BROKEN) {
  await begin(options.texts && { texts: options.texts });
  const is = await drive({ seed: options.seed ?? SEED, keys: 120, trips: 1, limits: { ...WIDE, ...options.limits } }, js);
  check(`it says so where ${what}`, says.test(why(is)) || why(is), true);
}
// ---- the z's in the middle of a motion ----
if (!process.env.LIVE_ONLY) {
  /** An email comes up some 0.45 s after it was asked for: right when the tool looks. */
  const soon = () => page.evaluate(() => {
    Object.assign(window.gmail, { newAfter: [420, 480], onAfter: [20, 60] });
    window.__rose = 0;
    const next = window.hammer.next;
    window.hammer.next = () => {
      const to = next();
      const part = document.querySelector('div.nH.bkK div.Tm:has(h2.hP)')?.firstElementChild;
      if (to.send === 'z z' && part?.getAnimations().length) window.__rose++;
      return to;
    };
  });
  // (With lines in it: there is something to read further down as well.)
  const texts = Object.fromEntries(MAILS.map((m) => [m.id, lines(60)]));
  const quick = async (space, breaks = '') => {
    await begin({ texts });
    await soon();
    return drive({ seed: SEED, keys: 40, trips: 1, limits: { ...WIDE, moves: 100 }, only: { how: 'email to email', then: 'nothing', space } }, breaks, { most: 20_000, quick: true });
  };
  const seen = () => page.evaluate(() => ({ rose: window.__rose, trips: window.hammer.report().trips }));
  check('z z while the email still rises: nothing wrong is said', why(await quick(false)), 'done');
  const rose = await seen();
  check('some of them did come in that motion', [rose.rose > 0, rose.trips.every((t) => t.moved && t.down === 0)], [true, true]);
  // (So high a window that the way of a Space, 777 px, takes longer than the 400 ms after which the tool goes on.)
  await page.setViewportSize({ width: 1280, height: 937 });
  check('z z as soon as may be behind a Space: nothing wrong is said', why(await quick(true)), 'done');
  const { trips } = await seen();
  check('and each was as far down as a Space goes', [trips.length > 1, new Set(trips.map((t) => t.down)).size, trips.every((t) => t.moved && t.down > 300)], [true, 1, true]);
  await page.setViewportSize({ width: 1280, height: 800 });
  const off = why(await quick(false, "document.head.appendChild(document.createElement('style')).textContent = 'div.a3s { transform: translateY(18px); }';"));
  check('it says so where the text goes 18px down for good', /what is read in the email stood 1[789] px from its place/.test(off) || off, true);
}
// (Only in a browser: it gives a part that scrolls again its old place back, lib/engine/emailScroll.ts.)
if (!process.env.LIVE_ONLY) {
  await begin();
  const at = () => page.evaluate(() => { const h = document.querySelector('div.nH.bkK div[role="main"] h2.hP'); return [h?.getAttribute('data-thread-perm-id') ?? null, Math.round(h?.closest('div.Tm').scrollTop ?? -1), document.documentElement.getAttribute('data-tidings-stage')]; });
  const rests = async (key, ms = 1500) => (await page.keyboard.press(key), await page.waitForTimeout(ms), at());
  for (const key of ['j', 'j', 'j']) await page.keyboard.press(key);
  const opened = await rests('Enter');
  const down = await rests('Space');
  await rests('u');
  await page.keyboard.press('j');
  const next = await rests('Enter');
  check('an email is read far down and closed: the next one stands at its start', [opened, down[1] > 300, next], [[ALL[3], 0, 'read-split'], true, [ALL[4], 0, 'read-split']]);
}
report(b.errs);
await b.close();
