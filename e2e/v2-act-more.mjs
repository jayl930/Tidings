// The other half of e2e/v2-act.mjs: changing mail (lib/app), in a real browser, by real keys and
// the mouse, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs, e2e/lib/acting.mjs). Delete, stars, and
// the buttons of the row under the mouse:
// - d and # delete what e would archive, in our list, with an email up alone and with one beside our list, never
//   reach Gmail, and z brings the mail back. The motion is that of an archive: the same rows, the same steps at the
//   same times, every row between its places in every painted frame, and the same picture at the end;
// - s puts a star on and takes it off, shown on our row at once, and so does a click on the star; where Gmail has
//   several kinds of star it comes off by Gmail's own key, which the engine presses in the tab;
// - s on the email being read, and j right behind it: Gmail has the star before the next email comes up, whether or
//   not its own keys are on, and the inbox is not read for it (how long it took from the s is printed);
// - what is picked in Gmail's own menu under More is what z is for, also once Gmail's Undo is gone: a star comes off,
//   and of important, which only that Undo takes back, it is said that it stays. No older mail comes back for it;
// - picked over an open email it is for that email, also where the Snooze menu of another row was left alone before;
// - the row under the mouse shows its buttons, also the one that comes up under it: a second click in the same place
//   archives the next conversation. None of them, nor the star, opens an email. Snooze is among them, as in Gmail.
import { ALL, archivedAre, b, but, calm, emailIs, heard, noEmail, open, page, press, says, ticks } from './lib/acting.mjs';
import { filmed } from './lib/failing.mjs';
import { record } from './lib/frames.mjs';
import { begun, check, clock, idOf, listen, report, sight, stageIs, times, told, until } from './lib/v2.mjs';

