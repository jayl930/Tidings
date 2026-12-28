// The other half of e2e/v2-label.mjs: labelling the email being read, in the new structure (lib/app), in a real browser
// by real keys at full speed, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs, e2e/lib/labeling.mjs).
// - An email alone and beside our list: Gmail does not hear the l, the email stays up, and e behind it archives that
//   email;
// - e right behind a label on the email being read: Gmail has both before it is sent on to the next one. Where it
//   is slow over the label the next email does not wait, and the e reaches it a moment after, in a quiet moment while
//   that one is read. (How long each took from the e is printed.)
// - the first label after a load, the first in an email just opened and in the next one, typed as a user types:
//   Gmail's Labels button is pressed once as the picker opens, to read the labels, and once for the label. (Closed
//   for the first time Gmail's menu comes back by itself, and that once cost a label two more presses and 1.8s.
//   How long each took from the Enter is printed.)
// - z 169ms after the Enter: the label is gone from beside the subject in every frame from then on, though Gmail draws
//   it there once more for 28ms (lib/engine/headLabels.ts);
// - the menu the user opens in Gmail's own toolbar is seen as ever, comes back once by itself as in plain Gmail, and is
//   closed by the user;
// - Gmail's menu Move to, opened with its key right behind a label: seen at once, with the focus in its box, and
//   one Escape closes that menu and nothing else. The label comes to Gmail all the same;
// - the browser's focus is where it was before the l, once the picker has closed and Gmail has its label.
// In all of it no frame shows the menu we work, nothing but the label asked for is pressed, no letter lands in Gmail's
// filter box, and no row is left ticked in Gmail's own list.
import { b, box, boxNow, but, byHand, comesTo, didNow, didSince, emailIs, film, focused, isUp, magenta, open, page, press, settled, withColor } from './lib/labeling.mjs';
import { check, clock, forget, idOf, listen, report, sight, stageIs, stages, times, told, until } from './lib/v2.mjs';

let s;
let from;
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
  await forget(page);
  await until(page, (n) => window.__told.length >= n, 2, 8_000).catch(() => {});
  await page.waitForTimeout(2500);
  const all = await told(page);
  check(`${how}: ${slow ? 'the e is told while that one is read' : 'nothing more is told while that one is read'}, and that one stays up`, [all.map(([kind]) => kind), await stages(page)], [['label', 'archive'], ['read-split']]);
  await emailIs(idOf(6));
  if (all.length > soon.length) times(`${how}, from the e as well`, at, all.slice(soon.length));
  await press('Escape');
  await comesTo(how, box({ 7: '(7 Alpha)' }));
  check(`${how}: and nothing more after that`, (await told(page)).length, 2);
}

// ---- a label, and z right behind it: what is seen of it beside the subject ----
await open({ split: true });
await press('j', 'Enter');
await emailIs(idOf(7));
await stageIs(page, 'read-split');
await page.waitForTimeout(1500);
await page.evaluate(() => Object.assign(window.gmail, { noticeMs: [36, 60], chipMs: [24, 44], labelEcho: 260 }));
await press('l', 'a', 'l');
await page.evaluate(() => {
  const log = (window.__heads = { seen: [], gmails: [] });
  const look = () => {
    const chip = document.querySelector('div[role="main"] h2.hP + div .hN[data-name="Alpha"]');
    log.seen.push(!!chip?.getClientRects().length);
    log.gmails.push(!!chip);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
await press('Enter');
await page.waitForTimeout(169);
await press('Escape', 'z');
await page.waitForTimeout(1200);
const heads = await page.evaluate(() => window.__heads);
/** How often it was there and then not. */
const goes = (is) => is.filter((on, i) => on && is[i + 1] === false).length;
check('a label and z 169ms later: it is seen once and then no more, though Gmail has it there twice', [goes(heads.seen), goes(heads.gmails), heads.seen.at(-1)], [1, 2, false]);
await comesTo('a label and z 169ms later', box({}));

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
// Closed by them it stays closed, also the first time: over an email Gmail has it come back then now and then
// (live round 14; not in round 24). Their next click opens it like any other.
await press('Escape');
await page.waitForTimeout(300);
await film.now();
check('closed by the user for the first time, it stays closed', withColor(film.cut().slice(-1), magenta), 0);
await page.mouse.click(...own);
await page.waitForTimeout(300);
await film.now();
check('and their next click opens it', withColor(film.cut().slice(-1), magenta), 1);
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
  // (Gmail takes this menu away 18ms after the key, seen live.)
  await page.waitForTimeout(80);
  check(`v behind a label, ${when}: one Escape closes it, and the email stays up`, [(await moving())[0], await page.evaluate(() => window.gmail.opened)], [false, idOf(6)]);
  // (The frames say nothing here: that menu is of the colour of the other one.)
  await until(page, new Function('want', `return (${boxNow})() === want`), box({ 6: want })).catch(() => {});
  await settled();
  check(`v behind a label, ${when}: the label has come to Gmail, and nothing else was pressed`, await page.evaluate((now) => [new Function(`return (${now})()`)(), window.gmail.outOfSight, window.gmail.ticks()], String(boxNow)), [box({ 6: want }), [], []]);
}

await film.stop();
report(b.errs);
await b.close();
