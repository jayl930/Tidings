// Gmail's own lists (Sent, a label, Trash) in the new structure, in a real browser: the way from them into our
// panel and back, and Gmail's "go to" keys, g and a letter. Gmail's page is the stand-in of the unit tests in a
// real tab (e2e/lib/v2.mjs), with Gmail's keys turned on (lib/fakepage/ownLists.ts has them).
// The same keys are pressed in the structure in use on the same page, and what comes of each is compared:
// - g and a letter from our list and from the panel: Gmail goes there, nothing is deleted, no picker opens;
// - in Sent no bundle is lit. The left arrow gives the panel the keys, and lights the bundle that was on screen
//   last; Escape gives them back to Gmail's list, whose cursor stayed where it was;
// - the arrows down and up move Gmail's cursor from the page itself, the right arrow opens its email, the left
//   arrow and Escape close it for the list it came from;
// - d deletes in a label's list, by Gmail's own hand, and does nothing in Trash.
// And in the new one alone:
// - after g and a letter from the panel the keys are with the list Gmail went to, and the right arrow in the panel
//   gives them back to Gmail's list as Escape does (in the structure in use the panel keeps them, and the right
//   arrow brings the bundle that is lit);
// - the arrows in the panel bring the next bundle on screen in the place of Sent, in one step: no frame shows
//   anything else, and the panel stays where it is;
// - what is lit beside Sent looks as it does in the structure in use, and stands where it does, to the pixel;
// - # in Trash deletes nothing for good (the structure in use leaves that key to Gmail there, which does);
// - g i brings the whole inbox, and the browser's Back leads to where the user was.
import { check, ELSEWHERE, fakeGmail, forget, GMAIL, launch, mail, panel, report, sight, stageIs, stages, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
// Nine in the inbox, under two labels or none, and three that are not in it. Their numbers are as long as Gmail's
// own: the structure in use tells the address of an email from that of a list by it.
const id = (n) => 'thread-f:' + (1812345678901234000n + BigInt(n));
const LABEL = { 9: 'Work', 8: 'Work', 7: 'News', 5: 'News', 4: 'Work' };
const MAILS = [
  ...[12, 11, 10].map((n) => mail(n, { id: id(n), unread: false, inbox: false })),
  ...[9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { id: id(n), unread: false, labels: LABEL[n] ? [LABEL[n]] : [] })),
];

async function open(mode) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  // (A notice of Gmail's that has faded takes no room there, as in Gmail: this script deletes, and measures after it.)
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 } }, 'div.tVu25 { position: absolute; }'));
  await page.goto(GMAIL + '#inbox');
  await until(page, () => !!window.gmail);
  await page.evaluate(() => void (window.gmail.keys = true));
  if (mode === '1') await toInbox(page);
  else await until(page, () => document.body.classList.contains('gb-in-bundle') && !!document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun[data-key="label:News"]'), null, 30_000);
  // On screen from here on: News.
  await page.locator(`${mode === '1' ? '#tidings-panel' : 'gmail-bundles-panel'} .bun[data-key="label:News"]`).click();
  await page.mouse.move(700, 790);
  await page.waitForTimeout(1500);
}
const address = () => page.evaluate(() => window.gmail.address);
/** Gmail's own list on show, as lib/fakepage/ownLists.ts says it: the row under its cursor in brackets. */
const theirs = () => page.evaluate(() => {
  const view = document.querySelector('div[role="main"]');
  return window.gmail.own.has(view) ? window.gmail.own.says(view).replace(/\d+(\d\d\d)/g, (_, n) => String(Number(n))) : null;
});
/** The bundle that is lit and has the keys, in either structure. */
const lit = (mode) => page.evaluate((tag) => {
  const root = document.querySelector(tag)?.shadowRoot;
  const row = root?.querySelector('.bun.cur');
  return root?.querySelector('.panel.focused') && row ? row.getAttribute('data-key') : null;
}, mode === '1' ? '#tidings-panel' : 'gmail-bundles-panel');
/** What the row of a bundle looks like and where it stands. */
const look = (mode, key) => page.evaluate(([tag, key]) => {
  const row = document.querySelector(tag).shadowRoot.querySelector(`.bun[data-key="${key}"]`);
  const r = row.getBoundingClientRect();
  const css = getComputedStyle(row);
  const name = getComputedStyle(row.querySelector('.name'));
  return [r.left, r.top, r.width, r.height].map(Math.round).concat([css.backgroundColor, css.color, css.boxShadow, css.outlineStyle, name.fontWeight]);
}, [mode === '1' ? '#tidings-panel' : 'gmail-bundles-panel', key]);
const deleted = () => page.evaluate(() => ({ trash: [...window.gmail.box.values()].filter((f) => f.trash).map((f) => Number(f.id.slice(-3))), forever: window.gmail.own.forever.length }));
/** Gmail goes there by its own hand, and has it on show. */
async function goTo(hash) {
  await page.evaluate((h) => window.gmail.visit(h), hash);
  await until(page, () => window.gmail.onShow === 'other');
  await page.waitForTimeout(700);
}
const press = async (key, ms = 450) => {
  await page.keyboard.press(key);
  await page.waitForTimeout(ms);
};

