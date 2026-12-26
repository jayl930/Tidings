// What the panel of bundles does by itself in the new structure (lib/widgets, lib/screen/around.ts), in a real browser
// with the extension loaded and the tab switched to it, Gmail's page being the stand-in of the unit tests in a real tab
// (e2e/lib/v2.mjs). (The panel as it stands, and the bundles on screen: v2-panel.mjs.)
// - what the panel does by itself, and keeps beside everything else in the settings: it folds and unfolds by
//   the backslash, by the button in its head and by the left arrow, gliding there in the time the structure in
//   use takes; p and the pin on a row pin a bundle; r reads the inbox afresh and sorts the bundles by it;
// - the buttons in its head and the pins on its rows stand where the structure in use has them, to the pixel,
//   wide and folded, and so do the menu at its foot and the sheet of keys: both are opened on the same page
//   (screenshots: panel-old.png and panel-new.png, and the same folded, with the menu and with the sheet, in
//   the folder given as the last argument);
// - its edge gives it another width as it does there: the same place, look and pointer, the panel and what is
//   beside it with the mouse at every step, between the same least and most width, and kept once at the end;
// - the name of a bundle beside its mark on the rail stands, looks and says what it does there;
// - the bundles move as there when one is pinned; one that is gone fades and one that comes in shows by the
//   motions its style sheet has for them, and no row jumps in any frame;
// - Tab reaches the buttons of the panel, Enter and the space bar press them, and Gmail does not hear of it;
// - the menu takes the keys while it is open and goes to Gmail's other views; the sheet names the keys that
//   work here.
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, panel, report, sight, stageIs, switchTab, until } from './lib/v2.mjs';
import { COLOR, keysOf, MAILS, onOf, paneling, SCREENS, SETTINGS } from './lib/paneling.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
const { entriesAre, screenIs, open, heard, press, emailIs } = paneling(b, page);

// ---- what the panel does by itself ----
await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'], colors: { kept: 'as it is' } });
await b.keep('prefs', { hideEmptyPane: true, other: 'kept' });
await open();
const wordIs = (word) => until(page, (w) => document.documentElement.getAttribute('data-tidings-panel') === w, word);
const widthIs = (w) => until(page, (want) => Math.abs(document.getElementById('tidings-panel').getBoundingClientRect().width - want) < 0.2, w);
const inPanel = (sel) => page.evaluate((s) => {
  const r = document.getElementById('tidings-panel').shadowRoot.querySelector(s).getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}, sel);
/** The widths the panel had from the moment it was asked to fold, frame by frame, until it stood. */
const glide = async (act) => {
  await page.evaluate(() => {
    const panel = document.getElementById('tidings-panel');
    window.__glide = [];
    const from = panel.getBoundingClientRect().width;
    let since = 0;
    const tick = (at) => {
      const w = panel.getBoundingClientRect().width;
      if (w !== from && !since) since = at;
      window.__glide.push([since ? at - since : 0, w]);
      if (!since || at - since < 400) requestAnimationFrame(tick);
      else window.__glided = true;
    };
    window.__glided = false;
    requestAnimationFrame(tick);
  });
  await act();
  await until(page, () => window.__glided);
  return page.evaluate(() => window.__glide);
};
const steps = await glide(() => press('\\'));
const moving = steps.filter(([, w]) => w > 64.2 && w < 263.8);
const done = steps.find(([, w]) => w <= 64.2)?.[0] ?? null;
check('the backslash folds the panel: it glides to its rail and stands there within the time it has', [moving.length >= 3, done !== null && done <= 200, steps.at(-1)[1]], [true, true, 64]);
// (The browser gives the fields back in the order of their names.)
check('it is kept, beside what else is in the settings', await b.kept('prefs'), { collapsed: true, hideEmptyPane: true, other: 'kept' });
check('the keys are with the list, and Gmail heard nothing', [(await panel(page)).focused, (await sight(page)).cursor, await heard()], [false, [idOf(11)], []]);
await page.mouse.click(...(await inPanel('.head > button:last-child')));
await wordIs('wide');
await widthIs(264);
check('the button in its head unfolds it, and the keys stay with the list', [(await b.kept('prefs')).collapsed, (await panel(page)).focused, await page.evaluate(() => document.activeElement === document.body || document.activeElement?.id !== 'tidings-panel')], [false, false, true]);
await press('j');
check('the arrows of the list go on', (await sight(page)).cursor, [idOf(4)]);
await page.mouse.click(...(await inPanel('.head > button:last-child')));
await wordIs('rail');
await press('ArrowLeft');
await wordIs('wide');
await widthIs(264);
check('the left arrow unfolds the panel it hands the keys to', [(await b.kept('prefs')).collapsed, (await panel(page)).focused], [false, true]);

