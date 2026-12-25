// Labelling in the new structure (lib/app), in a real browser with the extension loaded and the tab switched to
// it: real keys at full speed on our own list and on an email, and Gmail's own label menu worked for them by the
// engine, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs). The picker's look is v2-picker.mjs's.
// In here Gmail's label menu is magenta and its notices are cyan, so that any painted frame says whether one of
// them is in it.
// - l, letters, Enter, Esc on the cursor's row, and e right behind: that very mail has its label and is
//   archived, and no other; z takes back the archive, z again the label;
// - the first label after a load, the first in an email just opened and in the next one, typed as a user types:
//   Gmail's Labels button is pressed once as the picker opens, to read the labels, and once for the label. (Closed
//   for the first time Gmail's menu comes back by itself, and that once cost a label two more presses and 1.8s.
//   How long each took from the Enter is printed.)
// - the same on ticked rows: one change for all of them, and what they had stays;
// - while the picker is open Gmail's notice for the change is not seen; the label is on our row meanwhile. (And
//   closed, the notice is seen: the frames can tell);
// - a label no mail of the inbox has, one Gmail's menu shows only when it is searched for, and a Korean one,
//   put together in the picker's box while Gmail's labels are being read;
// - on the email being read, alone and beside our list: Gmail does not hear the l, the email stays up, and e
//   behind it archives that email;
// - e right behind a label on the email being read: Gmail has both before it is sent on to the next one. Where it
//   is slow over the label the next email does not wait, and the e reaches it once that one is left. (How long each
//   took from the e is printed.)
// - the menu the user opens in Gmail's own toolbar is seen as ever, comes back once by itself as in plain Gmail, and is
//   closed by the user;
// - Gmail's menu Move to, opened with its key right behind a label: seen at once, with the focus in its box, and
//   one Escape closes that menu and nothing else. The label comes to Gmail all the same;
// - the browser's focus is where it was before the l, once the picker has closed and Gmail has its label;
// - with every habit Gmail's menu has (late, behind, back for a moment, left up): row after row, as fast as the
//   keys come.
// In all of it no frame shows the menu, nothing but the label asked for is pressed, no letter lands in Gmail's
// filter box, and no row is left ticked in Gmail's own list.
import { check, clock, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, listen, mail, report, sight, stageIs, switchTab, times, toInbox, told, until } from './lib/v2.mjs';
import { record } from './lib/frames.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const HAVE = { 8: ['Alpha'], 6: ['Beta'], 2: ['Alpha', 'Beta'], 1: ['Old/Drafts'] };
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false, labels: HAVE[n] ?? [] }));
const ALL = MAILS.map((m) => m.id);
const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));
const COLORS = `
div.J-M { background: rgb(255, 0, 255) !important; }
div.b8.bAp div.vh { background: rgb(0, 255, 255) !important; }
`;

/** Gmail's mailbox, newest first: each conversation by its number, with its labels; what is out of the inbox in brackets. `but`: those that are not as they were. */
const box = (changed = {}) => [8, 7, 6, 5, 4, 3, 2, 1].map((n) => changed[n] ?? [n, ...(HAVE[n] ? [HAVE[n].join('+')] : [])].join(' ')).join(', ');
/** (Run in the page.) */
const boxNow = () =>
  window.gmail.order
    .map((id) => window.gmail.box.get(id))
    .map((f) => {
      const says = [Number(f.id.slice(9)) - 1000, ...(f.labels.length ? [f.labels.join('+')] : [])].join(' ');
      return f.inbox ? says : `(${says})`;
    })
    .join(', ');
const LOG = `window.__log ??= { heard: [], filter: [], menus: 0, presses: 0 }`;

