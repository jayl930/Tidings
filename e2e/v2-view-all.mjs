// "View all" of a pinned bundle, in a real browser with the extension loaded, on Gmail's page as it was seen live
// (e2e/lib/v2.mjs). The label has 130 conversations, two of them in the inbox, and Gmail has 50 on a page.
// - Inbox, Sent and All in the header stand and look as was approved (e2e/lib/approved.mjs), at rest, with the mouse on
//   one and lit, and so do their words. Lit they have the background of the bundle on screen in the panel. They stay where they are
//   as the buttons that clear the bundle go. In a narrow list only a lit one is there.
// - ⇧v shows the conversations the user wrote in, also those the search for the label leaves out.
// - v shows all of the label's mail, and v again the bundle. What is known of it stands there from the first frame, no frame
//   is without rows, and none has anything of Gmail's own in it while Gmail is on its search behind our list.
// - The next page comes in as the wheel or the keys near the end of what is there, below it: nothing in sight moves. The
//   toolbar counts as Gmail does. None is asked for that the user does not come near.
// - An archived email opens from it, and u leads back to the same place of the list.
// - Archive all and Trash all are not there meanwhile. e with the keys in the panel is about the bundle's own mail.
// - The tab's history is no longer than before, and Gmail stands on its inbox in the end.
// - A label whose name has a space, a slash, quotes or other letters in it.
// - The option that turns the key off.
// node e2e/v2-view-all.mjs <extension dir>
import { unlike } from './lib/approved.mjs';
import { COLORS, insight } from './lib/insight.mjs';
import { ACCOUNT, begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, idOf, launch, mail, panel, report, resting, sight, stageIs, until } from './lib/v2.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
const press = (key) => page.keyboard.press(key);
const wait = (ms) => page.waitForTimeout(ms);
const SETTINGS = 'settings:' + ACCOUNT;

const old = { inbox: false, unread: false, trash: false };
/** So many of the label, the first two of them in the inbox, and one with no label. The highest number is the newest. */
const many = (n, label = 'Work') => [...Array.from({ length: n }, (_, i) => mail(n + 1 - i, { labels: [label], ...(i < 2 ? {} : old) })), mail(1)];
const MANY = many(130);

/** Gmail's page in the tab, with the bundle of the label on screen. */
async function open({ label = 'Work', css = '', ...setup } = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MANY, page: 50, quirks: { bySelf: 0 }, ...setup }, css + 'div.b8 { opacity: 0 !important; }'));
  await page.goto(GMAIL + '#inbox');
  await stageIs(page, 'list');
  await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
  await begun(page);
  await clickBundle(page, 'label:' + label);
  await page.mouse.move(700, 700);
  await wait(500);
}

/** Where our list stands: how many rows, the first and the last, the cursor, the count, and how far it is scrolled. */
const numberOf = (id) => (id ? Number(id.replace('thread-f:', '')) - 1000 : null);
const list = async () => {
  const s = await sight(page);
  const [count, scroll] = await page.evaluate(() => {
    const place = document.querySelector('#tidings-list .tidings-band .ar5');
    return [place && getComputedStyle(place).visibility !== 'hidden' ? place.textContent.trim() : null, document.querySelector('#tidings-list .tf').scrollTop];
  });
  return { rows: s.rows.length, from: numberOf(s.rows[0]), to: numberOf(s.rows.at(-1)), cursor: numberOf(s.cursor[0]), count, scroll };
};
const rowsAre = (n, ms) => until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, n, ms);
const icons = (host = '#tidings-list > .tidings-head') => page.evaluate((h) => [...document.querySelector(h).shadowRoot.querySelectorAll('.bh-acts > button')].map((e) => e.getAttribute('aria-label')).join(', '), host);
/** What the panel says of the bundle that is lit. */
const lit = async () => (await panel(page)).rows.filter((r) => r.on).map((r) => `${r.name} ${r.count}`).join();
const tab = (name) => page.locator('#tidings-list > .tidings-head .bh-tab', { hasText: name });
/** The three after the bundle's name, the lit one in brackets. */
const tabs = () => page.evaluate(() => [...document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelectorAll('.bh-tab')].map((b) => (b.classList.contains('on') ? `[${b.textContent}]` : b.textContent)).join(' '));
/**
 * The searches Gmail was sent to so far to read them, from the moment `asking` was called. (Not the times it was sent there to stand behind our list: that address is noted in the tab, lib/app/errand.ts.)
 * A change counts where the tab still has the address it brought. (Sent home and on to a search in one go, the tab hears of both when it has the last one. And a step of ours that the tab
 * comes back over has the search on it that Gmail stood at, and is at the inbox again before Gmail hears of it.)
 */
