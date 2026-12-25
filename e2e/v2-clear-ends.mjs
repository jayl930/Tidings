// Where clearing a bundle begins and ends in the new structure, in a real browser with the extension loaded and the tab
// switched to it (the key itself, its motion and z: v2-clear.mjs).
// - From Home, where a tab starts: the left arrow takes the keys to the panel, down goes to the first bundle, e clears
//   it and the next one is lit. On Home itself e is about no bundle and does nothing. Mail of the cleared bundle that
//   Home has too stays there. z from there brings the bundle back to its place in the panel, and the screen stays.
// - After the last bundle the whole inbox comes on screen: with the mail the panel does not list, which no key has
//   touched; or empty, as Gmail's own list with what Gmail says there (what is in sight until then: v2-last-out.mjs).
// - "Archive all" and "Trash all" in the header stand where they stand in the structure in use and look the same, their
//   words too. A double click is about one bundle.
// With BOXES=1 what was measured is printed.
// node e2e/v2-clear-ends.mjs <extension dir>
import { at, clearing, LABELS, mailsOf, MAILS } from './lib/clearing.mjs';
import { COLORS, insight } from './lib/insight.mjs';
import { ACCOUNT, begun, check, idOf, inUse, launch, report, sight, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const { press, wait, load, open, did, made, out, on, entries } = clearing(b, page, COLORS);
const eyes = await insight(page);
const ids = (...ns) => ns.map(idOf);

/**
 * Every way our screen stood from now on, frame by frame: what is on show, the panel's lit entry (with the keys' mark), the
 * header, the rows. How it stands at the call is the first of them: a key pressed right after it can be done with before
 * the next frame is.
 */
const watch = () =>
  page.evaluate(() => {
    const seen = (window.__ways = []);
    const tick = () => {
      if (window.__ways !== seen) return;
      const lit = document.getElementById('tidings-panel')?.shadowRoot?.querySelector('[data-key].on');
      const now = [
        document.documentElement.getAttribute('data-tidings-stage'),
        lit ? lit.querySelector('.name').textContent + (lit.classList.contains('cur') ? '*' : '') : '',
        document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null,
        [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => Number(r.getAttribute('data-tidings-row').slice(9)) - 1000).join(' '),
      ];
      if (JSON.stringify(seen.at(-1)) !== JSON.stringify(now)) seen.push(now);
      requestAnimationFrame(tick);
    };
    tick();
  });
const ways = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(window.__ways)))));

// ---- from Home ----
// (19 is Work's, 14 is of News. The tab starts on Home with the two.)
await load({ mails: MAILS.map((m) => (ids(19, 14).includes(m.id) ? { ...m, starred: true } : m)) });
await until(page, (want) => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row')).join() === want, ids(19, 14).join());
await begun(page);
await press('ArrowLeft');
await watch();
await press('e');
await press('d');
await wait(300);
check('e and d with Home lit are about no bundle', [await on(), await did()], [['Home*', 'Home', '19 14'], []]);
await press('ArrowDown');
await wait(300);
await press('e');
check('down from Home and e: the first bundle is cleared, the next one is on screen, and the keys stay in the panel', await on(), at('News'));
await wait(300);
check('and it was so from one frame to the next', await ways(), [['list', ...['Home*', 'Home', '19 14']], ['list', ...at('Work')], ['list', ...at('News')]]);
await made(1);
check('Gmail did it to that bundle and to nothing else', await did(), [`archive ${LABELS.Work.join(' ')}`]);
check('the panel does not list it any more', await entries(), 'Home 2, News 4, Club 3, No label 2');
await press('ArrowUp');
check('up is Home again: the mail of the bundle that Home has too is still there', await on(), ['Home*', 'Home', '19 14']);
await press('z');
await wait(300);
check('z on Home: the bundle is back at its place in the panel, and the screen stays', [await on(), await entries()], [['Home*', 'Home', '19 14'], 'Home 2, Work 5, News 4, Club 3, No label 2']);
await made(2);
check('z on Home: Gmail has all of it back', [await out(), await did()], [[], [`archive ${LABELS.Work.join(' ')}`, `inbox ${LABELS.Work.join(' ')}`]]);

// ---- the last bundle, with mail left that the panel does not list ----
await b.keep('settings:' + ACCOUNT, { showNoLabel: false });
await open('Club', 'panel', { mails: mailsOf([...LABELS.Club, 8, 7]) });
await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelectorAll('[data-key]').length === 2);
await begun(page);
await eyes.seen();
await watch();
await press('e');
check('the last bundle, with mail left that has no label: the whole inbox is on screen with it, and no entry is lit', [await on(), await entries()], [['', 'Inbox', '8 7'], 'Home']);
await made(1);
check('no frame has anything of Gmail\'s own in it', await eyes.seen(), ['our rows']);
check('Gmail archived the bundle, and nothing of what is left', [await did(), await ways()], [[`archive ${LABELS.Club.join(' ')}`], [['list', ...at('Club')], ['list', '', 'Inbox', '8 7']]]);
await press('e');
await press('d');
await wait(1200);
check('e and d with the whole inbox on screen and the keys in the panel are about no bundle', [await did(), (await sight(page)).rows], [[`archive ${LABELS.Club.join(' ')}`], ids(8, 7)]);
await press('z');
check('z: the bundle is on screen again', [await on(), await entries()], [at('Club'), 'Home, Club 3']);
await made(2);
check('z: Gmail has all of it back', await out(), []);
await b.keep('settings:' + ACCOUNT, {});