// A pin: by the key, and by the mouse on a row.
await press('End');
await press('ArrowUp');
await screenIs('label:Receipts');
await press('p');
await entriesAre(['home', 'label:Work', 'label:Alpha', 'label:Receipts', 'label:Newsletters', 'nolabel']);
const p = await panel(page);
check('p pins the bundle on screen below the ones pinned before; it stays on screen, the keys with the panel', [onOf(p), p.focused, p.lines.length], [['label:Receipts'], true, 2]);
check('it is kept, beside what else is in the settings', await b.kept(SETTINGS), { colors: { kept: 'as it is' }, pinned: ['Work', 'Alpha', 'Receipts'] });
await page.mouse.move(...(await inPanel('[data-key="label:Work"] .name')));
await page.waitForTimeout(250);
check('under the mouse a row shows its pin in the place of the dot', await page.evaluate(() => {
  const row = document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Work"]');
  return ['.pin', '.new'].map((s) => getComputedStyle(row.querySelector(s)).opacity);
}), ['1', '0']);
await page.mouse.click(...(await inPanel('[data-key="label:Work"] .pin')));
await entriesAre(['home', 'label:Alpha', 'label:Receipts', 'label:Work', 'label:Newsletters', 'nolabel']);
check('a click on the pin unpins that bundle, and leaves the screen as it is', [onOf(await panel(page)), (await b.kept(SETTINGS)).pinned], [['label:Receipts'], ['Alpha', 'Receipts']]);
await press('p');
await entriesAre(['home', 'label:Alpha', 'label:Work', 'label:Newsletters', 'label:Receipts', 'nolabel']);

// The mail of a bundle goes elsewhere: it keeps its place until the user asks for the inbox to be read afresh.
// (The first time is for the places themselves: one unpinned since they were last set has none to keep.)
// (The sign of it stands in the band beside the toolbar.)
const read = () => until(page, () => !document.querySelector('#tidings-list > .tidings-band > :not(.tidings-bar)'));
await press('r');
await read();
await page.evaluate((ids) => {
  for (const id of ids) window.gmail.elsewhere(id, { type: 'archive' });
  window.gmail.retitle('Inbox (2) - someone@example.com - Gmail');
}, SCREENS['label:Newsletters'].rows.slice(0, 2));
await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Newsletters"] .c')?.textContent === '1');
check('the bundles stay in their order as their mail goes', keysOf(await panel(page)), ['home', 'label:Alpha', 'label:Work', 'label:Newsletters', 'label:Receipts', 'nolabel']);
await press('r');
await entriesAre(['home', 'label:Alpha', 'label:Work', 'label:Receipts', 'label:Newsletters', 'nolabel']);
await read();
check('r sorts them by what is in them now; the bundle on screen stays, and the keys with the panel', [onOf(await panel(page)), (await panel(page)).focused], [['label:Receipts'], true]);
check('Gmail heard none of those keys', await heard(), []);

