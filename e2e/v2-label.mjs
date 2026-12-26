// Labelling in the new structure (lib/app), in a real browser with the extension loaded and the tab switched to
// it: real keys at full speed on our own list, and Gmail's own label menu worked for them by the engine, on the
// stand-in of the unit tests in a real tab (e2e/lib/v2.mjs, e2e/lib/labeling.mjs). On the email being read:
// v2-label-email.mjs. The picker's look is v2-picker.mjs's.
// - l, letters, Enter, Esc on the cursor's row, and e right behind: that very mail has its label and is
//   archived, and no other; z takes back the archive, z again the label;
// - the same on ticked rows: one change for all of them, and what they had stays;
// - while the picker is open Gmail's notice for the change is not seen; the label is on our row meanwhile. (And
//   closed, the notice is seen: the frames can tell);
// - a label no mail of the inbox has, one Gmail's menu shows only when it is searched for, and a Korean one,
//   put together in the picker's box while Gmail's labels are being read;
// - with every habit Gmail's menu has (late, behind, back for a moment, left up): row after row, as fast as the
//   keys come.
// In all of it no frame shows the menu, nothing but the label asked for is pressed, no letter lands in Gmail's
// filter box, and no row is left ticked in Gmail's own list.
import { ALL, b, box, but, chips, comesTo, cyan, didNow, didSince, film, isUp, open, page, press, withColor } from './lib/labeling.mjs';
import { check, idOf, report, sight, until } from './lib/v2.mjs';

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
const tickedNow = () => page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row].x7')].map((r) => r.getAttribute('data-tidings-row')));
check('two ticked rows, z: they are ticked again, and the cursor is where it was', [await tickedNow(), (await sight(page)).cursor], [[idOf(7), idOf(6)], [idOf(5)]]);
await press('k', 'x', 'k', 'x');
// (Up to here the notice of the undo is on show, as it should be.)
await page.waitForTimeout(150);
film.cut();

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