const asking = () =>
  page.evaluate(() => {
    window.__asked = [];
    window.addEventListener('hashchange', (e) => {
      const { hash } = location;
      if (hash === new URL(e.newURL).hash && hash.startsWith('#search/') && hash.slice(1) !== sessionStorage.getItem('tidings-errand')) window.__asked.push(decodeURIComponent(hash.slice(8)).replace(/\+/g, ' '));
    });
  });
const asked = () => page.evaluate(() => window.__asked);
/** Gmail is where it is to be again behind our list. */
const home = () => resting(page, 30_000);

await b.keep(SETTINGS, { pinned: ['Work'] });

// ---- Inbox, Sent, All ----
const look = () =>
  page.evaluate(() => {
    const root = document.querySelector('#tidings-list > .tidings-head').shadowRoot;
    const pick = (e, names, of) => Object.fromEntries(names.map((n) => [n, getComputedStyle(e, of).getPropertyValue(n)]));
    const line = root.querySelector('section').getBoundingClientRect();
    return [...root.querySelectorAll('.bh-tab')].map((e) => {
      const r = e.getBoundingClientRect();
      const tip = getComputedStyle(e, '::after').content;
      return { name: e.textContent, high: [r.top - line.top, r.height], look: pick(e, ['color', 'background-color', 'border-radius', 'font-size', 'font-weight', 'padding-left', 'cursor']), words: tip === 'none' ? null : tip };
    });
  });
const lefts = () => page.evaluate(() => [...document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelectorAll('h1, .bh-tab')].map((e) => Math.round(e.getBoundingClientRect().left)));
await open();
const looks = [];
const away = () => page.mouse.move(400, 700);
await away();
await wait(300);
looks.push(await look());
const stood = await lefts();
await tab('All').hover();
await wait(700);
looks.push(await look());
await tab('All').click();
await until(page, () => !document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelector('.bh-acts'));
await away();
await wait(300);
looks.push(await look());
if (process.env.BOXES) console.log(JSON.stringify(looks, null, 1));
for (const [i, when] of ['at rest', 'with the mouse on All', 'All lit'].entries()) check(`Inbox, Sent, All, ${when}: they stand, look and say what was approved`, unlike(`Inbox, Sent, All, ${when}`, looks[i]), []);
check('the name and the first of them stay where they are as the buttons at the end go', (await lefts()).slice(0, 2), stood.slice(0, 2));
const marked = await page.evaluate(() => getComputedStyle(document.getElementById('tidings-panel').shadowRoot.querySelector('.bun.on')).backgroundColor);
check('the lit one has the background of the bundle on screen in the panel', looks[2][2].look['background-color'], marked);

// ---- v ----
await open({ css: COLORS });
/** The step of its history the tab is on, and how many there are. */
const steps = () => page.evaluate(() => [navigation.currentEntry.index, history.length]);
const [on, long] = await steps();
await asking();
check('the bundle', [await list(), await icons(), await tabs(), await lit()], [{ rows: 2, from: 131, to: 130, cursor: 131, count: '1–2 of 2', scroll: 0 }, 'Archive all, Trash all', '[Inbox] Sent All', 'Work 2']);
const eyes = await insight(page);
await eyes.seen();
await press('v');
const first = await list();
check('v: what is known of it stands there at once, with nothing said of how many there are', [first, await icons(), (await header(page)).fresh, await tabs(), await lit()], [{ rows: 2, from: 131, to: 130, cursor: 131, count: null, scroll: 0 }, '', null, 'Inbox Sent [All]', 'Work 2']);
await rowsAre(50);
check('and the first page of the rest as soon as Gmail has it', await list(), { rows: 50, from: 131, to: 82, cursor: 131, count: '1–50 of 130', scroll: 0 });
await home();
await wait(1500);
check("no frame was without our rows, and none had anything of Gmail's own in it", await eyes.seen(), ['our rows']);
check('Gmail was asked for that page alone', await asked(), ['label:work']);

// ---- with the wheel ----
await page.mouse.move(700, 500);
const high = await page.evaluate(() => document.querySelector('#tidings-list [data-tidings-row]').getBoundingClientRect().height);
await page.mouse.wheel(0, high * 15);
await wait(1200);
check('a third of the way down nothing more is asked for', [(await list()).rows, await asked()], [50, ['label:work']]);
await page.mouse.wheel(0, high * 15);
await wait(400);
const was = await page.evaluate(() => [document.querySelector('#tidings-list .tf').scrollTop, document.elementFromPoint(700, 500)?.closest('[data-tidings-row]')?.getAttribute('data-tidings-row')]);
await rowsAre(100);
await home();
check('near the end the next page comes in below, and what is in sight stays where it is', [await page.evaluate(() => [document.querySelector('#tidings-list .tf').scrollTop, document.elementFromPoint(700, 500)?.closest('[data-tidings-row]')?.getAttribute('data-tidings-row')]), (await list()).count, (await list()).to], [was, '1–100 of 130', 32]);
await wait(1500);
check('and no more than that one', await asked(), ['label:work', 'label:work/p2']);