let film;
/** A tab on Gmail's page with these settings, switched to the new structure, our list up and the inbox read. */
async function open(setup) {
  await film?.stop();
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, COLORS));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await page.evaluate((log) => {
    new Function(log)();
    // The keys Gmail gets to hear, the user's keys that go to its filter box, the presses on its Labels button, and its label menus in sight at any frame.
    document.addEventListener('keydown', (e) => e.isTrusted && window.__log.heard.push(e.key));
    window.addEventListener('keydown', (e) => e.isTrusted && document.activeElement?.matches('input.bqf') && window.__log.filter.push(e.key), true);
    document.addEventListener('mousedown', (e) => e.target.closest?.('.mw') && window.__log.presses++, true);
    window.__menus = () => [...document.querySelectorAll('div.J-M:not(.aX2)')].filter((menu) => getComputedStyle(menu).display !== 'none' && getComputedStyle(menu).visibility !== 'hidden').length;
    const look = () => {
      if (window.__menus()) window.__log.menus++;
      requestAnimationFrame(look);
    };
    look();
  }, LOG);
  film = await record(page);
  await settled();
  await film.now();
  film.cut();
}
/** What has the browser's focus. */
const focused = () => page.evaluate(() => [document.activeElement?.localName, document.activeElement?.className, document.activeElement?.getAttribute('title')].join(' '));
const press = async (...keys) => {
  for (const k of keys) await page.keyboard.press(k);
};
/** The user picks a label, typed at the speed of somebody who types fast, and leaves the picker open. */
async function byHand(what, ...letters) {
  await listen(page);
  await page.evaluate(() => void (window.__log.presses = 0));
  for (const k of ['l', ...letters]) {
    await press(k);
    await page.waitForTimeout(100);
  }
  const at = await clock(page);
  await press('Enter');
  await until(page, () => window.__told.length > 0);
  times(`${what}, from the Enter`, at, await told(page));
  check(`${what}: Gmail's Labels button was pressed once to read the labels, and once for this one`, await page.evaluate(() => window.__log.presses), 2);
}
/** Everything asked of Gmail has been answered. */
const settled = () => page.waitForTimeout(2600);
const chips = (id) => page.evaluate((want) => [...(document.querySelector(`#tidings-list [data-tidings-row="${want}"]`)?.querySelectorAll('.ar .at, .at') ?? [])].map((el) => el.getAttribute('title')).filter((t, i, all) => t && all.indexOf(t) === i), id);
const isUp = () => page.evaluate(() => !!document.getElementById('tidings-picker'));
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);

/** How many of these frames have the colour in them: magenta (Gmail's menu), cyan (its notice), also under the picker's dim. */
const magenta = ([r, g, b]) => r - g > 110 && b - g > 110;
const cyan = ([r, g, b]) => g - r > 110 && b - r > 110;
const withColor = (frames, is) =>
  frames.filter((png) => {
    let n = 0;
    for (let i = 0; i < png.data.length && n < 200; i += 4 * png.channels) if (is(png.data.subarray(i, i + 3))) n++;
    return n >= 200;
  }).length;

/** Gmail's mailbox comes to be `want` (within `ms`), and stays so; and nothing of how it was done was seen (in `frames` either, those cut before) or is left. */
async function comesTo(what, want, { frames = [], ms = 20_000 } = {}) {
  await until(page, new Function('want', `return (${boxNow})() === want`), want, ms).catch(() => {});
  await settled();
  await film.now();
  const all = [...frames, ...film.cut()];
  check(`${what}: Gmail has it so`, await page.evaluate(boxNow), want);
  check(`${what}: frames were seen, none of them with Gmail's label menu`, [all.length > 3, withColor(all, magenta), await page.evaluate(() => window.__log.menus)], [true, 0, 0]);
  check(
    `${what}: nothing else was pressed, no key went to Gmail or its filter box, no tick is left, and no menu is in sight or open`,
    await page.evaluate(() => [window.gmail.outOfSight, window.__log.heard.splice(0), window.__log.filter, window.gmail.ticks(), window.__menus(), document.querySelectorAll('.mw[aria-expanded="true"]').length, document.documentElement.hasAttribute('data-tidings-menu')]),
    [[], [], [], [], 0, 0, false],
  );
}
const didSince = (n) => page.evaluate((from) => window.gmail.did.slice(from).map((d) => [d.op.type, ...(d.op.type === 'label' ? [d.op.label, d.op.on] : []), ...d.ids.map((id) => Number(id.slice(9)) - 1000)]), n);
const didNow = () => page.evaluate(() => window.gmail.did.length);

// ---- our list: the cursor's row ----
await open({ labels: ['Projects/Atlas', '한글'], tucked: ['Old/Drafts'] });
await press('j', 'l', 'b', 'e', 'Enter', 'Escape', 'e');
let s = await sight(page);
check('l, be, Enter, Esc, e: the row leaves our list at once, the cursor on the row below', [s.rows, s.cursor, await isUp()], [but(7), [idOf(6)], false]);
await comesTo('l, be, Enter, Esc, e', box({ 7: '(7 Beta)' }));
check('l, be, Enter, Esc, e: Gmail put the label on, then archived, once each', await didSince(0), [['label', 'Beta', true, 7], ['archive', 7]]);
await press('z');
s = await sight(page);
check('z after it: the row is back at once with its label, the cursor on it', [s.rows, s.cursor, await chips(idOf(7))], [ALL, [idOf(7)], ['Beta']]);
await press('z');
await comesTo('z z', box());
check('z z: the label is off our row', await chips(idOf(7)), []);