// ---- the head and the pins, held against the structure in use on the same page ----
const shots = process.argv[4];
const furniture = (tag) => page.evaluate((name) => {
  const root = document.querySelector(name).shadowRoot;
  const box = (el) => {
    const r = el?.getBoundingClientRect();
    return r && r.width ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null;
  };
  const look = (el) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const svg = el.querySelector('svg');
    return { title: el.title, says: el.getAttribute('aria-label'), box: box(el), color: cs.color, back: cs.backgroundColor, round: cs.borderRadius, svg: box(svg), draws: [...svg.querySelectorAll('path')].map((d) => [d.getAttribute('d'), getComputedStyle(d).fill, getComputedStyle(d).stroke]) };
  };
  const row = (key) => root.querySelector(`[data-key="${key}"]`);
  return {
    head: [...root.querySelectorAll('.head > button')].filter((el) => el.offsetWidth).map(look),
    title: box(root.querySelector('.head .title')),
    // Home, where the panel begins, and the line under it. (What it counts goes by a search there, which this page has none of.)
    first: ((el) => ({ word: el.querySelector('.name')?.textContent, box: box(el), house: box(el.querySelector('svg')), name: box(el.querySelector('.name')), draws: [...el.querySelectorAll('path')].map((d) => [d.getAttribute('d'), getComputedStyle(d).fill, getComputedStyle(d).stroke]), line: box(el.nextElementSibling), looks: ['font', 'color', 'backgroundColor', 'borderRadius'].map((k) => getComputedStyle(el)[k]) }))(root.querySelector('.bun.home')),
    pinned: look(row('label:Work')?.querySelector('.pin')),
    pin: look(row('label:Newsletters')?.querySelector('.pin')),
    count: box(row('label:Work')?.querySelector('.c')),
    dot: box(row('label:Work')?.querySelector('.new')),
    list: box(root.querySelector('.list')),
    foot: box(root.querySelector('.foot')),
  };
}, tag);
/** The menu at the foot, then the sheet of keys, opened by the mouse: where they stand and what they say. */
const opened = async (tag, shot) => {
  const at = (sel, n = 0) => page.evaluate(([name, s, i]) => {
    const r = document.querySelector(name).shadowRoot.querySelectorAll(s)[i].getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, [tag, sel, n]);
  const look = (sel) => page.evaluate(([name, s]) => {
    const el = document.querySelector(name).shadowRoot.querySelector(s);
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
    const cs = getComputedStyle(el);
    const parts = [...el.querySelectorAll('.mi, .msep, svg')].map((e) => [e.textContent, box(e), getComputedStyle(e)[e.className === 'msep' ? 'backgroundColor' : 'color']]);
    return { box: box(el), back: cs.backgroundColor, round: cs.borderRadius, shadow: cs.boxShadow, parts };
  }, [tag, sel]);
  await page.mouse.click(...(await at('.foot .dots')));
  await page.waitForTimeout(300);
  const menu = await look('.menu');
  if (shot) await page.screenshot({ path: `${shot}-menu.png`, clip: { x: 56, y: 480, width: 420, height: 320 } });
  await page.mouse.click(...(await at('.mi', 4)));
  await page.waitForTimeout(300);
  const sheet = await look('.sheet');
  const words = await page.evaluate((name) => [...document.querySelector(name).shadowRoot.querySelectorAll('.sheet h2, .sheet .kr, .sheet .close')].map((e) => {
    const cs = getComputedStyle(e.querySelector('dt') ?? e);
    return [e.textContent, cs.color, cs.fontSize, Math.round(e.getBoundingClientRect().height * 10) / 10];
  }), tag);
  if (shot) await page.screenshot({ path: `${shot}-sheet.png`, clip: { x: 56, y: 380, width: 420, height: 420 } });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const shut = await page.evaluate((name) => !document.querySelector(name).shadowRoot.querySelector('.sheet, .menu'), tag);
  return { menu, sheet: { left: sheet.box[0], width: sheet.box[2], bottom: Math.round((sheet.box[1] + sheet.box[3]) * 10) / 10, back: sheet.back, round: sheet.round, shadow: sheet.shadow }, words, shut };
};
/** Where the middle of an element in a panel is, for the mouse. */
const middle = (tag, sel) => page.evaluate(([name, s]) => {
  const r = document.querySelector(name).shadowRoot.querySelector(s).getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}, [tag, sel]);
/** The edge dragged by the mouse: how it looks, and at every step how wide the panel is and where what is beside it begins. */
const dragged = async (tag, shot) => {
  const edge = () => page.evaluate((name) => {
    const el = document.querySelector(name).shadowRoot.querySelector('.resize');
    const r = el.getBoundingClientRect();
    const line = getComputedStyle(el, '::after');
    return [[r.left, r.top, r.width, r.height], el.title, getComputedStyle(el).cursor, line.width, line.backgroundColor, line.opacity];
  }, tag);
  const stands = () => page.evaluate((name) => new Promise((done) => {
    const look = () => {
      const beside = [...document.querySelectorAll('#tidings-list, div.nH.bkK')].map((e) => e.getBoundingClientRect()).find((r) => r.width);
      done([document.querySelector(name).shadowRoot.querySelector('aside').getBoundingClientRect().width, beside.left]);
    };
    // (The width follows the mouse in the next frame: this is looked at in the one after it.)
    requestAnimationFrame(() => requestAnimationFrame(look));
  }), tag);
  const [x, y] = await middle(tag, '.resize');
  const out = { still: await edge() };
  await page.mouse.move(x, y);
  await page.waitForTimeout(300);
  out.under = await edge();
  await page.mouse.down();
  out.steps = [];
  for (const by of [6, 25, 61, 60, -20, -400, -30, 500, 90]) {
    await page.mouse.move(x + by, y + 3);
    out.steps.push([by, ...(await stands())]);
  }
  if (shot) await page.screenshot({ path: `${shot}-drag.png`, clip: { x: 56, y: 56, width: 520, height: 320 } });
  await page.mouse.up();
  await page.waitForTimeout(400);
  out.end = [await stands(), (await b.kept('prefs')).width];
  return out;
};
/** The name beside a mark of the rail, with the mouse on it and off it again. */
const named = async (tag, tip, shot) => {
  const look = () => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return [el.textContent, el.getAttribute('role'), [r.left, r.top, r.width, r.height], ...['font', 'letterSpacing', 'color', 'backgroundColor', 'padding', 'borderRadius', 'boxShadow', 'zIndex', 'pointerEvents'].map((k) => cs[k])];
  }, tip);
  const out = [];
  for (const key of ['label:Work', 'label:Newsletters']) {
    await page.mouse.move(...(await middle(tag, `[data-key="${key}"]`)));
    await page.waitForTimeout(60);
    out.push(await look());
    if (shot && key === 'label:Work') await page.screenshot({ path: `${shot}-name.png`, clip: { x: 56, y: 56, width: 420, height: 320 } });
  }
  await page.mouse.move(600, 500);
  await page.waitForTimeout(60);
  out.push(await look());
  return out;
};
/** What moves in the panel, and how, right after a click on the pin of a bundle. */
const pinning = async (tag, key) => {
  const [x, y] = await middle(tag, `[data-key="${key}"]`);
  await page.mouse.move(x, y);
  await page.waitForTimeout(250);
  await page.evaluate((name) => {
    window.__moved = null;
    const list = document.querySelector(name).shadowRoot.querySelector('.list');
    const tick = () => {
      const runs = [...list.children].flatMap((el) => el.getAnimations().filter((a) => !(a instanceof CSSTransition)).map((a) => {
        const { duration, delay, easing, fill } = a.effect.getTiming();
        return [el.getAttribute('data-key') ?? 'line', a.effect.getKeyframes().map((k) => k.transform), duration, delay, easing, fill];
      }));
      if (runs.length) window.__moved = runs;
      else requestAnimationFrame(tick);
    };
    tick();
  }, tag);
  await page.mouse.click(...(await middle(tag, `[data-key="${key}"] .pin`)));
  await until(page, () => window.__moved);
  return page.evaluate(() => window.__moved);
};
/** The motions the structure in use has for a bundle that is gone and for one that comes in, by its style sheet. */
const sheets = (rail) => page.evaluate((folded) => {
  const list = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.list');
  const out = {};
  for (const word of ['leaving', 'arriving']) {
    const el = list.appendChild(document.createElement('div'));
    el.className = `bun label ${word}`;
    const run = el.getAnimations().find((a) => a instanceof CSSAnimation);
    const { duration, delay } = run.effect.getTiming();
    // (The ease is on each keyframe of an animation of a style sheet.)
    out[word] = [duration, delay, run.effect.getKeyframes()[0].easing, run.effect.getKeyframes().map((k) => k.opacity), folded];
    el.remove();
  }
  return out;
}, rail);
const looks = {};
const opens = {};
const drags = {};
const names = {};
const pinned = {};
const motions = {};
for (const [mode, tag] of [['0', 'gmail-bundles-panel'], ['1', '#tidings-panel']])
  for (const collapsed of [false, true]) {
    await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
    await b.keep('prefs', { collapsed });
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, mode);
    b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 } }));
    await page.goto(GMAIL + '#inbox');
    await until(page, ([name, folded]) => {
      const root = document.querySelector(name)?.shadowRoot;
      return root?.querySelectorAll('[data-key]').length >= 6 && root.querySelector('aside').classList.contains('rail') === folded;
    }, [tag, collapsed], 30_000);
    await page.mouse.move(600, 500);
    await page.waitForTimeout(500);
    looks[mode + (collapsed ? ' rail' : ' wide')] = await furniture(tag);
    if (shots) await page.screenshot({ path: `${shots}/panel-${mode === '1' ? 'new' : 'old'}${collapsed ? '-rail' : ''}.png`, clip: { x: 56, y: 56, width: 420, height: 320 } });
    const shot = shots && `${shots}/panel-${mode === '1' ? 'new' : 'old'}`;
    if (mode === '0') motions[collapsed ? 'rail' : 'wide'] = await sheets(collapsed);
    if (collapsed) names[mode] = await named(tag, mode === '1' ? '[data-tidings-tip]' : '[data-gb-rail-tip]', shot);
    else {
      opens[mode] = await opened(tag, shot);
      pinned[mode] = await pinning(tag, 'label:Newsletters');
      await page.waitForTimeout(400);
      drags[mode] = await dragged(tag, shot);
    }
  }
