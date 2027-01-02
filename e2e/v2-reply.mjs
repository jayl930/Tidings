// A reply under the email that is up (lib/engine/draft.ts, lib/engine/draftCaret.ts), in a
// real browser with real keys. The box is the one of the stand-in (lib/fakepage/replyBox.ts): Gmail saves what is
// typed some 2s after the last key, and an email that is left before that loses it.
// - Written, Esc, and at once Esc, j, e or a click on a bundle: the email stays on show until Gmail has saved it,
//   and then goes the way it was asked to. Nothing is lost, and no empty window opens.
// - A box just opened, with nothing typed in it, is discarded, and the email closes at once.
// - Gmail never saves it: the email stays, and the keys go on working.
// - A saved draft comes with its email: Gmail puts the caret in it by itself, and the next j is no letter in it. A
//   click into it, and it is written in.
// - A new message in a window at the corner: its keys are Gmail's, those outside it ours, and it stays as it is.
// - A line more in a reply does not have the browser style the page anew.
// - Our settings page sends the tab to Gmail's labels or filters and back: the reply has its caret again, or what was selected in it,
//   where it was; what is typed meanwhile does nothing. So has a message at the corner.
// - The tab is loaded again with something unsaved: the browser asks, once. With nothing unsaved it does not.
import { ACCOUNT, check, clickBundle, ELSEWHERE, fakeGmail, forget, GMAIL, idOf, launch, mail, report, stageIs, stages, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false, labels: n === 1 ? ['Work'] : [] }));
/** The box at the end of a short email, in sight. (What it looks like is made up.) */
const CSS = `
div.a3s { min-height: 200px; }
div.M9 { margin: 16px 46px; border: 1px solid #ccc; }
div.M9 div.Am { min-height: 80px; }
div.M9 div.oh { width: 20px; height: 20px; }
div.AD { position: fixed; right: 80px; bottom: 0; z-index: 20; width: 480px; height: 320px; background: #fff; border: 1px solid #888; }
div.AD div[contenteditable] { height: 200px; }`;

async function open(setup) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, replies: true, drafts: { [idOf(3)]: 'A draft' }, ...setup }, CSS));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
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
const typing = () => page.evaluate(() => !!document.activeElement?.closest('[contenteditable="true"]'));
const stage = () => page.evaluate(() => document.documentElement.getAttribute('data-tidings-stage'));
const did = () => page.evaluate(() => window.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => id.replace('thread-f:100', '')).join(' ')}`));
/** The email `n` is opened by a click on its row, and is up for a while. */
async function read(n) {
  await page.click(`#tidings-list [data-tidings-row="${idOf(n)}"] .bog`);
  await emailIs(idOf(n));
  await until(page, () => /^read/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''));
  await rest(1200);
}
/** The most elements the browser styles in one go while `does` is done. */
async function styled(does) {
  const cdp = await b.ctx.newCDPSession(page);
  const counts = [];
  cdp.on('Tracing.dataCollected', ({ value }) => counts.push(...value.filter((e) => e.name === 'UpdateLayoutTree').map((e) => e.args.elementCount)));
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' });
  await does();
  await cdp.send('Tracing.end');
  await done;
  await cdp.detach();
  return counts.length ? Math.max(...counts) : 'nothing was counted';
}
/** Gmail's key for a new box, and its caret in it. */
async function reply() {
  await press('r');
  await until(page, () => !!document.activeElement?.closest('.M9 .Am'));
}

// ---- Gmail's usual layout ----
await open({});
await read(8);
await reply();
await forget(page);
await type('thanks');
await press('Escape');
await press('Escape');
await rest(1200);
check('written, Esc, Esc: the email stays while it is not saved', [await stage(), await stages(page), await boxes()], ['read', ['read'], { ...FINE, text: 'thanks' }]);
await stageIs(page, 'list');
check('and closes once it is', [await saved(8), await stages(page)], ['thanks', ['read', 'list']]);
await emailIs(null);
check('nothing is lost, and no window opens for it', await boxes(), FINE);

await read(7);
await reply();
await forget(page);
await type('jek');
await press('Escape');
await press('j');
await emailIs(idOf(6));
check('written, Esc, j: the next email, with the letters where they were typed', [await saved(7), await stages(page), await boxes(), await did()], ['jek', ['read'], FINE, []]);