// ---- d and #: delete ----
/** The conversations in Gmail's Trash, and what its notice says. */
const trash = () => page.evaluate(() => [[...window.gmail.box.values()].filter((f) => f.trash).map((f) => f.id).sort(), document.querySelector('.b8.UC.bAp .bAq')?.textContent ?? null]);
await open({});
await begun(page);
await press('j');
await press('d');
let s = await sight(page);
check('d: the row leaves our list at once, the cursor on the row below', [s.rows, s.cursor], [but(7), [idOf(6)]]);
await says('Conversation moved to Trash.');
check('d: Gmail has it in its Trash, and never heard the key', [await trash(), await heard()], [[[idOf(7)], 'Conversation moved to Trash.'], []]);
await press('z');
s = await sight(page);
check('d, z: the row is back where it was, the cursor on it', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await says('Action undone.');
await calm();
check("d, z: it was Gmail's own Undo", [await trash(), (await sight(page)).rows], [[[], 'Action undone.'], ALL]);
await press('x');
await press('j');
await press('x');
await press('Shift+Digit3');
s = await sight(page);
check('# on two ticked rows: both leave our list at once', [s.rows, s.cursor], [but(7, 6), [idOf(5)]]);
await says('2 conversations moved to Trash.');
check('# on two ticked rows: Gmail deleted both in one go, and never heard the key', [await trash(), await heard()], [[[idOf(6), idOf(7)], '2 conversations moved to Trash.'], []]);
await press('z');
await says('Action undone.');
await calm();
check("#, z: both are back, ticked as before the key, and no row is left ticked in Gmail's own", [(await sight(page)).rows, await ticks()], [ALL, [[idOf(7), idOf(6)], []]]);
await press('k');

for (const key of ['d', 'Shift+Digit3']) {
  await press('Enter');
  await emailIs(idOf(7));
  await stageIs(page, 'read');
  await press(key);
  s = await sight(page);
  check(`email up alone, ${key}: our list is back at once, the cursor on the row below`, [s.stage, s.rows, s.cursor], ['list', but(7), [idOf(6)]]);
  await noEmail();
  await says('Conversation moved to Trash.');
  check(`email up alone, ${key}: the email is in Gmail's Trash, and Gmail never heard the key`, [(await trash())[0], await heard()], [[idOf(7)], []]);
  await press('z');
  await says('Action undone.');
}
await open({ split: true });
await begun(page);
await press('Enter');
await emailIs(idOf(8));
await stageIs(page, 'read-split');
await press('d');
s = await sight(page);
check('split, d: the row leaves at once, and the next email is the one being read', [s.rows, s.cursor], [but(8), [idOf(7)]]);
await emailIs(idOf(7));
await stageIs(page, 'read-split');
await calm();
check('split, d: Gmail never heard the key', [await heard(), (await trash())[0]], [[], [idOf(8)]]);

// The motion of a delete, held against that of an archive. Each row carries a patch in a colour of its own, so that a
// painted frame tells which row shows where (as in e2e/v2-motion.mjs, where the motion itself is looked at closely).
const tint = (n) => [n * 25, 255 - n * 25, 200];
const PATCHES = 'div.b8 { opacity: 0 !important; }' + ALL.map((id, i) => `[data-tidings-row="${id}"] td.yX::after { content: ""; position: absolute; left: 110px; top: 4px; width: 20px; height: 10px; background: rgb(${tint(8 - i)}); }`).join('');
/** Where each row shows in a frame: the top of its patch, px down the page. */
function tops(png, x) {
  const k = png.width / 1280;
  const out = {};
  for (let y = 0; y < png.height; y++) {
    const i = (y * png.width + Math.round(x * k)) * png.channels;
    const n = png.data[i] / 25;
    if (png.data[i + 2] === 200 && Number.isInteger(n) && n > 0 && png.data[i] + png.data[i + 1] === 255) out[n] ??= y / k;
  }
  return out;
}
/** What moves on our list right now: each row by its number, which way, from where to where, when and how. */
const motion = () =>
  page.evaluate(() =>
    document
      .getElementById('tidings-list')
      .getAnimations({ subtree: true })
      .map((a) => {
        const t = a.effect.getTiming();
        const steps = a.effect.getKeyframes().map(({ transform, translate, opacity, offset, easing }) => ({ transform, translate, opacity, offset, easing }));
        return JSON.stringify([a.effect.target.textContent.match(/Subject \d+/)?.[0], steps, t.delay, t.duration, t.easing, t.fill]);
      })
      .sort(),
  );
/** The row of conversation 6 leaves, by a key or a button of it: how it moves, and every frame that was painted. */
async function leaving(how) {
  await open({}, PATCHES + BUTTONS);
  await begun(page);
  for (let i = 0; i < 2; i++) await press('j');
  await page.waitForTimeout(300);
  const x = await page.evaluate(() => document.querySelector('#tidings-list td.yX').getBoundingClientRect().left + 120);
  const rec = await record(page);
  await rec.now();
  const before = tops(rec.cut().at(-1), x);
  await how();
  const moves = await motion();
  await page.waitForTimeout(700);
  await rec.now();
  const painted = rec.cut();
  await rec.stop();
  const frames = painted.map((png) => tops(png, x));
  const after = frames.at(-1);
  // Every other row is at its old place, at its new one, or between them, in every frame.
  const astray = frames.flatMap((f, i) => Object.keys(after).filter((n) => !(f[n] <= Math.max(before[n], after[n]) + 1.1 && f[n] >= Math.min(before[n], after[n]) - 1.1)).map((n) => `frame ${i}: row ${n} at ${f[n]}`));
  const between = frames.filter((f) => Object.keys(after).some((n) => f[n] > Math.min(before[n], after[n]) + 1.1 && f[n] < Math.max(before[n], after[n]) - 1.1)).length;
  filmed(astray, [...new Set(astray.map((s) => Number(s.match(/\d+/)[0])))].slice(0, 3).map((i) => [`frame ${i}`, painted[i].file]));
  return { moves, before, after, astray, between: between > 0 };
}
// (The stand-in's buttons and stars take no room on the page. Here they have a place, as Gmail gives them one: the
// buttons stand where the date is, on the row that has Gmail's class for the mouse being on it.)
const BUTTONS = `
tr.zA td.apU { flex-basis: 28px; } td.apU span { display: inline-block; width: 20px; height: 20px; }
tr.zA td.xW { flex-basis: 120px; text-align: right; } tr.zA.aqw td.xW { display: none; }
tr.zA.aqw ul.bqY { display: flex; justify-content: flex-end; width: 120px; margin: 0; padding: 0; list-style: none; }
li.bqX { width: 20px; height: 20px; margin-left: 10px; background: #bbb; }`;
const button = (n, cls) => page.locator(`#tidings-list [data-tidings-row="${idOf(n)}"] li.${cls}`);
/** The mouse goes over the date of a row, where its buttons then stand, and onto one of them. */
async function hover(n, cls) {
  await page.hover(`#tidings-list [data-tidings-row="${idOf(n)}"] td.a4W`);
  await button(n, cls).hover();
}
const archived6 = await leaving(() => press('e'));
check('an archive moves: rows are on their way in painted frames, and none is astray in any', [archived6.moves.length > 4, archived6.between, archived6.astray], [true, true, []]);
for (const [what, how] of [['d', () => press('d')], ['#', () => press('Shift+Digit3')]]) {
  const deleted6 = await leaving(how);
  check(`${what} moves as e does: the same rows, the same steps, at the same times`, deleted6.moves, archived6.moves);
  check(`${what}: every painted frame has each row between its places, some have them on their way, and it all ends as after e`, [deleted6.astray, deleted6.between, deleted6.before, deleted6.after], [[], true, archived6.before, archived6.after]);
}

// ---- s: stars ----
/** The star of a row of ours, and what Gmail's mailbox has. */
const star = (n) => page.evaluate((id) => [document.querySelector(`#tidings-list [data-tidings-row="${id}"] .T-KT`).className, window.gmail.box.get(id).starred], idOf(n));
const starred = (n, on) => until(page, ([id, want]) => window.gmail.box.get(id).starred === want, [idOf(n), on]);
const [YELLOW, NONE] = ['T-KT T-KT-Jp', 'aXw T-KT'];
await open({}, BUTTONS);
await begun(page);
// (Gmail's own keys turned off, up to the last star: one comes off by a click then.)
await page.evaluate(() => void (window.gmail.keys = false));
await press('j');
await press('s');
check('s: the row shows its star at once', (await star(7))[0], YELLOW);
await starred(7, true);
await calm();
check('s: Gmail has it, gave no notice, and never heard the key', [await star(7), (await trash())[1], await heard()], [[YELLOW, true], null, []]);
await press('z');
check('s, z: the star is off at once', (await star(7))[0], NONE);
await starred(7, false);
await calm();
await page.locator(`#tidings-list [data-tidings-row="${idOf(4)}"] .T-KT`).click();
s = await sight(page);
check('a click on the star of a row: it is on at once, no email opens, and the cursor stays', [(await star(4))[0], s.stage, s.cursor], [YELLOW, 'list', [idOf(7)]]);
await starred(4, true);
await calm();
check('a click on the star of a row: Gmail has it, and no email is up', [await star(4), await page.evaluate(() => window.gmail.opened)], [[YELLOW, true], null]);
// Several kinds of star, and Gmail's own keys turned on.
await page.evaluate(() => {
  window.gmail.keys = true;
  window.gmail.kinds = 3;
});
// (Its last press was more than 2s ago by then: one key is enough.)
await page.waitForTimeout(2_200);
await page.locator(`#tidings-list [data-tidings-row="${idOf(4)}"] .T-KT`).click();
check('a star that is to come off is off at once', (await star(4))[0], NONE);
await starred(4, false);
await calm();
check("it came off by Gmail's own key, which the engine pressed once: all of a key and nothing else, and no row is left ticked", [await star(4), await heard(), await ticks()], [[NONE, false], ['s'], [[], []]]);

// On the email being read, and on to the next one at once.
for (const keys of [true, false]) {
  const how = `s, j on an email beside our list, Gmail's own keys ${keys ? 'on' : 'off'}`;
  await open({ split: true }, BUTTONS);
  await begun(page);
  await page.evaluate((on) => void (window.gmail.keys = on), keys);
  await press('Enter');
  await emailIs(idOf(8));
  await stageIs(page, 'read-split');
  await listen(page);
  const reads = await page.evaluate(() => window.gmail.presses);
  const at = await clock(page);
  await press('s');
  await press('j');
  check(`${how}: the row shows its star at once, and the cursor is on the next`, [(await star(8))[0], (await sight(page)).cursor], [YELLOW, [idOf(7)]]);
  await emailIs(idOf(7));
  const up = await clock(page);
  const soon = await told(page);
  check(`${how}: Gmail had the star while that email was still up, before the next one`, soon.map(([kind, , was]) => [kind, was]), [['star', idOf(8)]]);
  times(`${how}, from the s`, at, [...soon, ['the next email', up]]);
  await calm();
  check(`${how}: it stays so, the inbox was not read for it, and Gmail heard no s but the engine's`, [await star(8), await page.evaluate(() => window.gmail.presses), await heard()], [[YELLOW, true], reads, ['s']]);
  check(`${how}: the next email stays up`, [(await sight(page)).stage, await page.evaluate(() => window.gmail.opened)], ['read-split', idOf(7)]);
}

// ---- the buttons of the row under the mouse ----
/** The rows of ours that show their buttons, and those that show their date. */
const showing = () =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
    const seen = (sel) => rows.filter((r) => r.querySelector(sel).getBoundingClientRect().width > 0).map((r) => r.getAttribute('data-tidings-row'));
    return { buttons: seen('li.brq'), dates: seen('td.xW'), snooze: seen('li.brv') };
  });
