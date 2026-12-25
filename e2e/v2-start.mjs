// An email the user goes to by one of Gmail's own ways, in the new structure (lib/engine/visits.ts), in a real browser
// with the extension loaded and the tab switched to it, on the stand-in of the unit tests in a real tab
// (e2e/lib/v2.mjs). In both layouts, and looked at frame by frame as the browser painted them:
// - a reload while an email is read (which is a tab opened on that email's address): once the email is there it is in
//   every frame, with no list of Gmail's and no empty page in any of them; it is the email being read, with our panel
//   beside it, and in the split layout our list, which may be there a moment before the email is;
// - closed with Esc, our list is there with the cursor on the email's row, and until then the email: no frame is empty;
// - the browser's Forward after its Back, with the tab's own history: the email is the one being read, and j goes on;
// - mail that is not in the inbox: Gmail's own view of it stays, with our panel beside it, until Esc.
import { begun, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';
import { filmed } from './lib/failing.mjs';
import { record } from './lib/frames.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const MAILS = [mail(9, { inbox: false }), ...[8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n))];
// Each part of the page in a colour of its own: an email in Gmail's reader, Gmail's own rows, ours.
const COLORS = `
div.a3s { background: #ff00ff !important; }
div.bkK tr.zA { background: #00ffff !important; }
#tidings-list, #tidings-list * { background-color: #ffff00 !important; }
`;
const PARTS = { email: ([r, g, b]) => r > 200 && g < 60 && b > 200, "Gmail's rows": ([r, g, b]) => r < 60 && g > 200 && b > 200, 'our rows': ([r, g, b]) => r > 200 && g > 200 && b < 60 };
/** The short id of an email, as a link has it. */
const short = (n) => (1000 + n).toString(16).padStart(16, '0');

/** What is in a frame: an email, Gmail's own rows, ours; or none of them. */
const inFrame = (png) => {
  const has = Object.entries(PARTS).filter(([, is]) => {
    let n = 0;
    for (let i = 0; i < png.data.length && n < 300; i += 4 * png.channels) if (is(png.data.subarray(i, i + 3))) n++;
    return n >= 300;
  });
  return has.map(([name]) => name).join(' and ') || 'nothing';
};
let film;
/** What was painted since the last time, up to how the page stands now: what the frames show one after the other, each thing once for as long as it stands. (With the first frame of each, for a check that does not hold.) */
const painted = async () => {
  await film.now();
  const story = film.cut().map((png) => [inFrame(png), png.file]).filter(([s], i, all) => s !== all[i - 1]?.[0]);
  return filmed(story.map(([s]) => s), story);
};
const settled = () => page.waitForTimeout(2600);
const how = () =>
  page.evaluate(() => ({
    stage: document.documentElement.getAttribute('data-tidings-stage'),
    panel: document.documentElement.hasAttribute('data-tidings-panel'),
    up: window.gmail.opened,
    cursor: document.querySelector('#tidings-list tr.btb')?.getAttribute('data-tidings-row') ?? null,
  }));

for (const split of [false, true]) {
  const where = split ? 'split' : 'alone';
  const reading = split ? 'read-split' : 'read';
  const beside = split ? 'email and our rows' : 'email';
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split }, COLORS));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await begun(page);
  film = await record(page);

  // The third email is read, and the tab is loaded again.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await stageIs(page, reading);
  await settled();
  await painted();
  const address = await page.evaluate(() => location.hash);
  const t0 = Date.now();
  await page.reload();
  await until(page, (id) => window.gmail?.opened === id, idOf(6));
  const upAfter = Date.now() - t0;
  await settled();
  const start = await painted();
  const from = start.indexOf(beside);
  check(`${where}, a reload while reading: the email is there, and in every frame from then on`, start.slice(from), [beside]);
  check(`${where}, a reload while reading: nothing but an empty page${split ? ' or our list' : ''} before it`, start.slice(0, from).filter((s) => s !== 'nothing' && !(split && s === 'our rows')), []);
  check(`${where}, a reload while reading: it is the email being read`, await how(), { stage: reading, panel: true, up: idOf(6), cursor: idOf(6) });
  check(`${where}, a reload while reading: the address is as it was`, await page.evaluate(() => location.hash), address);

  await page.keyboard.press('Escape');
  await settled();
  check(`${where}, Esc: our list, with nothing empty and no list of Gmail's in between`, (await painted()).filter((s) => s !== start.at(-1)), ['our rows']);
  check(`${where}, Esc: the cursor is on its row`, await how(), { stage: await page.evaluate(() => document.documentElement.getAttribute('data-tidings-stage')), panel: true, up: null, cursor: idOf(6) });
  await page.waitForTimeout(1500);
  check(`${where}, Esc: it does not come up again`, await painted(), ['our rows']);

  // The browser's Back and Forward, with the tab's own history.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await stageIs(page, reading);
  await settled();
  await page.evaluate(() => history.back());
  await until(page, () => window.gmail.opened === null);
  await settled();
  check(`${where}, the browser's Back: our list`, [(await painted()).at(-1), (await how()).up], ['our rows', null]);
  await page.evaluate(() => history.forward());
  await until(page, (id) => window.gmail.opened === id, idOf(5));
  await settled();
  // (The page stands still until then: a frame of our list alone is there or not, and none comes after the email.)
  check(`${where}, its Forward: the email, and nothing in between`, (await painted()).filter((s, i) => i || s !== 'our rows'), [beside]);
  check(`${where}, its Forward: it is the email being read`, await how(), { stage: reading, panel: true, up: idOf(5), cursor: idOf(5) });
  await page.keyboard.press('j');
  await until(page, (id) => window.gmail.opened === id, idOf(4));
  await settled();
  check(`${where}, j goes on to the next one`, [await how(), (await painted()).at(-1)], [{ stage: reading, panel: true, up: idOf(4), cursor: idOf(4) }, beside]);
  await page.keyboard.press('Escape');
  await settled();
  await painted();

  // Mail that is not in the inbox, by its address.
  await page.evaluate((h) => void (location.hash = h), '#inbox/' + short(9));
  await until(page, (id) => window.gmail.opened === id, idOf(9));
  await settled();
  check(`${where}, an email that is not in the inbox: Gmail's own view of it`, (await painted()).filter((s, i) => i || s !== 'our rows'), ['email']);
  check(`${where}, an email that is not in the inbox: with our panel, and it stays`, await how(), { stage: 'native', panel: true, up: idOf(9), cursor: idOf(4) });
  await page.keyboard.press('Escape');
  await settled();
  check(`${where}, Esc: our list again`, [(await painted()).at(-1), (await how()).up], ['our rows', null]);
  await film.stop();
  console.log(`${where}: the email is up ${upAfter} ms after the reload was asked for`);
}

report(b.errs);
await b.close();