// The same again with the z's right behind the e.
await press('l', 'b', 'e', 'Enter', 'Escape', 'e', 'z', 'z');
s = await sight(page);
check('l, be, Enter, Esc, e, z, z in one go: our list has its rows as they were', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await comesTo('l, be, Enter, Esc, e, z, z in one go', box());
check('l, be, Enter, Esc, e, z, z in one go: and no label is on our row', await chips(idOf(7)), []);

// ---- ticked rows ----
let from = await didNow();
await press('x', 'j', 'x', 'j', 'l', 'a', 'l', 'p', 'Enter', 'Escape');
check('two ticked rows: they are ticked no more, and the cursor is where it was', [await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-row].x7').length), (await sight(page)).cursor], [0, [idOf(5)]]);
await comesTo('two ticked rows', box({ 7: '7 Alpha', 6: '6 Beta+Alpha' }));
check('two ticked rows: both have the label in our list', [await chips(idOf(7)), (await chips(idOf(6))).sort()], [['Alpha'], ['Alpha', 'Beta']]);
check('two ticked rows: Gmail made one change of it', await didSince(from), [['label', 'Alpha', true, 7, 6]]);
await press('z');
await comesTo('two ticked rows, z: off both, and what the one had stays', box());
check('two ticked rows, z: the cursor is on the first of them', (await sight(page)).cursor, [idOf(7)]);

// ---- the picker stays open: Gmail's notice is not seen beside it ----
await press('l', 'a', 't', 'l', 'Enter');
await until(page, () => document.querySelector('.b8.UC.bAp .bAq')?.textContent.includes('Atlas'));
await page.waitForTimeout(700);
await film.now();
const up = film.cut();
check('while the picker is open: the label is on our row, and no frame shows a notice of Gmail\'s', [await isUp(), await chips(idOf(7)), up.length > 3, withColor(up, cyan)], [true, ['Projects/Atlas'], true, 0]);
await press('Escape');
await film.now();
const shut = film.cut();
check('closed: the notice is seen, so the frames can tell', withColor(shut.slice(-1), cyan), 1);
await comesTo('a label no mail of the inbox has', box({ 7: '7 Projects/Atlas' }), { frames: [...up, ...shut] });

// Gmail's menu has this one only when it is searched for.
await press('j', 'j', 'j', 'j', 'j', 'j', 'l', 'o', 'l', 'd', 'Enter', 'Escape');
check('it is taken off the row that has it, the last one', (await sight(page)).cursor, [idOf(1)]);
await comesTo("a label Gmail's menu does not have on show", box({ 7: '7 Projects/Atlas', 1: '1' }));

// A Korean name, put together while Gmail's labels are being read: the reading opens and closes Gmail's menu meanwhile.
await press('k', 'k', 'k', 'l');
await page.evaluate(() => {
  window.__ends = 0;
  document.getElementById('tidings-picker').shadowRoot.querySelector('input').addEventListener('compositionend', () => window.__ends++);
});
const typed = () => page.evaluate(() => [document.getElementById('tidings-picker')?.shadowRoot.querySelector('input').value, window.__ends]);
const ime = await b.ctx.newCDPSession(page);
for (const text of ['ㅎ', '하', '한', '한ㄱ', '한그', '한글']) {
  await ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await page.waitForTimeout(90);
}
check('a syllable put together while the labels are read is not broken off', await typed(), ['한글', 0]);
await ime.send('Input.insertText', { text: '한글' });
check('and ends once', await typed(), ['한글', 1]);
await press('Enter', 'Escape');
await comesTo('a Korean label', box({ 7: '7 Projects/Atlas', 4: '4 한글', 1: '1' }));

// ---- on the email being read ----
for (const split of [false, true]) {
  const how = split ? 'an email beside our list' : 'an email up alone';
  await open({ split });
  await byHand(`${how}: the first label after a load, in our list before that`, 'b', 'e');
  await press('Escape');
  const box8 = (changed) => box({ 8: '8 Alpha+Beta', ...changed });
  await press('j', 'Enter');
  await emailIs(idOf(7));
  await stageIs(page, split ? 'read-split' : 'read');
  const had = await focused();
  if (split) await byHand(`${how}: the first label in it`, 'b', 'e');
  else await press('l', 'b', 'e', 'Enter');
  const [open1, stage1] = [await isUp(), (await sight(page)).stage];
  await press('Escape');
  check(`${how}: l opens the picker over it, and it stays up`, [open1, stage1, (await sight(page)).stage, await isUp()], [true, split ? 'read-split' : 'read', split ? 'read-split' : 'read', false]);
  const has = await focused();
  await comesTo(`${how}: l, be, Enter, Esc`, box8({ 7: '7 Beta' }));
  check(`${how}: the focus is where it was before the l, and stays there`, [has, await focused()], [had, had]);
  check(`${how}: it is up still, and says so in its head`, [await page.evaluate(() => window.gmail.opened), await page.evaluate(() => document.querySelector('div[role="main"] h2.hP + div')?.textContent.includes('Beta'))], [idOf(7), true]);

  // Off it again and another one on, with e right behind.
  from = await didNow();
  await press('l', 'b', 'e', 'Enter', 'a', 'l', 'Enter', 'Escape', 'e');
  s = await sight(page);
  check(`${how}: be off, al on, Esc, e: our list no longer has it, the cursor on the row below`, [s.rows, s.cursor, split || s.stage], [but(7), [idOf(6)], split || 'list']);
  if (split) {
    // The next email comes up beside our list. (The notices here are late ones: what Gmail has not been told of the one before by then waits until this one is left.)
    await emailIs(idOf(6));
    await page.waitForTimeout(500);
    await byHand(`${how}: the first label in the next one`, 'a', 'l');
    await press('Escape', 'Escape');
  }
  await comesTo(`${how}: be off, al on, Esc, e`, box8({ 7: '(7 Alpha)', ...(split && { 6: '6 Beta+Alpha' }) }));
  const did = await didSince(from);
  check(`${how}: that and nothing else`, [did.filter((d) => d.at(-1) === 7), did.filter((d) => d.at(-1) !== 7)], [[['label', 'Beta', false, 7], ['label', 'Alpha', true, 7], ['archive', 7]], split ? [['label', 'Alpha', true, 6]] : []]);
}

// ---- e right behind a label on the email being read, the next one coming up ----
for (const [how, noticeMs] of [
  ['l, al, Enter, Esc, e on an email, Gmail as quick as it is', [60, 120]],
  ['l, al, Enter, Esc, e on an email, a slow Gmail', [1500, 1600]],
]) {
  const slow = noticeMs[0] > 400;
  await open({ split: true });
  await page.evaluate((ms) => void (window.gmail.noticeMs = ms), noticeMs);
  await press('j', 'Enter');
  await emailIs(idOf(7));
  await stageIs(page, 'read-split');
  await listen(page);
  await press('l', 'a', 'l', 'Enter', 'Escape');
  const at = await clock(page);
  await press('e');
  await emailIs(idOf(6));
  const up = await clock(page);
  const soon = await told(page);
  check(`${how}: ${slow ? 'the next email does not wait for it' : 'Gmail had both while that email was still up, before the next one'}`, soon.map(([kind, , was]) => [kind, was]), slow ? [['label', idOf(7)]] : [['label', idOf(7)], ['archive', idOf(7)]]);
  times(`${how}, from the e`, at, [...soon, ['the next email', up]]);
  await page.waitForTimeout(2500);
  check(`${how}: nothing more is told while that one is read`, (await told(page)).length, soon.length);
  const left = await clock(page);
  await press('Escape');
  await comesTo(how, box({ 7: '(7 Alpha)' }));
  const late = (await told(page)).slice(soon.length);
  if (late.length) times(`${how}, from the Esc after it`, left, late);
}

// ---- the menu the user opens in Gmail's own toolbar ----
await open({ split: true });
await press('j', 'j');
await press('Enter');
await emailIs(idOf(6));
await stageIs(page, 'read-split');
await film.now();
film.cut();
await page.evaluate(() => void (window.__log.menus = 0));
const own = await page.evaluate(() => {
  const r = [...document.querySelectorAll('div.asb')].map((el) => el.closest('.T-I').getBoundingClientRect()).find((r) => r.width);
  return [r.left + r.width / 2, r.top + r.height / 2];
});
await page.mouse.click(...own);
await page.waitForTimeout(1500);
await film.now();
const theirs = film.cut();
check("Gmail's own Labels button: its menu is seen, and stays, with the focus in its filter box", [withColor(theirs.slice(-1), magenta), await page.evaluate(() => [window.__log.menus > 10, document.activeElement?.matches('input.bqf')])], [1, [true, true]]);
// Closed for the first time it comes back by itself, as it does without us. It is theirs, and is left alone: their
// next click opens it like any other, and closed after that it is gone.
await press('Escape');
await page.waitForTimeout(300);
await film.now();
check('closed by the user for the first time, it comes back as in plain Gmail', withColor(film.cut().slice(-1), magenta), 1);
await page.mouse.click(...own);
await page.waitForTimeout(300);
await press('Escape');
await page.waitForTimeout(300);
await page.evaluate(() => (window.__log.heard.splice(0), window.__log.filter.splice(0), (window.__log.menus = 0)));
await film.now();
check('opened and closed once more, it is gone', withColor(film.cut().slice(-1), magenta), 0);
await press('l', 'a', 'l', 'Enter', 'Escape');
await comesTo('and l works as before', box({ 6: '6 Beta+Alpha' }));

// ---- Gmail's own menu Move to, right behind a label ----
await page.evaluate(() => void (window.gmail.keys = true));
/** It is seen, and has the focus in its box. */
const moving = () =>
  page.evaluate(() => {
    const menu = document.querySelector('div.J-M.aX2');
    return [!!menu && menu.style.display !== 'none' && getComputedStyle(menu).visibility === 'visible', !!menu && document.activeElement === menu.querySelector('input.bqf')];
  });
for (const [when, ms, want] of [['in the same moment', 0, '6 Alpha'], ['a moment later', 400, '6 Alpha+Beta']]) {
  await press('l', 'b', 'e', 'Enter', 'Escape');
  await page.waitForTimeout(ms);
  await press('v');
  await until(page, () => document.activeElement?.closest('div.J-M.aX2')).catch(() => {});
  const first = await moving();
  await page.waitForTimeout(700);
  check(`v behind a label, ${when}: Gmail's menu Move to is seen with the focus in its box, and stays`, [first, await moving()], [[true, true], [true, true]]);
  await press('Escape');
  check(`v behind a label, ${when}: one Escape closes it, and the email stays up`, [(await moving())[0], await page.evaluate(() => window.gmail.opened)], [false, idOf(6)]);
  // (The frames say nothing here: that menu is of the colour of the other one.)
  await until(page, new Function('want', `return (${boxNow})() === want`), box({ 6: want })).catch(() => {});
  await settled();
  check(`v behind a label, ${when}: the label has come to Gmail, and nothing else was pressed`, await page.evaluate((now) => [new Function(`return (${now})()`)(), window.gmail.outOfSight, window.gmail.ticks()], String(boxNow)), [box({ 6: want }), [], []]);
}

// ---- a Gmail with every habit its menu has ----
await open({ quirks: { bySelf: 0, lateMenu: 0.3, oldMenu: 0.5, menuBack: 0.5, stuckMenu: 0.5, losesTicks: 0.5 }, seed: 7 });
for (let i = 0; i < 4; i++) await press('l', 'a', 'l', 'Enter', 'b', 'e', 'Enter', 'Escape', 'j');
await comesTo('row after row, with every habit', box({ 8: '8 Beta', 7: '7 Alpha+Beta', 6: '6 Alpha', 5: '5 Alpha+Beta' }), { ms: 60_000 });
// Of these three the middle one has it already: nothing is asked for that one.
from = await didNow();
await press('x', 'k', 'x', 'k', 'x', 'l', 'b', 'e', 'Enter', 'Escape', 'e');
await comesTo('three ticked rows, a label and e behind it, with every habit', box({ 8: '8 Beta', 7: '7 Alpha+Beta', 6: '(6 Alpha+Beta)', 5: '5 Alpha+Beta', 4: '4 Beta' }), { ms: 40_000 });
check('three ticked rows: the label went on the two that did not have it, in one go, and e was for the row under the cursor', await didSince(from), [['label', 'Beta', true, 6, 4], ['archive', 6]]);

await film.stop();
report(b.errs);
await b.close();