check('the edge of the panel stands and looks as in the structure in use, and the panel and what is beside it are with the mouse at every step', drags[1], drags[0]);
check('from the least width there is to the most, and the last is kept', [drags[1].steps.map(([, w]) => w), drags[1].end], [[270, 289, 325, 324, 244, 208, 234, 440, 354], [[354, 68 + 354], 354]]);
check('the name beside a mark of the rail stands, looks and says what it does in the structure in use, and is gone with the mouse', names[1], names[0]);
check('(and it was there)', names[1].map((n) => n?.[0] ?? null), ['Work · 5', 'Newsletters · 3', null]);
check('a bundle that is pinned glides to its place, and the others make room, as in the structure in use', pinned[1], pinned[0]);
check('the menu at the foot stands, looks and says what it does in the structure in use', opens[1].menu, opens[0].menu);
check('the sheet of keys stands and looks as there, and Esc closes it', [opens[1].sheet, opens[1].shut], [opens[0].sheet, opens[0].shut]);
if (process.env.WORDS) console.log(JSON.stringify([opens[0].words, opens[1].words]));
check('it says less than there, in the same words: the keys that work here', [opens[1].words.map(([w]) => w), opens[1].words.filter((w) => !opens[0].words.some((o) => JSON.stringify(o) === JSON.stringify(w)))], [
  ['Keyboard', 'Bundles panel←', 'Next, previous↑↓', 'Scroll the open emailSpace⇧Space', 'Open→', 'Collapse panel\\', 'Bundles on/off⇧\\', 'Archive bundlee', 'Trash bundled', 'View allv', 'Archive the row under the cursore', 'Delete the row under the cursord#', 'Labelsl', 'Pinp', 'Refreshr', 'Esc or ? closes'],
  [],
]);
check('the buttons in the head, the pins, the counts and the dots stand and look as in the structure in use', looks['1 wide'], looks['0 wide']);
check('and so does what is left of them on the rail', looks['1 rail'], looks['0 rail']);

