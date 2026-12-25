// Where the word that a change could not be made stands on the page, in the new structure (lib/engine/notice.ts), in a
// real browser with the extension loaded and the tab switched to it, on the stand-in of the unit tests in a real tab
// (e2e/lib/v2.mjs), made to take no press of its buttons where a change is to fail. (What it says, and how it comes and
// goes: v2-notice.mjs.)
// Gmail's own notice and ours stand at the same place, and it is where the structure in use puts it: Gmail's own place
// moved by the panel's width, so 24px in from the left edge of our list:
// - with the panel wide, also when ours comes while Gmail's is up;
// - with the panel folded to its rail;
// - with an email beside the list.
// Both are 52px high (how wide goes by the words), 24px from the window's bottom, laid out alike inside, and cover no
// part of our panel.
import { check, launch, report, stageIs, until } from './lib/v2.mjs';
import { at, CANNOT, noticing, place } from './lib/noticing.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const { open, taken, notices, press, oursUp, oursGone, gmailsUp } = noticing(b, page);
const boxes = [];
/** For whoever reads the run: the boxes as they were. */
const note = (state, whose, x) => boxes.push(`${state}: ${whose} [${x?.box?.join(', ')}], our list from ${n.list}`);
let n;

// ---- ours comes while Gmail's own is up ----
await open('1');
await taken(false);
await press('e');
await oursUp();
n = await notices();
check('panel wide: our notice starts 24px in from the left edge of our list', [n.panel, n.list, place(n.ours)], ['wide', 68 + 264, at(332)]);
note('panel wide', 'ours', n.ours);
const wide = n.ours.box;
await page.locator('[data-tidings-notice] div.bBe').click();
await press('e');
// (Gmail shows notices of its own all the while, about something else and with no Undo: one is up when ours comes.)
await page.evaluate(() => {
  window.__note = setInterval(() => document.querySelector('[data-tidings-notice]') || window.gmail.note('Message sent.', null), 300);
});
await oursUp();
await page.evaluate(() => clearInterval(window.__note));
n = await notices();
check("ours comes while Gmail's is up: ours is what shows, in the same place, and Gmail's stays in the page as it is", [n.ours.says, n.ours.box, n.gmails], [CANNOT, wide, { up: true, says: 'Message sent.', box: null, inside: null, covers: null, undo: false }]);

// ---- the panel folded to its rail by hand ----
await open('1');
await b.keep('prefs', { collapsed: true });
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'rail');
await taken(false);
await press('e');
await oursUp();
n = await notices();
check('panel folded: our notice starts 24px in from the left edge of our list', [n.panel, n.list, place(n.ours)], ['rail', 68 + 64, at(132)]);
note('panel folded', 'ours', n.ours);
await taken(true);
await press('e');
await gmailsUp();
await oursGone(1000);
n = await notices();
check("panel folded: Gmail's own notice stands there too", [n.panel, place(n.gmails)], ['rail', at(132)]);
note('panel folded', "Gmail's", n.gmails);
await b.keep('prefs', { collapsed: false });

// ---- an email beside our list ----
await open('1', { split: true });
await taken(false);
await press('Shift+I');
await oursUp();
await press('Enter');
await stageIs(page, 'read-split');
n = await notices();
check('an email opened beside our list: our notice stays, 24px in from the left edge of our list', [n.ours?.says, n.panel, n.list, place(n.ours)], ["Couldn't mark as read.", 'rail', 68 + 64, at(132)]);
note('email beside the list', 'ours', n.ours);
await page.waitForTimeout(500);
await taken(true);
await press('e');
await gmailsUp();
await oursGone(1000);
await stageIs(page, 'read-split');
n = await notices();
check("an email beside our list: Gmail's own notice stands there too", [n.panel, n.list, place(n.gmails)], ['rail', 68 + 64, at(132)]);
note('email beside the list', "Gmail's", n.gmails);

for (const line of boxes) console.log(line);

report(b.errs);
await b.close();
