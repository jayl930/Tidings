// A bundle cleared with one key (or one click) in the new structure, as the browser shows it (Gmail's page as it was
// seen live: e2e/lib/v2.mjs), and brought back with z. With the keys in the panel e archives the bundle that is lit
// and d deletes it; the header has a button for each.
// - The panel, the header and our list are on the next bundle before the next frame is painted.
// - What the rows show, frame by frame: those of the bundle leave one after the other from the top (they fade for
//   160ms and go 32px aside for 240ms, each 28ms after the one above it), and then the rows of the next one come in
//   (they rise 8px and fade in for 260ms, 22ms apart). Each frame is held against these numbers, which are those of
//   the structure in use (lib/keys/bundleArchive.ts, lib/keys/rowOut.ts).
// - And in the pictures the browser painted: every place in the list goes out once and comes in once. No row of the
//   next bundle shows before the ones that leave are gone, and none of those comes up again.
// - e e e over three bundles, each key in the middle of the motion of the one before: each clears the one lit then.
// - z at once, and z after 2s: the whole bundle is back at once, and Gmail has all of it again.
// - e on the last row of a bundle in the list: the row leaves, the next bundle's rows come in, and an e held or
//   pressed again meanwhile changes nothing.
// - "Archive all" and "Trash all" stand where they stand in the structure in use and look the same, their words too.
//   A double click is about one bundle.
// - A user who asked for less motion sees none of it, and with going on turned off the screen stays.
// With BOXES=1 what was measured is printed.
// node e2e/v2-clear.mjs <extension dir>
import { record } from './lib/frames.mjs';
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, idOf, launch, mail, panel, report, sight, stageIs, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const rec = await record(page);
const press = (key) => page.keyboard.press(key);
const wait = (ms) => page.waitForTimeout(ms);

/** Work: 20 to 16. News: 15 to 12. Club: 11 to 9. No label: 8 and 7. (A conversation of one bundle stands in no other.) */
const LABELS = { Work: [20, 19, 18, 17, 16], News: [15, 14, 13, 12], Club: [11, 10, 9] };
const NONE = [8, 7];
const MAILS = Array.from({ length: 14 }, (_, i) => mail(20 - i, { labels: Object.keys(LABELS).filter((l) => LABELS[l].includes(20 - i)) }));
/** A black patch on every row, wide enough that one place in it stays on the patch wherever the row moves to: how dark a frame has it there is how much of the row shows. */
const PATCH = '#tidings-list tr.zA { position: relative; } #tidings-list tr.zA::after { content: ""; position: absolute; left: 60px; top: 10px; width: 80px; height: 20px; background: #000; z-index: 3; }';
/** (Gmail's notice comes up over the rows at the foot of the list.) */
const NO_NOTICE = 'div.b8 { opacity: 0 !important; }';