const told = {};
for (const mode of ['0', '1']) {
  await open(mode);
  const log = (told[mode] = []);
  const note = async (what) => log.push([what, await address(), await lit(mode), await theirs()].join(' | '));
  const went = async (what) => log.push([what, await address(), await theirs()].join(' | '));
  // g and a letter, from our list and from the panel. (Each time with the bundle on screen that was there before.)
  for (const [letter, to] of [['t', 'sent'], ['d', 'drafts']]) {
    await page.keyboard.press('g');
    await press(letter, 1500);
    await went(`g ${letter} from the list, to ${to}`);
    await page.locator(`${mode === '1' ? '#tidings-panel' : 'gmail-bundles-panel'} .bun[data-key="label:News"]`).click();
    await page.mouse.move(700, 790);
    await page.waitForTimeout(1500);
    await press('ArrowLeft');
    await page.keyboard.press('g');
    await press(letter, 1500);
    await went(`g ${letter} from the panel, to ${to}`);
    if (mode === '1') check('the keys are with the list Gmail went to', await lit(mode), null);
    await page.locator(`${mode === '1' ? '#tidings-panel' : 'gmail-bundles-panel'} .bun[data-key="label:News"]`).click();
    await page.mouse.move(700, 790);
    await page.waitForTimeout(1500);
  }
  await goTo('sent');
  await page.evaluate(() => document.activeElement?.blur());
  await note('Sent');
  for (const key of ['ArrowLeft', 'Escape', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'j']) {
    await press(key);
    await note(key);
    if (key === 'ArrowLeft') told['look' + mode] = await look(mode, 'label:News');
  }
  for (const back of ['ArrowLeft', 'Escape']) {
    await press('ArrowRight', 900);
    log.push(`the email under the cursor | ${(await address()).replace(/\/.*/, '/…')}`);
    await press(back, 900);
    await note(`${back} closes it`);
  }
  await goTo('label/Work');
  await page.evaluate(() => document.activeElement?.blur());
  await note('Work');
  await press('d', 900);
  await note('d there');
  log.push(JSON.stringify(await deleted()));
  await goTo('trash');
  await press('d', 900);
  log.push('d in Trash | ' + JSON.stringify(await deleted()));
}
check('every key does in the new structure what it does in the one in use', told[1], told[0]);
check('the bundle lit beside Sent looks as it does there, in the same place', told.look1, told.look0);
if (process.env.TOLD) console.log(told);

// ---- the new structure alone (it is on show) ----
await press('Shift+#', 900);
check('# in Trash deletes nothing for good', (await deleted()).forever, 0);
await goTo('sent');
await page.evaluate(() => document.activeElement?.blur());
await press('ArrowLeft');
await press('ArrowRight');
check("the right arrow gives the keys back to Gmail's list, and nothing else changes", [await lit('1'), await address()], [null, 'sent']);
await press('ArrowLeft');
await forget(page);
const before = (await panel(page)).list;
await page.evaluate(() => {
  window.__frames = [];
  const look = () => {
    const at = document.documentElement.getAttribute('data-tidings-stage');
    window.__frames.push(at === 'native' ? 'Sent' : `${at}: ${document.querySelectorAll('#tidings-list [data-tidings-row]').length} rows`);
    if (window.__frames.length < 60) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
await page.keyboard.press('ArrowDown');
await until(page, () => window.__frames.length >= 60);
const frames = await page.evaluate(() => window.__frames);
check('the next bundle comes in the place of Sent in one step', [...new Set(frames)].filter((f) => f !== 'Sent'), ['list: 4 rows']);
check('nothing else was on show on the way', await stages(page), ['native', 'list']);
const now = await panel(page);
check('the panel stays where it is, and keeps the keys', [now.list, now.focused, now.rows.find((r) => r.cur)?.key], [before, true, 'nolabel']);
check('our list is in sight', (await sight(page)).list > 0, true);
await goTo('sent');
await page.keyboard.press('g');
await press('i', 1500);
await stageIs(page, 'list');
check('g i: the whole inbox', await page.evaluate(() => [window.gmail.address, document.querySelectorAll('#tidings-list [data-tidings-row]').length, document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelector('h1').textContent]), ['inbox', 8, 'Inbox']);
await page.goBack();
await stageIs(page, 'native');
check("the browser's Back leads to Sent again", await address(), 'sent');
check('the row of the mail that was deleted is gone from our list', await page.evaluate((id) => !document.querySelector(`#tidings-list [data-tidings-row="${id}"]`), id(9)), true);
report(b.errs);
await b.ctx.close();
