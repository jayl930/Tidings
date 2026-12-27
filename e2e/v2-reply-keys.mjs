// What is typed right behind r, or behind a click on Reply, before the box of the reply is there, and right behind c, or
// a click on Compose, before the window of the new message is, in the new structure
// (lib/screen/replyKeys.ts), in a real browser with real keys: the browser itself writes it into the box.
// - Gmail has the email up: its box takes a tenth of a second.
// - Gmail is away from the email for what it is owed (a trip), and a picture of it stands there: the box opens once the
//   email is back.
// Either way the words are in the box, none of them does what it does as a key, and what was typed is saved like anything
// written there.
// node e2e/v2-reply-keys.mjs <extension dir>
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false }));
/** The box at the end of a short email, in sight. (What it looks like is made up.) */
const CSS = `
div.a3s { min-height: 200px; }
div.M9 { margin: 16px 46px; border: 1px solid #ccc; }
div.M9 div.Am { min-height: 80px; }
div.M9 div.oh { width: 20px; height: 20px; }`;

async function open(more = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, replies: true, split: true, ...more }, CSS));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await rest(1000);
}
const press = (key) => page.keyboard.press(key);
const type = (text) => page.keyboard.type(text);
const rest = (ms) => page.waitForTimeout(ms);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want, id);
/** What became of what was written. */
const boxes = () =>
  page.evaluate(() => {
    const { lost, blank, discarded, text } = window.gmail.replies;
    return { lost: lost.length, blank, discarded: discarded.length, text };
  });
const FINE = { lost: 0, blank: 0, discarded: 0, text: null };
const saved = (n) => page.evaluate((id) => window.gmail.replies.saved.get(id) ?? null, idOf(n));
const typing = () => page.evaluate(() => !!document.activeElement?.closest('.M9 .Am'));
const did = () => page.evaluate(() => window.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => id.replace('thread-f:100', '')).join(' ')}`));

// ---- Gmail has the email up ----
await open();
await page.click(`#tidings-list [data-tidings-row="${idOf(6)}"] .bog`);
await emailIs(idOf(6));
await until(page, () => /^read/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''));
await rest(1200);
await press('r');
await type('dear #e z');
await until(page, () => window.gmail.replies.text?.length === 9);
check('r, and a few words at once: they are in the box, and nothing is done to mail', [(await boxes()).text, await typing(), await did()], ['dear #e z', true, []]);
await type(' s');
await press('Escape');
await press('Escape');
await stageIs(page, 'list');
check('and typed on, and closed: all of it is saved', [await saved(6), await boxes()], ['dear #e z s', FINE]);

// ---- Gmail is away from it ----
// (Two mails archived and brought back while a third is up: Gmail leaves that one for what it is owed, and a picture of it stands there.)
for (const by of ['r', 'a click on Reply']) {
  await open();
  await press('e');
  await rest(250);
  await press('e');
  await rest(1200);
  await press('Enter');
  await emailIs(idOf(6));
  await rest(3000);
  await press('z');
  await rest(220);
  await press('z');
  await rest(500);
  await until(page, () => !!document.getElementById('tidings-email-still') && !document.querySelector('div[role="main"] h2.hP'));
  if (by === 'r') await press('r');
  else await page.click('#tidings-email-still .ams.bkH');
  // (As it was asked for. The picture may be gone by the last letter: that takes 0.2s.)
  const early = await page.evaluate(() => [!!document.getElementById('tidings-email-still'), window.gmail.replies.text]);
  await page.keyboard.type('dear #ed', { delay: 20 });
  await until(page, () => window.gmail.replies.text?.length === 8);
  check(`${by} while Gmail is away from the email, and a few words at once: the box opens as it is back, with the words in it`, [early, (await boxes()).text, await typing(), await page.evaluate(() => window.gmail.opened)], [[true, null], 'dear #ed', true, idOf(6)]);
  await press('Escape');
  await press('Escape');
  await stageIs(page, 'list');
  await until(page, (n) => window.gmail.query('inbox').length === n, MAILS.length, 15_000);
  check('and all mail is where it was', [await page.evaluate(() => window.gmail.query('inbox').length), await saved(6), await boxes()], [MAILS.length, 'dear #ed', FINE]);
}

// ---- a new message, over our list ----
const listIs = () => page.evaluate(() => [window.gmail.query('inbox').length, document.querySelector('#tidings-list .btb [data-thread-id], #tidings-list [data-tidings-row].btb')?.getAttribute('data-tidings-row') ?? null]);
const message = () => page.evaluate(() => { const { to, text } = window.gmail.message; return [to?.value ?? null, !!to && document.activeElement === to, text?.textContent ?? null]; });
for (const by of ['c', 'a click on our Compose button']) {
  await open({ message: 600 });
  const was = await listIs();
  if (by === 'c') await press('c');
  else await page.locator('#tidings-panel .compose').click();
  await type('ed#d');
  const early = await message();
  await page.keyboard.type('x@y', { delay: 100 });
  await until(page, () => window.gmail.message.to?.value.length === 7);
  await press('e');
  check(`${by}, and who it goes to at once: it stands there, in order, and nothing is done to mail`, [early, await message(), await listIs(), await did()], [[null, false, null], ['ed#dx@ye', true, ''], was, []]);
}

report(b.errs);
await b.close();