async function open(bundle = 'Work', zone = 'panel', { mode = '1', css = PATCH, ...setup } = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css + NO_NOTICE));
  await page.goto(GMAIL + '#inbox');
  if (mode !== '1') return;
  await stageIs(page, 'list');
  await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
  await clickBundle(page, 'label:' + bundle);
  if (zone === 'panel') await press('ArrowLeft');
  await wait(700);
}
/** What Gmail changed so far, in words. */
const did = () => page.evaluate(() => window.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => Number(id.replace('thread-f:', '')) - 1000).join(' ')}`));
const out = () => page.evaluate(() => [...window.gmail.box.values()].filter((f) => !f.inbox).map((f) => Number(f.id.replace('thread-f:', '')) - 1000).sort((p, q) => q - p));
/** The bundle on screen, everywhere it is said: the panel's lit entry (with the keys' mark, or without), the header, the rows. */
async function on() {
  const [p, h, s] = [await panel(page), await header(page), await sight(page)];
  const lit = p.rows.filter((r) => r.on);
  return [lit.map((r) => r.name + (r.cur ? '*' : '')).join(), h.name, s.rows.map((id) => Number(id.replace('thread-f:', '')) - 1000).join(' ')];
}
const NEXT = { Work: 'News', News: 'Club', Club: 'No label' };
const at = (name, mark = '*') => [name + mark, name, (LABELS[name] ?? NONE).join(' ')];

/** Every frame from now on: when it is, what the rows that leave and the rows of our list show, and which bundle the header and the panel name. */
const watch = () =>
  page.evaluate(() => {
    const seen = (window.__seen = []);
    const num = (r) => Number(/Subject (\d+)/.exec(r.textContent)?.[1]);
    const look = (r) => {
      const c = getComputedStyle(r);
      return [num(r), Number(c.opacity), parseFloat(c.translate) || 0, c.transform === 'none' ? 0 : new DOMMatrix(c.transform).m42];
    };
    const tick = () => {
      if (window.__seen !== seen) return;
      const gone = [...document.querySelectorAll('#tidings-list [aria-hidden="true"] tr.zA')];
      const ours = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
      const first = [...gone, ...ours].flatMap((r) => r.getAnimations())[0];
      seen.push({
        t: document.timeline.currentTime,
        // (Not known yet in the first frame: it is the one that is painted now.)
        from: first ? (first.startTime ?? document.timeline.currentTime) : null,
        gone: gone.map(look),
        ours: ours.map(look),
        head: document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelector('h1')?.textContent,
        lit: document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key].on .name')?.textContent,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
const seen = () => page.evaluate(() => (window.__seen ?? []).splice(0));

/** How far a curve has come after `x` of its time. */
function eased([x1, y1, x2, y2], x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const p = (t, q, r) => 3 * (1 - t) ** 2 * t * q + 3 * (1 - t) * t * t * r + t ** 3;
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const t = (low + high) / 2;
    if (p(t, x1, x2) < x) low = t;
    else high = t;
  }
  return p((low + high) / 2, y1, y2);
}
const EASE = [0.25, 0.1, 0.25, 1];
const ASIDE = [0.3, 0, 0.8, 0.15];
const IN = [0.2, 0, 0, 1];
/**
 * What is wrong with the frames of one turn: the rows `gone` leave, `step` ms apart, and the rows `into` come in after
 * them. Frames where the browser had something else to say first (the key's own) have no motion yet. `moving`: in how many something was on its way.
 */
function read(frames, gone, into, step) {
  const wrong = [];
  let moving = 0;
  const after = gone.length ? 240 + (gone.length - 1) * step : 0;
  const all = frames.filter((f) => f.from !== null);
  for (const f of all) {
    const t = f.t - f.from;
    const near = (what, got, want, by) => Math.abs(got - want) > by && wrong.push(`${Math.round(t)}ms: ${what} at ${got}, not ${want.toFixed(3)}`);
    // (A row that is out of sight is taken away, and those above it have been by then.)
    if (f.gone.map((r) => r[0]).join() !== gone.slice(gone.length - f.gone.length).join() || (t < 240 && f.gone.length !== gone.length)) wrong.push(`${Math.round(t)}ms: leaving are ${f.gone.map((r) => r[0])}`);
    if (f.ours.map((r) => r[0]).join() !== into.join()) wrong.push(`${Math.round(t)}ms: ours are ${f.ours.map((r) => r[0])}`);
    f.gone.forEach(([n, seen, x]) => {
      const i = gone.indexOf(n);
      near(`${n} shows`, seen, 1 - eased(EASE, (t - i * step) / 160), 0.03);
      near(`${n} is aside`, x, 32 * eased(ASIDE, (t - i * step) / 240), 0.8);
    });
    f.ours.forEach(([n, seen, , y], i) => {
      const come = eased(IN, (t - after - i * 22) / 260);
      near(`${n} shows`, seen, come, 0.03);
      near(`${n} is down`, y, 8 * (1 - come), 0.3);
    });
    if ([...f.gone, ...f.ours].some(([, seen]) => seen > 0.02 && seen < 0.98)) moving++;
  }
  return { wrong: wrong.slice(0, 4), moving: moving > 3 };
}
const GOOD = { wrong: [], moving: true };

/** Where the rows' patches are looked for: the list's own places, top to bottom. */
const places = () =>
  page.evaluate(() => {
    const row = document.querySelector('#tidings-list [data-tidings-row]').getBoundingClientRect();
    return { x: row.left + 116, y: row.top + 20, high: row.height, wide: innerWidth };
  });
/** How much of a row shows at each of the first `n` places in a picture, 0 to 1. */
function shows(png, p, n) {
  const k = png.width / p.wide;
  return Array.from({ length: n }, (_, i) => {
    const o = (Math.round((p.y + i * p.high) * k) * png.width + Math.round(p.x * k)) * png.channels;
    return 1 - png.data[o + 1] / 255;
  });
}
/** What is wrong with the pictures: each place first goes out (where a row stood), then comes in (where one will stand), each once. */
function painted(frames, p, before, now) {
  const wrong = [];
  const n = Math.max(before, now);
  const all = frames.map((f) => shows(f, p, n));
  for (let i = 0; i < n; i++) {
    let rises = false;
    for (let j = 1; j < all.length; j++) {
      const by = all[j][i] - all[j - 1][i];
      if (by > 0.04) rises = true;
      else if (by < -0.04 && rises) wrong.push(`place ${i + 1}, picture ${j}: ${all[j - 1][i].toFixed(2)} and then ${all[j][i].toFixed(2)}`);
    }
    // Nothing of the next bundle is there while a row still leaves.
    if (i && i < before && all.some((s, j) => j && s[0] > 0.3 && s[0] > all[j - 1][0] + 0.02 && s[i] > s[0] + 0.05)) wrong.push(`place ${i + 1} still goes while the first one comes in`);
    if (Math.abs(all.at(-1)[i] - (i < now ? 1 : 0)) > 0.02) wrong.push(`place ${i + 1} ends at ${all.at(-1)[i].toFixed(2)}`);
  }
  return wrong.slice(0, 4);
}
/** Nothing of a motion is left on the page. */
const left = () => page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-glides], #tidings-list [aria-hidden="true"] tr').length + document.getElementById('tidings-list').getAnimations({ subtree: true }).length);

/** One turn with the motion: `keys` do it. (A busy machine may paint too few frames to tell: a few goes then.) */
async function turn(what, start, keys, gone, into, step) {
  let got;
  for (let round = 0; round < 3; round++) {
    await start();
    const p = await places();
    rec.cut();
    await watch();
    await keys();
    await wait(1300);
    const frames = await seen();
    await rec.now();
    got = { ...read(frames, gone, into, step), frames, painted: painted(rec.cut(), p, gone.length, into.length) };
    if (got.moving) break;
  }
  check(`${what}: each frame is as the numbers say`, { wrong: got.wrong, moving: got.moving }, GOOD);
  check(`${what}: in the pictures every place goes out once and comes in once`, got.painted, []);
  check(`${what}: nothing is left of it`, await left(), 0);
  if (process.env.BOXES) console.log(what, got.frames.filter((f) => f.from !== null).map((f) => `${Math.round(f.t - f.from)}: ${[...f.gone, ...f.ours].map((r) => r[1].toFixed(2)).join(' ')}`).join('\n'));
  return got;
}

// ---- a whole bundle, by the key ----
for (const [key, type] of [['e', 'archive'], ['d', 'trash']]) {
  const got = await turn(`${key} in the panel`, () => open('Work'), () => press(key), LABELS.Work, LABELS.News, 28);
  // From the first frame that has anything of it the panel and the header say the next bundle.
  check(`${key}: the header and the panel are on the next bundle in the same frame`, [...new Set(got.frames.filter((f) => f.from !== null).map((f) => f.head + '/' + f.lit))], ['News/News']);
  check(`${key}: the next bundle is on screen, and the keys are in the panel`, await on(), at('News'));
  check(`${key}: Gmail did it to the whole bundle and to nothing else`, [await did(), await out()], [[`${type} ${LABELS.Work.join(' ')}`], LABELS.Work]);
}

// ---- z ----
await turn('z after 2s', async () => {
  await open('Work');
  await press('e');
  await wait(2000);
}, () => press('z'), [], LABELS.Work, 0);
check('z after 2s: the bundle is on screen again', await on(), at('Work'));
await wait(1500);
check('z after 2s: Gmail has all of it back', await out(), []);

await open('Work');
await press('e');
await wait(90);
await watch();
await press('z');
check('z at once: the bundle is on screen again', await on(), at('Work'));
await wait(1300);
{
  const frames = (await seen()).filter((f) => f.ours.length === 5 && f.from !== null);
  check('z at once: its rows come in, and nothing leaves any more', [frames.some((f) => f.gone.length), read(frames, [], LABELS.Work, 0).wrong], [false, []]);
}
await wait(3000);
check('z at once: Gmail has all of it, and nothing is left of the motion', [await out(), await left()], [[], 0]);

// ---- e e e ----
await open('Work');
rec.cut();
const places3 = await places();
const were = [];
for (const name of ['Work', 'News', 'Club']) {
  await press('e');
  were.push([name, await on()]);
  await wait(120);
}
check('e e e: each clears the bundle that is lit at that moment', were, ['Work', 'News', 'Club'].map((name) => [name, at(NEXT[name])]));
await wait(1200);
await rec.now();
check('e e e: in the end the next one stands there, and nothing is left of the motions', [shows(rec.cut().at(-1), places3, 4).map(Math.round), await left()], [[1, 1, 0, 0], 0]);
await wait(3000);
check('e e e: Gmail archived the three, each on its own', await did(), ['Work', 'News', 'Club'].map((name) => `archive ${LABELS[name].join(' ')}`));
await press('z');
await press('z');
await press('z');
check('z z z: back the way it came', await on(), at('Work'));
await wait(3000);
// (Of the two before it Gmail has no Undo any more: bringing those back by their ids is the engine's to learn. Until then it says "Couldn't undo.")
check('z z z: Gmail has the last of them back', (await out()).filter((n) => LABELS.Club.includes(n)), []);

// ---- the last row, in the list ----
const one = async () => {
  await open('Club', 'list');
  await press('e');
  await wait(600);
  await press('e');
  await wait(600);
};
await turn('e on the last row in the list', one, () => press('e'), [9], NONE, 0);
check('e on the last row: the next bundle is on screen with its first row under the cursor', [await on(), (await sight(page)).cursor], [at('No label', ''), [idOf(8)]]);
await one();
await press('e');
for (let i = 0; i < 5; i++) {
  await wait(40);
  await press('e');
}
await wait(1500);
check('e again and again right after it changes no mail nobody has seen', [await on(), await did()], [at('No label', ''), ['archive 11', 'archive 10', 'archive 9']]);
await press('e');
await wait(1000);
check('and once its rows are in sight it does', (await did()).at(-1), 'archive 8');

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
  if (mode === '0') {
    await until(page, () => document.body.classList.contains('gb-in-bundle') && !!document.querySelector('gmail-bundles-header')?.offsetWidth, null, 30_000);
    await page.locator('gmail-bundles-panel .bun[data-key="label:Work"]').click();
    await until(page, () => document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent === 'Work' && document.querySelector('gmail-bundles-header').shadowRoot.querySelectorAll('.bh-acts > button').length === 2, null, 30_000);
    await wait(1500);
  }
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
    await wait(1200);
    check(`${name}: Gmail did it to that bundle`, await did(), [`${type} ${LABELS.Work.join(' ')}`]);
  }
}

// ---- less motion, and no going on ----
await page.emulateMedia({ reducedMotion: 'reduce' });
await open('Work');
await watch();
await press('e');
await wait(400);
await press('z');
await wait(400);
check('no motion wanted: nothing ever fades or moves', (await seen()).filter((f) => f.gone.length || f.from !== null || f.ours.some((r) => r[1] !== 1)).length, 0);
check('no motion wanted: it works all the same', await on(), at('Work'));
await page.emulateMedia({ reducedMotion: 'no-preference' });

await b.keep('prefs', { autoAdvance: false });
await open('Work');
await press('e');
await wait(900);
check('with going on turned off the screen stays on the emptied bundle', [await on(), (await header(page)).fresh, await left()], [['', 'Work', ''], 'All clear', 0]);
await press('e');
await wait(1500);
check('and a second press is about nothing', await did(), [`archive ${LABELS.Work.join(' ')}`]);
await press('z');
check('z brings it back there too', await on(), at('Work'));

await rec.stop();
report(b.errs);
await b.close();