const change = async (what) => {
  const n = await page.evaluate(() => window.gmail.did.length);
  await what();
  return n;
};
const made = (n) => page.evaluate((from) => window.gmail.did.slice(from).map((d) => `${d.op.type}${'on' in d.op ? (d.op.on ? ' on' : ' off') : ''} ${d.ids.map((id) => Number(id.slice(9)) - 1000).join(' ')}`), n);
await open({}, BUTTONS);
await begun(page);
await hover(5, 'brq');
let seen = await showing();
check('the row under the mouse shows its buttons in the place of its date, no other does, and Snooze is among them', [seen.buttons, seen.dates, seen.snooze], [[idOf(5)], but(5), [idOf(5)]]);
// The same spot of the window, clicked twice with the mouse at rest: the next row stands there by then.
const at = await button(5, 'brq').boundingBox();
let from = await change(async () => {
  await page.mouse.down();
  await page.mouse.up();
});
s = await sight(page);
check('its Archive: that row leaves at once, the cursor stays where it was, no email opens', [s.rows, s.cursor, s.stage], [but(5), [idOf(8)], 'list']);
await page.waitForTimeout(400);
check('the row that came up under the mouse shows its buttons, though the mouse did not move', [(await showing()).buttons, await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [at.x + 10, at.y + 10])], [[idOf(4)], 'bqX brq']);
await page.mouse.down();
await page.mouse.up();
s = await sight(page);
check('a second click in the same place archives that one', [s.rows, s.cursor, s.stage], [but(5, 4), [idOf(8)], 'list']);
await archivedAre(4, 5);
await calm();
check('both by a change of its own, and no email came up', [await made(from), await page.evaluate(() => window.gmail.opened)], [['archive 5', 'archive 4'], null]);
await page.dispatchEvent(`#tidings-list [data-tidings-row="${idOf(6)}"] .oZ-jc`, 'click');
from = await change(async () => {
  await hover(3, 'bru');
  await button(3, 'bru').click();
});
s = await sight(page);
check('its Delete: that row alone leaves, and a ticked row keeps its tick', [s.rows, (await ticks())[0]], [but(5, 4, 3), [idOf(6)]]);
await says('Conversation moved to Trash.');
await press('z');
await says('Action undone.');
check('its Delete, z: it is back from Trash', [await made(from), (await sight(page)).rows, (await ticks())[0]], [['trash 3', 'inbox 3'], but(5, 4), [idOf(6)]]);
// Mail 2 is unread.
from = await change(async () => {
  await hover(2, 'brr');
  await button(2, 'brr').click();
});
check('its Mark as read: the row shows as read at once, and has the other button by then', [(await sight(page)).unread.includes(idOf(2)), await button(2, 'SHFPQe').getAttribute('data-tooltip'), await button(2, 'brr').count()], [false, 'Mark as unread', 0]);
await until(page, (id) => !window.gmail.box.get(id).unread, idOf(2));
await calm();
await button(2, 'SHFPQe').click();
check('its Mark as unread: the row shows as unread at once, and its buttons are still there under the mouse', [(await sight(page)).unread.includes(idOf(2)), (await showing()).buttons], [true, [idOf(2)]]);
await until(page, (id) => window.gmail.box.get(id).unread, idOf(2));
await calm();
check('both were made in Gmail, no email came up, and no key was heard', [await made(from), await page.evaluate(() => window.gmail.opened), await heard()], [['read on 2', 'read off 2'], null, []]);
await page.mouse.move(2, 2);
await page.waitForTimeout(100);
check('with the mouse off the list no row shows its buttons', (await showing()).buttons, []);

