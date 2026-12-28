// A tab opened on an email of the inbox that stands on a further page than Gmail's first (lib/engine/ownHead.ts), in a
// real browser, on the stand-in of the unit tests (e2e/lib/v2.mjs; an email of the first page is in e2e/v2-start.mjs).
// Seen on real Gmail in live round 17: our list was there for a tenth of a second, then the panel went from 64 to 264 px
// and the email stood at the full width. In both layouts, looked at from the moment our list or the email is there:
// - the email is the one being read, in the split layout beside our list, and the panel has one width all the time;
// - in the split layout list and email come in the same frame, though the email's chips are late: nothing stands at the
//   full width before (seen on real Gmail in live round 19, for 1.6 and 2.4 s);
// - k has the inbox read until it is known where that leads, and goes there; Escape leads to our list;
// - the count over our list says how many the inbox has, not how many rows are there yet;
// - with an archive of it that is still to be told (e on Home, then F5) it stands the same, and Escape has Gmail told.
import { begun, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n));
/** The short id of an email, as a link has it. */
const short = (n) => (1000 + n).toString(16).padStart(16, '0');
/** From the start of each page: how it stands at every frame, each thing once for as long as it stands so. */
await page.addInitScript(() => {
  const seen = (window.seen = []);
  const counts = (window.counts = []);
  const look = () => {
    const place = document.querySelector('#tidings-list .tidings-bar .ar5');
    if (place?.offsetWidth && place.checkVisibility({ visibilityProperty: true }) && place.textContent.trim() !== counts.at(-1)) counts.push(place.textContent.trim());
    const stage = document.documentElement?.getAttribute('data-tidings-stage');
    if (stage && stage !== 'boot') {
      const email = document.querySelector('div[role="main"] h2.hP')?.getBoundingClientRect();
      const now = `${stage}, panel ${Math.round(document.querySelector('#tidings-panel')?.getBoundingClientRect().width ?? 0)}${email?.width && /read|native/.test(stage) ? ', email' : ''}`;
      if (now !== seen.at(-1)) seen.push(now);
    }
    requestAnimationFrame(look);
  };
  look();
});
const how = () => page.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), window.gmail.opened]);

for (const split of [false, true]) {
  const where = split ? 'split' : 'alone';
  const reading = split ? 'read-split' : 'read';
  const setup = { mails: MAILS, quirks: { bySelf: 0 }, split, page: 3 };
  /** The tab is opened on that email, which our screen has seen before in this browser. */
  const open = async (n, mailbox) => {
    b.serve('<!doctype html><title>Gmail</title>', mailbox);
    await page.goto(ELSEWHERE);
    b.serve(await fakeGmail(setup), mailbox);
    await page.goto(GMAIL + '#inbox/' + short(n));
    await stageIs(page, reading);
    await page.waitForTimeout(800);
  };
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail(setup));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await begun(page);
  // (The inbox is noted down for the next tab a second after it was read: lib/app/inboxNote.ts.)
  await page.waitForTimeout(1500);
  await page.keyboard.press('Enter');
  await stageIs(page, reading);
  await page.waitForTimeout(500);

  await open(4);
  const seen = await page.evaluate(() => window.seen);
  const last = `${reading}, panel ${split ? 64 : 264}, email`;
  check(`${where}: the email comes up ${split ? 'beside our list, which may be there a moment before it' : 'alone'}, and the panel has one width`, seen.filter((s) => !(split && s === 'list-split, panel 64')), [last]);
  check(`${where}: it is the one being read`, await how(), [reading, idOf(4)]);
  await page.keyboard.press('k');
  await until(page, (id) => window.gmail.opened === id, idOf(5));
  await stageIs(page, reading);
  check(`${where}, k: the one above it on that page`, await how(), [reading, idOf(5)]);

  await open(4);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  check(`${where}, Escape: our list, at once`, [/^list/.test((await how())[0]), await page.locator('#tidings-list tr.zA').count() >= 3], [true, true]);
  await until(page, () => document.querySelectorAll('#tidings-list tr.zA').length === 8);
  const marked = () => page.evaluate(() => [...document.querySelectorAll('#tidings-list tr.btb')].map((r) => ((b, l) => [r.getAttribute('data-tidings-row'), b.height > 0 && b.top >= l.top && b.bottom <= innerHeight])(r.getBoundingClientRect(), document.querySelector('#tidings-list').getBoundingClientRect())));
  check(`${where}, Escape: its row is under the cursor and in sight once the page with it was read`, await marked(), [[idOf(4), true]]);

  // (Eight in the inbox, on pages of three. The page has no other count of them than Gmail's own: lib/core/inboxCount.ts.
  // The count is drawn in the step the rows are, and it is looked at once in each frame: a machine with too much to do had
  // the eight rows and had painted nothing since the first six. The rows below the first page are there as they were noted.)
  const counts = await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(window.counts))));
  check(`${where}, Escape: the count over our list is of all of the inbox at every moment, though its pages come one by one`, [counts[0], counts.at(-1), counts.filter((c) => !c.endsWith(' of 8'))], ['1–8 of 8', '1–8 of 8', []]);

  // e takes it, and the one below it comes up in the split layout, though no list has shown either of them.
  await open(4);
  await page.keyboard.press('e');
  await until(page, (id) => !window.gmail.box.get(id).inbox, idOf(4));
  if (split) await until(page, (id) => window.gmail.opened === id, idOf(3));
  else await until(page, (id) => document.querySelector('#tidings-list tr.btb')?.getAttribute('data-tidings-row') === id, idOf(3));
  // (Its row is there by the note of the tab before, sooner than Gmail has left the email.)
  if (!split) await until(page, () => window.gmail.opened === null);
  check(`${where}, e: ${split ? 'the one below it is up' : 'our list, with the cursor on the one below it'}`, await how(), split ? ['read-split', idOf(3)] : ['list', null]);

  // (Written down by the tab before: e on Home, with the email up.)
  await page.evaluate((id) => localStorage.setItem('tidings-owed:u0', JSON.stringify([{ id, last: window.gmail.lastOf(id) }])), idOf(4));
  await open(4, { same: true });
  check(`${where}, its archive still to be told: it stands the same, and is in the inbox`, [...(await how()), await page.evaluate((id) => window.gmail.box.get(id).inbox, idOf(4))], [reading, idOf(4), true]);
  await page.keyboard.press('Escape');
  await until(page, (id) => !window.gmail.box.get(id).inbox && !localStorage.getItem('tidings-owed:u0'), idOf(4));
  check(`${where}, Escape: Gmail was told of it, and nothing is written down any more`, await page.evaluate(() => [window.gmail.did.map((d) => d.op.type), localStorage.getItem('tidings-owed:u0')]), [['archive'], null]);
}

report(b.errs);
await b.close();
