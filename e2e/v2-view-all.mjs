// "View all" of a pinned bundle in the new structure, in a real browser with the extension loaded and the tab switched
// to it, on Gmail's page as it was seen live (e2e/lib/v2.mjs). The label has 130 conversations, two of them in the inbox,
// and Gmail has 50 on a page. (What the structure in use does there: e2e/view-all.mjs.)
// - The icon in the header stands and looks as in the structure in use, at rest, with the mouse on it and lit, and its
//   words are the same.
// - v shows all of the label's mail, and v again the bundle. What is known of it stands there from the first frame, no frame
//   is without rows, and none has anything of Gmail's own in it while Gmail is on its search behind our list.
// - The next page comes in as the wheel or the keys near the end of what is there, below it: nothing in sight moves. The
//   toolbar counts as Gmail does. None is asked for that the user does not come near.
// - An archived email opens from it, and u leads back to the same place of the list.
// - Archive all and Trash all are not there meanwhile. e with the keys in the panel is about the bundle's own mail.
// - The tab's history is no longer than before, and Gmail stands on its inbox in the end.
// - A label whose name has a space, a slash, quotes or other letters in it.
// - The option that turns the key off.
// node e2e/v2-view-all.mjs <extension dir> <the old stand-in page> <out dir>
import { COLORS, insight } from './lib/insight.mjs';
import { ACCOUNT, begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, idOf, launch, mail, panel, report, resting, sight, stageIs, switchTab, until } from './lib/v2.mjs';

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

/** Gmail's page in the tab, which is switched to `mode`, with the bundle of the label on screen. */
async function open({ mode = '1', label = 'Work', css = '', ...setup } = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MANY, page: 50, quirks: { bySelf: 0 }, ...setup }, css + 'div.b8 { opacity: 0 !important; }'));
  await page.goto(GMAIL + '#inbox');
  if (mode !== '1') return;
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
const all = (name = 'View all') => page.locator(`#tidings-list > .tidings-head button[aria-label="${name}"]`);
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

// ---- the icon, beside the one of the structure in use ----
const look = (host) =>
  page.evaluate((host) => {
    const e = [...document.querySelector(host).shadowRoot.querySelectorAll('.bh-acts > button')].at(-1);
    // (Its place is that in the header: on the stand-in the page of the structure in use is scrolled by the height of the top bar once its list is long.)
    const from = e.getRootNode().querySelector('section').getBoundingClientRect();
    const box = (x) => {
      const r = x.getBoundingClientRect();
      return [r.right - from.right, r.top - from.top, r.width, r.height].map(Math.round);
    };
    const pick = (s, names) => Object.fromEntries(names.map((n) => [n, s.getPropertyValue(n)]));
    const tip = getComputedStyle(e, '::after');
    return {
      name: e.getAttribute('aria-label'),
      box: box(e),
      drawing: [box(e.querySelector('svg')), e.querySelector('path').getAttribute('d')],
      look: pick(getComputedStyle(e), ['color', 'background-color', 'border-radius', 'cursor']),
      words: tip.content === 'none' ? null : pick(tip, ['content', 'color', 'background-color', 'font-size', 'font-weight', 'right', 'top', 'width', 'height', 'animation-delay', 'transform']),
      says: e.getRootNode().querySelector('.bh-new')?.textContent ?? null,
    };
  }, host);
const looks = {};
for (const mode of ['0', '1']) {
  const host = mode === '1' ? '#tidings-list > .tidings-head' : 'gmail-bundles-header';
  await open({ mode });
  if (mode === '0') {
    // (`inUse` of lib/v2.mjs waits for the two buttons of a bundle that is not pinned.)
    await until(page, () => document.body.classList.contains('gb-in-bundle') && !!document.querySelector('gmail-bundles-header')?.offsetWidth, null, 30_000);
    await page.locator('gmail-bundles-panel .bun[data-key="label:Work"]').click();
    await until(page, () => document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelectorAll('.bh-acts > button').length === 3, null, 30_000);
    await wait(1500);
  }
  const steps = (looks[mode] = []);
  const at = await page.locator(`${host} .bh-acts > button`).last().boundingBox();
  const [away, over] = [() => page.mouse.move(400, 700), () => page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)];
  await away();
  await wait(300);
  steps.push(await look(host));
  await over();
  await wait(700);
  steps.push(await look(host));
  await page.mouse.down();
  await page.mouse.up();
  await until(page, (h) => document.querySelector(h)?.shadowRoot?.querySelectorAll('.bh-acts > button').length === 1, host, 30_000);
  await wait(mode === '0' ? 2500 : 700);
  steps.push(await look(host));
  await away();
  await wait(300);
  steps.push(await look(host));
}
if (process.env.BOXES) console.log(JSON.stringify(looks, null, 1));
for (const [i, when] of ['at rest', 'with the mouse on it', 'lit, with the mouse on it', 'lit'].entries()) check(`the icon, ${when}: it stands, looks and says what it does in the structure in use`, looks['1'][i], looks['0'][i]);

// ---- v ----
await open({ css: COLORS });
/** The step of its history the tab is on, and how many there are. */
const steps = () => page.evaluate(() => [navigation.currentEntry.index, history.length]);
const [on, long] = await steps();
await asking();
check('the bundle', [await list(), await icons(), await lit()], [{ rows: 2, from: 131, to: 130, cursor: 131, count: '1–2 of 2', scroll: 0 }, 'Archive all, Trash all, View all', 'Work 2']);
const eyes = await insight(page);
await eyes.seen();
await press('v');
const first = await list();
check('v: what is known of it stands there at once, with nothing said of how many there are', [first, await icons(), (await header(page)).fresh, await lit()], [{ rows: 2, from: 131, to: 130, cursor: 131, count: null, scroll: 0 }, 'Inbox only', 'All mail', 'Work 2']);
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
check('u: the list is back where it was, with the cursor on it', [(await list()).cursor, (await list()).scroll, (await list()).rows, (await header(page)).fresh], [numberOf(at[0]), at[1], 100, 'All mail']);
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
check('v again: the bundle', [(await list()).rows, await icons(), (await header(page)).fresh], [2, 'Archive all, Trash all, View all', '2 new']);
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

// ---- names ----
for (const [label, words] of [['Big Trips/Spring & Fall', 'label:big-trips-spring-fall'], ['한글 라벨', null], ['a "b" (c)', null]]) {
  await b.keep(SETTINGS, { pinned: [label] });
  await open({ label, mails: many(6, label) });
  await asking();
  await all().click();
  await rowsAre(6, 15_000).catch(() => {});
  check(`the label ${label}`, [(await list()).rows, (await list()).count, ...(words ? [await asked()] : [])], [6, '1–6 of 6', ...(words ? [[words]] : [])]);
}

// ---- the key is turned off ----
await b.keep(SETTINGS, { pinned: ['Work'] });
await b.keep('prefs', { keysOff: ['viewAll'] });
await open({ mails: many(6) });
await press('v');
await wait(300);
check('v turned off does nothing', [(await list()).rows, await all().getAttribute('data-tip')], [2, 'View all']);
await all().click();
await rowsAre(6);
check('and the icon does it still', await all('Inbox only').getAttribute('data-tip'), 'Back to inbox mail');

report(b.errs);
await b.close();