// ---- the last bundle, and nothing left ----
await open('Club', 'panel', { mails: mailsOf(LABELS.Club) });
await begun(page);
await press('e');
await made(1);
check('the last bundle, and nothing left: Gmail archived it', await did(), [`archive ${LABELS.Club.join(' ')}`]);
check('and says itself that there is nothing, with Home alone in the panel', [await page.evaluate(() => document.querySelector('div[role="main"] td.TC')?.textContent), (await sight(page)).stage, await entries()], ['No new mail!', 'native', 'Home']);

// ---- the header's buttons ----
/** The two buttons as they stand and look; with the mouse on one of them its words too. */
const buttons = (host) =>
  page.evaluate((host) => {
    const root = document.querySelector(host).shadowRoot;
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map(Math.round);
    };
    return [...root.querySelectorAll('.bh-acts > button')].map((e) => {
      const [c, tip] = [getComputedStyle(e), getComputedStyle(e, '::after')];
      const pick = (s, names) => Object.fromEntries(names.map((n) => [n, s.getPropertyValue(n)]));
      return {
        name: e.getAttribute('aria-label'),
        box: box(e),
        drawing: [box(e.querySelector('svg')), e.querySelector('path').getAttribute('d')],
        look: pick(c, ['color', 'background-color', 'border-radius', 'cursor', 'transition-duration', 'transition-timing-function']),
        words: tip.content === 'none' ? null : pick(tip, ['content', 'color', 'background-color', 'font-size', 'font-weight', 'line-height', 'padding-left', 'padding-top', 'border-radius', 'top', 'width', 'height', 'animation-duration', 'animation-delay', 'transform']),
      };
    });
  }, host);
const looks = {};
for (const mode of ['0', '1']) {
  const host = mode === '1' ? '#tidings-list > .tidings-head' : 'gmail-bundles-header';
  await open('Work', 'list', { mode, css: '' });
  if (mode === '0') await inUse(page, 'Work');
  await page.mouse.move(400, 700);
  await wait(300);
  looks[mode] = [await buttons(host)];
  for (const i of [0, 1]) {
    const [x, y, w, h] = looks[mode][0][i].box;
    await page.mouse.move(x + w / 2, y + h / 2);
    await wait(700);
    looks[mode].push(await buttons(host));
  }
}
if (process.env.BOXES) console.log(JSON.stringify(looks, null, 1));
check('the buttons stand and look as in the structure in use, at rest and with the mouse on each', looks['1'], looks['0']);
check('there are two of them', looks['1'][0].map((x) => x.name), ['Archive all', 'Trash all']);

for (const [name, type] of [['Archive all', 'archive'], ['Trash all', 'trash']]) {
  for (const zone of ['panel', 'list']) {
    await open('Work', zone);
    const button = page.locator(`#tidings-list > .tidings-head button[aria-label="${name}"]`);
    const kept = await button.elementHandle();
    const focus = await page.evaluate(() => document.activeElement?.tagName);
    await button.dblclick();
    check(`${name}, a double click with the keys in the ${zone}: the one bundle, and the keys stay there`, await on(), at('News', zone === 'panel' ? '*' : ''));
    check(`${name}: the button is the same one, and has not taken the focus`, [await kept.evaluate((e) => e.isConnected && e.matches(':hover')), await page.evaluate(() => document.activeElement?.tagName)], [true, focus]);
    await made(1);
    check(`${name}: Gmail did it to that bundle`, await did(), [`${type} ${LABELS.Work.join(' ')}`]);
  }
}

await eyes.stop();
report(b.errs);
await b.close();