await rest(1200);
await reply();
await type('yes');
await press('Escape');
await press('e');
await rest(1000);
check('e waits for it too', await did(), []);
await until(page, () => window.gmail.did.length === 1);
await stageIs(page, 'list');
await emailIs(null);
check('and the mail is archived with its reply saved', [await saved(6), await did(), await boxes()], ['yes', ['archive 6'], FINE]);

await read(5);
await reply();
await press('Escape');
await press('Escape');
await stageIs(page, 'list', 1000);
await emailIs(null);
check('a box with nothing typed in it is discarded, and the email closes at once', await boxes(), { ...FINE, discarded: 1 });

await read(5);
await reply();
await page.evaluate(() => void (window.gmail.replies.online = false));
await type('offline');
await press('Escape');
await press('Escape');
await rest(4500);
check('Gmail never saves it: the email stays, with what was written', [await stage(), await boxes()], ['read', { ...FINE, discarded: 1, text: 'offline' }]);
await press('s');
await until(page, () => window.gmail.did.length === 2);
check('and the keys go on working', await did(), ['archive 6', 'star 5']);

// ---- the tab is loaded again ----
const asked = [];
const no = async (d) => {
  asked.push(d.type());
  await d.dismiss();
};
page.on('dialog', no);
await page.evaluate(() => void setTimeout(() => location.reload(), 0));
await rest(1000);
check('loaded again with something unsaved: the browser asks once, and it is all still there', [asked, (await boxes()).text], [['beforeunload'], 'offline']);
await page.evaluate(() => void (window.gmail.replies.online = true));
await page.click('.M9 .Am');
await press('End');
await type(' no more');
await press('Escape');
await press('Escape');
await stageIs(page, 'list');
await emailIs(null);
check('back on line: what is typed next is saved with all of it', [await saved(5), await boxes()], ['offline no more', { ...FINE, discarded: 1 }]);
await open({});
check('with nothing unsaved it is not asked', asked.length, 1);

// ---- a saved draft that comes with its email ----
await read(4);
await press('j');
await emailIs(idOf(3));
// (Gmail puts the caret in it some 150ms after the email is up.)
await until(page, () => window.gmail.replies.text === 'A draft');
await rest(400);
check('a saved draft: the caret Gmail puts in it is taken out again', [await typing(), (await boxes()).text], [false, 'A draft']);
await press('j');
await emailIs(idOf(2));
check('j goes to the next email, and is no letter in the draft', [await saved(3), await boxes()], ['A draft', FINE]);
await press('k');
await emailIs(idOf(3));
await until(page, () => window.gmail.replies.text === 'A draft');
await page.click('.M9 .Am');
await press('End');
await type(' j');
await rest(200);
check('a click into it, and it is written in, right after the email came up', [await typing(), (await boxes()).text], [true, 'A draft j']);
await press('Escape');
await press('Escape');
await stageIs(page, 'list');
check('and closed once that is saved', [await saved(3), (await boxes()).lost], ['A draft j', 0]);

// ---- a new message in a window at the corner ----
await read(4);
await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div role="dialog" class="AD"><div class="M9"><input name="subjectbox"><div role="textbox" contenteditable="true"></div></div></div>'));
const words = () => page.evaluate(() => document.querySelector('.AD [contenteditable]').textContent);
await page.click('.AD [contenteditable]');
await type('je');
await press('Escape');
await rest(300);
check('keys in a message at the corner are its own', [await words(), await stage(), await did()], ['je', 'read', []]);
await page.click('div[role="main"] h2.hP');
await press('j');
await emailIs(idOf(3));
await page.click('.AD [contenteditable]');
await type('k');
await page.click('div[role="main"] h2.hP');
await press('Escape');
await stageIs(page, 'list');
await emailIs(null);
check('keys outside it are ours, and it stays as it is', [await words(), await boxes()], ['jek', FINE]);