// ---- the words under the bundles, held against the structure in use on the same page ----
const words = {};
/** The words that stand in the panel under `sel`: what they say, where they stand and how they look, part by part. */
const said = (tag, sel) => page.evaluate(([name, s]) => {
  const el = document.querySelector(name).shadowRoot.querySelector(s);
  return [el, ...el.children].map((e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return [e.textContent, [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10), ...['font', 'color', 'backgroundColor', 'borderRadius', 'border', 'padding', 'textAlign', 'cursor', 'animationDuration'].map((k) => cs[k])];
  });
}, [tag, sel]);
for (const [mode, tag] of [['0', 'gmail-bundles-panel'], ['1', '#tidings-panel']]) {
  await b.keep(SETTINGS, { pinned: ['Work'], showNoLabel: false });
  await b.keep('prefs', {});
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: [mail(2), mail(1)], quirks: { bySelf: 0 } }));
  const comes = async (at, sel) => {
    await page.goto('about:blank');
    // (Both structures start with the inbox as it was noted down the last time: these words are for whoever has no such note.)
    if (at === '#sent') await b.ctx.serviceWorkers()[0].evaluate((key) => chrome.storage.local.remove(key), 'inbox:' + ACCOUNT);
    await page.goto(GMAIL + at);
    await until(page, ([name, s]) => document.querySelector(name)?.shadowRoot?.querySelector(s), [tag, sel], 30_000);
    await page.mouse.move(600, 500);
    await page.waitForTimeout(600);
    if (shots) await page.screenshot({ path: `${shots}/panel-${mode === '1' ? 'new' : 'old'}-${at.slice(1)}-words.png`, clip: { x: 56, y: 56, width: 420, height: 320 } });
  };
  await comes('#inbox', '.zero');
  words[mode + ' zero'] = await said(tag, '.zero');
  if (mode === '1') await comes('#sent', '.words:not(.zero)');
  // (The structure in use keeps other notes of the inbox as well: its style sheet shows how it would say this.)
  else
    await page.evaluate(([name, [text, button]]) => {
      const zero = document.querySelector(name).shadowRoot.querySelector('.zero');
      const el = document.createElement('div');
      el.className = 'empty';
      el.append(Object.assign(document.createElement('p'), { textContent: text }), Object.assign(document.createElement('button'), { className: 'pillbtn', textContent: button }));
      zero.replaceWith(el);
    }, [tag, ['Open your inbox once so bundles can be built from it.', 'Go to Inbox']]);
  words[mode + ' unread'] = await said(tag, mode === '1' ? '.words' : '.empty');
}
check('with nothing left in any bundle the panel says so as the structure in use does', [words['1 zero'], words['1 zero'][0][0]], [words['0 zero'], '✓Inbox zeroEvery bundle is clear.']);
check("in a tab that came up on another view of Gmail's it says that the inbox has to be opened once, in the look the structure in use has for that", words['1 unread'], words['0 unread']);

