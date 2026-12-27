// Mail that is brought back with z z while another email is up goes to Gmail also after the user's hand was in that email
// (the new structure: lib/engine/quiet.ts, unfolded.ts, lib/app/owed.ts). Live in round 23 one click there kept it
// from Gmail for as long as the email was up. What is written down for the next tab is empty some seconds after each of
// these, with the email up all the while, and no painted frame shows anything but the email or its picture:
// - a click in its text;
// - a reply begun and given up: nothing goes while its box is there;
// - text that was selected and is not any more, with nothing pressed for that: nothing goes until then;
// - the tab loaded anew on that email, on the first page of Gmail's list and on the second.
// node e2e/v2-undo-hands.mjs <extension dir> <the old stand-in page> <out dir>
import { N, title, undoOpen } from './lib/undo-open.mjs';
import { check, launch, report, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const { press, rest, inGmail, upIs, broughtBack, loadedAnew, film, seen, back, owed } = undoOpen(b, page, { replies: true, page: 10 });
const zz = async () => {
  await press('z');
  await rest(150);
  await press('z');
};
/** Until nothing is written down any more, and the picture has gone. */
async function told(what, top = N) {
  const from = Date.now();
  await until(page, () => !Object.keys(localStorage).some((key) => key.startsWith('tidings-owed:')));
  console.log(`     ${what}: with Gmail after ${Date.now() - from} ms`);
  await back(2_000, top);
  await until(page, () => !document.getElementById('tidings-email-still'));
  await upIs(top - 2);
}
/** What was filmed is that email, or its picture. */
async function onlyThat(what, top = N) {
  await rest(300);
  const frames = await seen();
  if (process.env.FILM) console.log(JSON.stringify(frames));
  check(`${what}: Gmail left the email for it`, new Set(frames.map(({ now }) => now.gmail)).size > 1, true);
  check(`${what}: no frame shows an empty place, or another email`, frames.filter(({ now }) => !now.there || now.email !== title(top - 2)), []);
  check(`${what}: the inbox is as it was before the first e`, (await inGmail()).length, N);
}
/** The middle of the email's text, as far as it is in sight. */
const middle = () => page.evaluate(() => {
  const card = document.querySelector('div.nH.bkK > div.nH').getBoundingClientRect();
  return [card.left + card.width / 2, card.top + card.height / 2];
});

// ---- a click in the text ----
await broughtBack();
await film();
await zz();
await page.mouse.click(...(await middle()));
await told('a click');
await onlyThat('a click');

// ---- a reply that is given up ----
await broughtBack();
await film();
await zz();
await press('r');
await until(page, () => !!document.querySelector('div[role="main"] .M9'));
await rest(3_500);
check('nothing goes while the box of a reply is there', [await owed(), await page.evaluate(() => window.gmail.opened === document.querySelector('div[role="main"] h2.hP').getAttribute('data-thread-perm-id'))], [1, true]);
await page.locator('div[role="main"] .M9 .oh').click();
await until(page, () => !document.querySelector('div[role="main"] .M9'));
await told('a reply given up');
await onlyThat('a reply given up');

// ---- text that is selected, and is not any more ----
await broughtBack();
await film();
await zz();
await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('div[role="main"] div.a3s')));
await rest(3_500);
check('nothing goes while text is selected', await owed(), 1);
await page.evaluate(() => getSelection().removeAllRanges());
await told('text no longer selected');
await onlyThat('text no longer selected');

// ---- the tab is loaded anew, on an email of the first page and of the second ----
for (const top of [N, 8]) {
  await broughtBack(top);
  await zz();
  check('Gmail has at least one of them archived still, as the tab goes', (await loadedAnew()).length > 0, true);
  await upIs(top - 2);
  await film();
  await told(`loaded anew on mail ${top - 2}`, top);
  await onlyThat(`loaded anew on mail ${top - 2}`, top);
}

report(b.errs);
await b.close();