// ---- the split layout ----
await open({ split: true });
await read(8);
await reply();
await forget(page);
await type('thanks');
await press('Escape');
await press('j');
await emailIs(idOf(7));
check('beside our list, written, Esc, j: the next email once it is saved', [await saved(8), await stages(page), await boxes()], ['thanks', ['read-split'], FINE]);
await rest(1200);
await reply();
await page.evaluate(() => {
  const long = document.createElement('div');
  long.innerHTML = '<p>.</p>'.repeat(1000);
  document.querySelector('div[role="main"] div.a3s').append(long);
});
await rest(300);
const most = await styled(async () => {
  for (let i = 0; i < 3; i++) await press('Enter'), await rest(100);
});
check('a line more in the reply has the browser style next to nothing of the page anew', most < 200 || most, true);
await type('again');
await clickBundle(page, 'label:Work');
await rest(1000);
check('a click on a bundle: the email stays while the reply under it is not saved', [await stage(), (await boxes()).text], ['read-split', 'again']);
await stageIs(page, 'list');
await emailIs(null);
check('and the bundle is there then', [await saved(7), await boxes(), await page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row')))], ['again', FINE, [idOf(1)]]);

// ---- by way of Gmail's settings and back, for our own page ----
await open({ split: true, account: ACCOUNT, labelList: [['Work', null]], message: 50, filters: [{ match: 'from:a', does: 'Skip Inbox', mails: 3 }] });
await read(8);
await reply();
await type('one two');
await press('Enter');
await press('Enter');
await type('three');
/** Where the selection begins and where the caret is, each by the text of its line and the place in that. Null: the box has not the focus. */
const caret = () =>
  page.evaluate(() => {
    const { anchorNode: a, anchorOffset, focusNode: f, focusOffset } = getSelection();
    return document.activeElement?.matches('[contenteditable]') ? [a.textContent, anchorOffset, f.textContent, focusOffset] : null;
  });
/** Our page asks for the labels, and the tab is there and back. `there`: what is done as soon as Gmail shows them. */
const options = await b.ctx.newPage();
const labels = async () => {
  await options.goto('about:blank');
  await options.goto(`chrome-extension://${b.ctx.serviceWorkers()[0].url().split('/')[2]}/options.html#labels`);
};
/** Or for the filters, as "Sort existing mail" does. */
const filters = () => b.ctx.serviceWorkers()[0].evaluate((account) => chrome.storage.local.set({ ['sortReq:' + account]: { at: Date.now(), until: Date.now() + 30_000, kind: 'list' } }), ACCOUNT);
async function trip(asks, there = async () => {}) {
  await page.evaluate(() => {
    window.old = window.gmail.replies.editor;
    window.been = false;
    const look = () => (window.been = /settings/.test(location.hash) && !document.querySelector('div[role="main"] h2.hP')) || setTimeout(look, 5);
    look();
  });
  await asks();
  await page.bringToFront();
  await until(page, () => window.been);
  await there();
  await emailIs(idOf(8));
  await until(page, () => window.gmail.replies.editor && window.gmail.replies.editor !== window.old);
  await rest(600);
}
await rest(3000);
await press('ArrowLeft');
await press('ArrowLeft');
await page.evaluate(() => document.addEventListener('keydown', (e) => window.heard?.push(e.key)));
await trip(labels, async () => {
  await page.evaluate(() => (window.heard = []));
  for (const key of ['e', 'c', 'g', 'i']) await press(key);
});
check('back from the labels, the caret is in the reply where it was', await caret(), ['three', 3, 'three', 3]);
check('and what was typed meanwhile was heard by nobody', [await page.evaluate(() => window.heard), await did(), await page.evaluate(() => !!window.gmail.message.text)], [[], [], false]);
await type('X');
check('the next letter stands there', (await boxes()).text, 'one twothrXee');
await rest(3000);
await press('ArrowUp');
await press('Shift+ArrowUp');
const [chosen, high] = [await caret(), await page.evaluate(() => document.querySelector('div.Tm').scrollTop)];
await trip(filters);
check('back from the filters, what was selected over an empty line is selected again, from the same end, and nothing scrolls', [await caret(), await page.evaluate(() => document.querySelector('div.Tm').scrollTop)], [chosen, high]);
await press('Escape');
await page.evaluate(() => window.gmail.message.open());
await type('a message');
await press('ArrowLeft');
await trip(labels, async () => {
  await page.evaluate(() => (window.heard = []));
  await press('e');
});
check('what is typed on the way from a message at the corner is heard by nobody', [await page.evaluate(() => window.heard), await did()], [[], []]);
check('a message at the corner has its text and its caret as before', [await caret(), await page.evaluate(() => window.gmail.message.twice)], [['a message', 8, 'a message', 8], []]);

report(b.errs);
await b.close();