// ---- a bundle that is gone, and one that comes in ----
/** What every frame shows of the list of bundles from a change on, for as long as something moves there. */
const watched = async (act, shot) => {
  await page.evaluate(() => {
    const list = document.getElementById('tidings-panel').shadowRoot.querySelector('.list');
    window.__seen = [];
    window.__runs = null;
    let still = 0;
    const tick = () => {
      const all = [...list.children].filter((el) => el.hasAttribute('data-key'));
      const runs = all.flatMap((el) => el.getAnimations().filter((a) => !(a instanceof CSSTransition)).map((a) => {
        const { duration, delay, easing } = a.effect.getTiming();
        const k = a.effect.getKeyframes();
        return [el.getAttribute('data-key'), k[0].transform ? 'glides' : 'shows', duration, delay, easing, k.map((f) => f.opacity ?? null)];
      }));
      if (runs.length) {
        window.__runs ??= runs;
        window.__seen.push(all.map((el) => [el.getAttribute('data-key'), Math.round(el.getBoundingClientRect().top * 10) / 10, Number(getComputedStyle(el).opacity)]));
      } else if (window.__runs) still++;
      if (still < 3) requestAnimationFrame(tick);
      else window.__over = true;
    };
    window.__over = false;
    requestAnimationFrame(tick);
  });
  await act();
  if (shot) {
    await until(page, () => window.__runs);
    await page.screenshot({ path: shot, clip: { x: 56, y: 56, width: 420, height: 320 } });
  }
  await until(page, () => window.__over);
  return page.evaluate(() => ({ runs: window.__runs, seen: window.__seen }));
};
const alpha = SCREENS['label:Alpha'].rows.map((id, i) => mail([9, 3][i], { labels: ['Alpha'], labelColors: { Alpha: COLOR.Alpha } }));
for (const collapsed of [false, true]) {
  await b.keep(SETTINGS, {});
  await b.keep('prefs', { collapsed });
  const all = ['home', 'label:Work', 'label:Alpha', 'label:Newsletters', 'label:Receipts', 'nolabel'];
  await open({}, all);
  // (The panel starts with the bundles as the tab before noted them down: what is new since then glides in as the inbox is read.)
  await page.waitForTimeout(600);
  const before = await panel(page);
  const top = (key) => before.rows.find((r) => r.key === key).box[1];
  const how = motions[collapsed ? 'rail' : 'wide'];
  const where = collapsed ? 'on the rail, ' : '';
  const left = await watched(() => page.evaluate((ids) => {
    for (const id of ids) window.gmail.elsewhere(id, { type: 'archive' });
    window.gmail.retitle('Inbox (3) - someone@example.com - Gmail');
  }, SCREENS['label:Alpha'].rows), shots && `${shots}/panel-new${collapsed ? '-rail' : ''}-leaving.png`);
  const below = all.slice(3);
  check(`${where}a bundle that is gone fades by the motion the structure in use has for it; the ones below wait for that, and glide`, left.runs, [
    ['label:Alpha', 'shows', ...how.leaving.slice(0, 4)],
    ...below.map((key) => [key, 'glides', 250, 200, 'cubic-bezier(0.2, 0, 0, 1)', [null, null]]),
  ]);
  /** Whether a row went from one place to the other with no step back, and began at the first. */
  const smooth = (frames, key, from, to) => {
    const tops = frames.map((f) => f.find(([k]) => k === key)?.[1]).filter((v) => v !== undefined);
    const way = Math.sign(to - from);
    return Math.abs(tops[0] - from) < 1 && tops.every((v, i) => !i || (v - tops[i - 1]) * way >= -0.1) && tops.every((v) => (v - from) * way >= -0.1 && (to - v) * way >= -0.1);
  };
  check(`${where}no row jumps on the way, and what is above stands still`, [below.map((key) => smooth(left.seen, key, top(key), top(key) - 35)), left.seen.every((f) => ['home', 'label:Work', 'label:Alpha'].every((key) => { const at = f.find(([k]) => k === key); return !at || (at[1] === top(key) || collapsed); }))], [[true, true, true], true]);
  await entriesAre(all.filter((k) => k !== 'label:Alpha'));
  const came = await watched(() => page.evaluate((mails) => {
    for (const m of mails) window.gmail.arrive(m);
    window.gmail.retitle('Inbox (4) - someone@example.com - Gmail');
  }, alpha));
  await entriesAre(['home', 'label:Work', 'label:Alpha', 'label:Newsletters', 'label:Receipts', 'nolabel']);
  check(`${where}one that comes in shows by the motion the structure in use has for it, once the others made room`, came.runs.sort((a, b) => a[1].localeCompare(b[1])), [
    ...below.map((key) => [key, 'glides', 220, 0, 'cubic-bezier(0.2, 0, 0, 1)', [null, null]]),
    ['label:Alpha', 'shows', ...how.arriving.slice(0, 4)],
  ]);
  check(`${where}no row jumps on that way either`, below.map((key) => smooth(came.seen, key, top(key) - 35, top(key))), [true, true, true]);
}