// ---- Gmail's own menu under More, for the row that is ticked, with an archive before it ----
/** Each time as somebody comes back to it: Gmail's notice has gone. */
const later = () => until(page, () => !document.querySelector('.b8.UC.bAp'));
const bothOf = () => page.evaluate(() => document.querySelector('[data-tidings-notice]')?.textContent ?? '');
for (const [words, notice, is, stays] of [
  ['Mark as important', 'Conversation marked as important.', 'important', true],
  ['Add star', 'Conversation starred.', 'starred', false],
]) {
  await open({});
  await begun(page);
  await press('e');
  await says('Conversation archived.');
  await press('x');
  await press('.');
  const entry = page.locator('body > .fake-more .J-N', { hasText: new RegExp(`^${words}$`) });
  await entry.waitFor({ state: 'visible' });
  await entry.click();
  await says(notice);
  await later();
  const has = () => page.evaluate(([id, is]) => !!window.gmail.box.get(id)[is], [idOf(7), is]);
  check(`${words}: Gmail did it`, await has(), true);
  await press('z');
  if (stays) await until(page, () => document.querySelector('[data-tidings-notice]')?.textContent.includes("Couldn't undo."));
  else await until(page, (id) => !window.gmail.box.get(id).starred, idOf(7));
  await calm();
  check(`${words}, and z once Gmail's Undo is gone: ${stays ? 'it stays, and that is said' : 'it is taken back'}; the older archive stays`, [await has(), (await bothOf()).includes("Couldn't undo."), (await sight(page)).rows], [stays, stays, but(8)]);
  await press('z');
  await archivedAre();
  check(`${words}, z z: the second is for the archive before it`, (await sight(page)).rows, ALL);
}