// ---- an email of it, and back ----
const at = await page.evaluate(() => {
  const r = document.elementFromPoint(700, 500).closest('[data-tidings-row]');
  return [r.getAttribute('data-tidings-row'), document.querySelector('#tidings-list .tf').scrollTop];
});
await page.mouse.click(700, 500);
await stageIs(page, 'read');
await until(page, (id) => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, at[0]);
check('a click on an archived one opens it', (await sight(page)).email, at[0]);
await wait(500);
await press('u');
await stageIs(page, 'list');
await wait(500);
check('u: the list is back where it was, with the cursor on it', [(await list()).cursor, (await list()).scroll, (await list()).rows, (await header(page)).fresh], [numberOf(at[0]), at[1], 100, null]);
await home();
for (let i = 0; i < 70; i++) await page.keyboard.down('j');
await page.keyboard.up('j');
await rowsAre(130);
check('j held down brings the last page in', [(await list()).to, (await list()).count], [2, '1–130 of 130']);
await home();
await wait(1500);
check('Gmail is asked for nothing after the last page', (await asked()).filter((x) => /^label:work/.test(x)), ['label:work', 'label:work/p2', 'label:work/p3']);
await eyes.seen();

// ---- back to the bundle, and the keys in the panel ----
await press('v');
check('v again: the bundle', [(await list()).rows, await icons(), await tabs(), (await header(page)).fresh], [2, 'Archive all, Trash all', '[Inbox] Sent All', '2 new']);
await press('v');
check('and v: all that was read before, at once', (await list()).rows, 130);
await rowsAre(130);
await press('ArrowLeft');
await wait(1500);
await home();
await press('e');
await until(page, () => window.gmail.did.length > 0, null, 30_000);
await wait(700);
check('e with the keys in the panel archives what the bundle has in the inbox, and nothing else', await page.evaluate(() => window.gmail.did.map((d) => [d.op.type, d.ids])), [['archive', [idOf(131), idOf(130)]]]);
// ("View all" is no step. An email is one while it is up: closed, it is left for Forward alone, lib/app/steps.ts.)
check('the tab is on the step of its history it was on, with that of the email ahead of it and no other', await steps(), [on, long + 1]);
await eyes.stop();

// ---- Sent ----
await open({ mails: [...many(5), mail(1)] });
const written = [5, 2];
await tab('Sent').click();
await rowsAre(written.length);
await home();
await wait(500);
check('Sent: what the user wrote in, one of them not found by the search for the label', [await list(), await tabs(), await icons()], [{ rows: 2, from: written[0], to: written[1], cursor: written[0], count: '1–2 of 2', scroll: 0 }, 'Inbox [Sent] All', '']);
await press('Shift+V');
check('⇧v: the bundle again', [(await list()).rows, await tabs()], [2, '[Inbox] Sent All']);
// (Beside an email there is no room for more than the name and what is on show.)
await open({ split: true });
const shown = () => page.evaluate(() => [...document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelectorAll('.bh-tab')].filter((b) => b.getClientRects().length).map((b) => b.textContent));
check('with no email up all three are there', await shown(), ['Inbox', 'Sent', 'All']);
await press('v');
await rowsAre(50);
await home();
await press('Enter');
await stageIs(page, 'read-split');
await wait(700);
check('beside an email only the one that is lit is', await shown(), ['All']);

// ---- names ----
for (const [label, words] of [['Big Trips/Spring & Fall', 'label:big-trips-spring-fall'], ['한글 라벨', null], ['a "b" (c)', null]]) {
  await b.keep(SETTINGS, { pinned: [label] });
  await open({ label, mails: many(6, label) });
  await asking();
  await tab('All').click();
  await rowsAre(6, 15_000).catch(() => {});
  check(`the label ${label}`, [(await list()).rows, (await list()).count, ...(words ? [await asked()] : [])], [6, '1–6 of 6', ...(words ? [[words]] : [])]);
}

// ---- the key is turned off ----
await b.keep(SETTINGS, { pinned: ['Work'] });
await b.keep('prefs', { keysOff: ['viewAll'] });
await open({ mails: many(6) });
await press('v');
await wait(300);
check('v turned off does nothing', [(await list()).rows, await tab('All').getAttribute('data-tip')], [2, 'All mail, archived too']);
await tab('All').click();
await rowsAre(6);
check('and All after the name does it still', await tabs(), 'Inbox Sent [All]');

report(b.errs);
await b.close();