// ---- folded with the mouse on a row: one step from one look to the other ----
await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
await b.keep('prefs', {});
await open();
await page.mouse.move(...(await inPanel('[data-key="label:Newsletters"]')));
await page.waitForTimeout(300);
const colours = () => page.evaluate(() => {
  const root = document.getElementById('tidings-panel').shadowRoot;
  return [root.querySelector('aside').className, root.querySelector('aside').getAnimations({ subtree: true }).length, getComputedStyle(root.querySelector('[data-key="label:Newsletters"]')).backgroundColor];
});
const lit = await colours();
await press('\\');
const folded = await colours();
await press('\\');
check('no colour fades as the panel folds and unfolds under the mouse', [lit[2] !== 'rgba(0, 0, 0, 0)', folded, await colours()], [true, ['panel rail', 0, 'rgba(0, 0, 0, 0)'], ['panel', 0, lit[2]]]);
await page.mouse.move(600, 500);

// ---- the buttons, reached with Tab ----
const focusIs = (says) => until(page, (want) => (document.activeElement?.shadowRoot?.activeElement?.getAttribute('aria-label') ?? null) === want, says);
/** Tab, until the button that says `says` has the browser's focus. */
const tabTo = async (says) => {
  for (let i = 0; i < 40; i++) {
    if ((await page.evaluate(() => document.activeElement?.shadowRoot?.activeElement?.getAttribute('aria-label') ?? null)) === says) return;
    await press('Tab');
  }
  await focusIs(says);
};
await tabTo('Collapse panel');
if (shots) await page.screenshot({ path: `${shots}/panel-new-tab.png`, clip: { x: 56, y: 56, width: 420, height: 120 } });
await heard();
await press('Enter');
await wordIs('rail');
await press('Space');
await wordIs('wide');
check('Enter and the space bar press the button that folds the panel; nothing opens, and Gmail hears nothing', [(await sight(page)).stage, (await sight(page)).email, await heard()], ['list', null, []]);
await tabTo('More');
await heard();
await press('Enter');
await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelector('.mi.lit')?.textContent === 'Sent');
await press('ArrowDown');
await press('Escape');
await until(page, () => !document.getElementById('tidings-panel').shadowRoot.querySelector('.menu'));
await press('j');
await press('Enter');
await emailIs(idOf(4));
check("the menu opened by Enter shows where the keys are; after the next key of the list Enter opens the cursor's email", [(await sight(page)).stage, await heard()], ['read', []]);

// ---- the menu's own keys ----
await b.keep('prefs', {});
await open();
await page.mouse.click(...(await inPanel('.foot .dots')));
const litIs = (name) => until(page, (want) => (document.getElementById('tidings-panel').shadowRoot.querySelector('.mi.lit')?.textContent ?? null) === want, name);
await press('ArrowDown');
await litIs('Drafts');
await press('ArrowUp');
await litIs('Sent');
const steps0 = await page.evaluate(() => history.length);
await press('Enter');
await stageIs(page, 'native');
check('the menu goes to Gmail\'s other views, one step on in the history, and is closed; Gmail heard none of its keys', [(await sight(page)).address, (await page.evaluate(() => history.length)) - steps0, await page.evaluate(() => !!document.getElementById('tidings-panel').shadowRoot.querySelector('.menu')), await heard()], ['sent', 1, false, []]);
await page.goBack();
await stageIs(page, 'list');

report(b.errs);
await b.close();