// ---- The same menu over an email beside our list, after the Snooze of a row in a list of Gmail's own was opened and left alone ----
await open({ split: true });
await begun(page);
await press('s');
await starred(8, true);
await press('e');
await archivedAre(8);
await later();
await page.locator('div.aeN a[href$="#starred"]').click();
await stageIs(page, 'native');
const snooze = page.locator(`[role="main"] tr.zA:has([data-thread-id="#${idOf(8)}"]) li.brv`);
await snooze.waitFor({ state: 'attached' });
await snooze.dispatchEvent('click');
const tomorrow = page.locator('body > .brx .J-N', { hasText: 'Tomorrow' });
await tomorrow.waitFor({ state: 'visible' });
await press('Escape');
await tomorrow.waitFor({ state: 'hidden' });
await page.locator('div.aeN a[href$="#inbox"]').click();
await stageIs(page, 'list');
await page.locator(`#tidings-list [data-tidings-row="${idOf(7)}"] td.a4W`).click();
await emailIs(idOf(7));
await stageIs(page, 'read-split');
await calm();
/** This entry of the menu over the email. */
const overEmail = async (words) => {
  await page.locator('div.aeH .nf').click();
  const entry = page.locator('body > .fake-more .J-N', { hasText: new RegExp(`^${words}$`) });
  await entry.waitFor({ state: 'visible' });
  await entry.click();
};
await overEmail('Add star');
await says('Conversation starred.');
await calm();
check('Add star over an email, with the Snooze of another row left alone before it: the star is on the row of that email', await star(7), [YELLOW, true]);
await later();
await press('z');
await calm();
check("and z once Gmail's Undo is gone: it is off again, nothing is said to stay, and the older archive stays", [await star(7), await bothOf(), (await sight(page)).rows], [[NONE, false], '', but(8)]);
await press('s');
await starred(7, true);
await calm();
await overEmail('Remove star');
await says('Conversation unstarred.');
await calm();
check('Remove star over an email: the star is off the row of that email', await star(7), [NONE, false]);
await later();
await press('z');
await calm();
check("and z once Gmail's Undo is gone: it is on again, and nothing is said to stay", [await star(7), await bothOf()], [[YELLOW, true], '']);

report(b.errs);
await b.close();
