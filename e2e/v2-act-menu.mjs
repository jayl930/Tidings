// What is picked in Gmail's own menu under More, and z after it, in a real browser, on the stand-in of the unit tests in a
// real tab (e2e/lib/v2.mjs, e2e/lib/acting.mjs). The menu itself is looked at in e2e/v2-menus.mjs:
// - it is what z is for, also once Gmail's Undo is gone: a star comes off, and of important, which only that Undo takes
//   back, it is said that it stays. No older mail comes back for it;
// - picked over an open email it is for that email, also where the Snooze menu of another row was left alone before.
import { ALL, archivedAre, b, but, calm, emailIs, NONE, open, page, press, says, star, starred, YELLOW } from './lib/acting.mjs';
import { begun, check, idOf, report, sight, stageIs, until } from './lib/v2.mjs';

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
