// The most ordinary five minutes with the new structure, in one of Gmail's layouts (e2e/v2-ordinary.mjs and
// e2e/v2-ordinary-split.mjs, which say what is looked at): the steps, and how each of them is read.
import { filmed } from './failing.mjs';
import { record } from './frames.mjs';
import { COLORS, partsIn } from './insight.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, until } from './v2.mjs';

// Two bundles, two conversations with no label, and Home: one with a star, one that is important and in no bundle.
const LABEL = { 10: 'Work', 9: 'Work', 8: 'Receipts', 7: 'Work', 6: 'Receipts', 5: 'Work', 3: 'Receipts', 2: 'Work' };
const NUMBERS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const MAILS = NUMBERS.map((n) => mail(n, { unread: n % 4 === 1, starred: n === 4, important: n === 1, labels: LABEL[n] ? [LABEL[n]] : [] }));
const HOME = [4, 1];
const WORK = [10, 9, 7, 5, 2];
const RECEIPTS = [8, 6, 3];

// Each part of the page in a colour of its own (insight.mjs), the panel too, and on each row a patch that says which row
// it is, and by its blue whether the cursor is on it. (The rows have the card's colour behind them while they get higher:
// here that is the reader's.) Gmail's notice comes up over the rows when it likes: not painted.
const PANEL = [120, 60, 20];
const [ROW, CURSOR] = [200, 100];
const patch = (n, blue) => `rgb(${n * 12}, ${255 - n * 12}, ${blue})`;
const CSS = `${COLORS}
#tidings-panel { background: rgb(${PANEL}) !important; }
#tidings-list#tidings-list#tidings-list tr.zA { background-color: #ffff00 !important; }
div.b8 { opacity: 0 !important; }
${NUMBERS.map((n) => `[data-tidings-row="${idOf(n)}"] td.yX::after { content: ""; position: absolute; left: 110px; top: 4px; width: 20px; height: 10px; background: ${patch(n, ROW)}; }
[data-tidings-row="${idOf(n)}"].btb td.yX::after { background: ${patch(n, CURSOR)}; }`).join('\n')}`;

/** The parts of the page from left to right, as the lines across a picture meet them. */
const PARTS = [
  ['panel', (r, g, b) => r === PANEL[0] && g === PANEL[1] && b === PANEL[2]],
  ['list', (r, g, b) => r === 255 && g === 255 && b === 0],
  ['reader', (r, g, b) => (r === 255 && g === 0 && b === 255) || (r === 64 && g === 255 && b === 64)],
];
/**
 * What a picture has in it: which parts, in words (insight.mjs); lines across it that meet a part twice, or in another
 * order than they stand in (one lies over another there); the rows of ours from the top, each with its place; the row the
 * cursor is on; and whether the panel shows the keys' mark.
 */
function readFrame(png) {
  const k = png.width / 1280;
  const at = (x, y) => (Math.round(y * k) * png.width + Math.round(x * k)) * png.channels;
  const over = [];
  for (let y = 76; y < 780; y += 11) {
    const met = [];
    let run = 0;
    let last = null;
    for (let x = 0; x < 1280; x++) {
      const i = at(x, y);
      const part = PARTS.find(([, is]) => is(png.data[i], png.data[i + 1], png.data[i + 2]))?.[0] ?? null;
      run = part === last ? run + 1 : 1;
      last = part;
      if (part && run === 4 && met.at(-1) !== part) met.push(part);
    }
    if (met.some((p, i) => i && PARTS.findIndex(([n]) => n === p) <= PARTS.findIndex(([n]) => n === met[i - 1]))) over.push(`${met.join(', ')} at ${y}`);
  }
  // (The patches: 20px wide, 10px high. Every fifth pixel across meets each of them, and the first line of one is its top.)
  const rows = new Map();
  let cursor = null;
  let keys = 0;
  for (let y = 64; y < 799; y++)
    for (let x = 60; x < 1280; x += 5) {
      const i = at(x, y);
      const [r, g, b] = [png.data[i], png.data[i + 1], png.data[i + 2]];
      // (Red, and also where the panel's row is just coming back and shows through a little.)
      if (r > 150 && g < 40 && b < 40) keys++;
      if ((b !== ROW && b !== CURSOR) || r % 12 || r + g !== 255 || !r || r > 120) continue;
      if (!rows.has(r / 12)) rows.set(r / 12, y);
      if (b === CURSOR) cursor = r / 12;
    }
  return { has: partsIn(png), over, rows: [...rows].sort((p, q) => p[1] - q[1]), cursor, keys: keys > 20 };
}

/** The steepest part of the way of our motions, which all follow one curve, cubic-bezier(.2, 0, 0, 1), in 160ms or more: how much of it can be made in `ms`. */
const mostIn = (() => {
  const curve = Array.from({ length: 2001 }, (_, i) => i / 2000).map((s) => [0.6 * s * (1 - s) ** 2 + s ** 3, 3 * (1 - s) * s ** 2 + s ** 3]);
  const y = (x) => (x >= 1 ? 1 : (curve.find(([at]) => at >= x) ?? [1, 1])[1]);
  return (ms) => Math.max(...Array.from({ length: 101 }, (_, i) => y(i / 100 + ms / 160) - y(i / 100)));
})();

export async function ordinary(split) {
  const how = split ? 'split' : 'alone';
  const b = await launch(process.argv[2]);
  const page = await b.ctx.newPage();
  const press = (key) => page.keyboard.press(key);
  const film = await record(page);

  /**
   * From here on the page writes down, in every frame it makes, where its parts and the rows of ours show: [the time on
   * its clock, how wide the panel is, where our list begins and ends, where the reader begins, the rows by their number,
   * whether the cursor's row is wholly in sight in the list].
   */
  const watch = () =>
    page.evaluate(() => {
      window.__places = [];
      const tick = () => {
        const box = (el) => {
          const r = el?.getBoundingClientRect();
          return r && r.width ? r : null;
        };
        const list = box(document.getElementById('tidings-list'));
        const card = box(document.querySelector('div.nH.bkK > div.nH'));
        const rows = list ? [...document.querySelectorAll('#tidings-list [data-tidings-row]')] : [];
        const area = box(document.querySelector('#tidings-list .tf'));
        const cursor = box(rows.find((r) => r.classList.contains('btb')));
        window.__places.push([
          document.timeline.currentTime,
          { 'the panel ends': box(document.getElementById('tidings-panel'))?.right ?? null, 'our list begins': list?.left ?? null, 'our list ends': list?.right ?? null, 'the reader begins': card?.left ?? null },
          Object.fromEntries(rows.map((r) => ['row ' + (Number(r.getAttribute('data-tidings-row').slice(9)) - 1000), r.getBoundingClientRect().top])),
          cursor && area ? cursor.top >= area.top - 1 && cursor.bottom <= area.bottom + 1 : null,
        ]);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      // (The panel is a world of its own: what is put on its rows from out here does not reach them.)
      const style = document.createElement('style');
      style.textContent = '.focused .bun.cur { background: rgb(200, 0, 0) !important; transition: none !important; }';
      document.getElementById('tidings-panel').shadowRoot.append(style);
    });
  /** The page stands: nothing of ours is on its way, and Gmail had time to answer. */
  const rest = async () => {
    await page.waitForTimeout(500);
    await until(page, () => !document.getAnimations().some((a) => a.playState === 'running' && a.timeline === document.timeline && a.effect.getComputedTiming().iterations !== Infinity));
  };
  const look = () =>
    page.evaluate(() => {
      const num = (r) => Number(r.getAttribute('data-tidings-row').slice(9)) - 1000;
      const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
      const panel = document.getElementById('tidings-panel');
      return {
        stage: document.documentElement.getAttribute('data-tidings-stage'),
        panel: document.documentElement.getAttribute('data-tidings-panel'),
        screen: document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null,
        rows: rows.map(num),
        cursor: rows.filter((r) => r.classList.contains('btb')).map(num)[0] ?? null,
        keys: panel.shadowRoot.querySelector('.focused .cur')?.getAttribute('data-key') ?? null,
        email: window.gmail.opened === null ? null : Number(window.gmail.opened.slice(9)) - 1000,
      };
    });

  /**
   * One step of the user's, and all that was painted from before it until the page stands again. `now`: how the page
   * stands then. `dim`: the label picker stood over the page meanwhile, with a shade on all of it: the pictures are read
   * for the parts only. `anew`: our list shows another screen after it, so its rows stand elsewhere at once. Where an
   * email folds the panel or unfolds it, the panel and our list have their new widths at once, and what shows of that is
   * a glide of the whole page (v2-fold.mjs): then only where our list begins is told by its box.
   */
  let stood = { rows: [] };
  async function step(what, act, now, { dim = false, anew = false } = {}) {
    await page.evaluate(() => void window.__places.splice(0, window.__places.length - 1));
    await film.now();
    film.cut();
    await act();
    await until(page, (id) => window.gmail.opened === id, now.email ? idOf(now.email) : null);
    await stageIs(page, now.stage);
    await rest();
    await film.now();
    const frames = film.cut();
    const places = await page.evaluate(() => window.__places);
    const is = await look();
    check(`${how}, ${what}: how the page stands then`, is, { ...is, ...now });

    const wrong = [];
    const odd = [];
    const flaw = (i, words) => {
      if (wrong.length < 6) wrong.push(`${words} (frame ${i} of ${frames.length})`);
      if (odd.length < 4 && odd.at(-1)?.[0] !== `frame ${i}`) odd.push([`frame ${i}`, frames[i].file]);
    };
    const lists = [stood.rows, now.rows ?? is.rows].map((l) => l.join(' '));
    // A row that comes back fades in, and the cursor with it: it is looked for from the frame on that has it in full.
    let shown = !is.cursor || stood.rows.includes(is.cursor);
    /** The rows of a frame are some of a list's, in its order. */
    const from = (rows, list) => {
      const all = list.split(' ');
      const at = rows.map(([n]) => all.indexOf(String(n)));
      return at.every((v, i) => v >= 0 && (!i || v > at[i - 1]));
    };
    frames.forEach((png, i) => {
      const f = readFrame(png);
      // (The first email beside our list comes in from the right when the page has set off: until then the reader is empty.)
      if (!/^(an email|our rows|an email and our rows|our rows and Gmail's empty card)$/.test(f.has)) flaw(i, `in sight: ${f.has}`);
      if (dim) return;
      if (f.over.length) flaw(i, `one part lies over another: ${f.over[0]}`);
      const rows = f.has.includes('our rows') ? f.rows : [];
      if (rows.length && !lists.some((l) => from(rows, l))) flaw(i, `the rows are ${rows.map(([n]) => n).join(' ')}, neither those before nor those after`);
      const close = rows.find(([, y], j) => j && y - rows[j - 1][1] < 38);
      if (close) flaw(i, `row ${close[0]} lies on the one above it`);
      shown ||= f.cursor === is.cursor;
      if (shown && rows.length && f.cursor === null && !f.keys) flaw(i, 'neither a row nor the panel shows where the keys are');
    });
    if (!dim && !shown) wrong.push('the row the cursor is on never came in');
    filmed(wrong, odd);
    check(`${how}, ${what}: every frame has our list or an email, whole and one beside the other, and the cursor`, [frames.length > 0, wrong], [true, []]);

    // Every part, and every row of a list that goes on, moves as fast as its motion says and no faster: a place it comes to
    // in one go is a jump, however few frames the machine made of it.
    const jumps = [];
    const folds = (is.stage === 'read-split') !== (stood.stage === 'read-split');
    places.forEach(([t, parts, rows, sees], i) => {
      if (sees === false) jumps.push(`the cursor's row is not wholly in sight at ${Math.round(t - places[0][0])} ms`);
      if (!i) return;
      const [t0, parts0, rows0] = places[i - 1];
      for (const [name, at] of Object.entries({ ...parts, ...(anew ? {} : rows) })) {
        const was = { ...parts0, ...rows0 }[name];
        if (was === null || was === undefined || at === null || Math.abs(at - was) <= 2) continue;
        if (folds && / ends$/.test(name)) continue;
        // (All of the way it makes in this step, which is what its motion spreads over the time.)
        const all = places.flatMap(([, p, r]) => ({ ...p, ...r })[name] ?? []);
        const most = (Math.max(...all) - Math.min(...all)) * mostIn(t - t0) + 2;
        if (Math.abs(at - was) > most) jumps.push(`${name}: from ${Math.round(was)} to ${Math.round(at)} within ${Math.round(t - t0)} ms`);
      }
    });
    check(`${how}, ${what}: nothing jumps, and the cursor stays in sight`, jumps.slice(0, 6), []);
    stood = is;
    if (process.env.STEPS) console.log(`${what}: ${frames.length} frames, ${places.length} looks, ${JSON.stringify(is)}`);
  }

  // ---- the first frame of a tab ----
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split }, CSS));
  film.cut();
  await page.goto(GMAIL + '#inbox');
  await stageIs(page, 'list', 30_000);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, HOME.length);
  await rest();
  await film.now();
  const first = film.cut();
  const seen = first.map((png) => partsIn(png));
  const up = seen.findIndex((s) => s === 'our rows');
  // (Until our list is there the page is empty: Gmail's card, or nothing yet.)
  const strange = seen.flatMap((s, i) => ((i < up || up < 0 ? /^(nothing|Gmail's empty card)$/ : /^our rows$/).test(s) ? [] : [i]));
  check(`${how}, a tab on Home: an empty page, then our list, which stays, and never anything of Gmail's`, [up >= 0, filmed(strange.map((i) => seen[i]), strange.slice(0, 4).map((i) => [`frame ${i}`, first[i].file]))], [true, []]);
  await watch();
  stood = await look();
  check(`${how}, a tab on Home: how the page stands`, stood, { stage: 'list', panel: 'wide', screen: 'Home', rows: HOME, cursor: HOME[0], keys: null, email: null });

  // ---- the steps ----
  const reads = split ? { stage: 'read-split', panel: 'rail' } : { stage: 'read', panel: 'wide' };
  const lists = { stage: 'list', panel: 'wide', email: null };
  await step('← into the panel', () => press('ArrowLeft'), { ...lists, screen: 'Home', keys: 'home' });
  await step('↓ to the first bundle', () => press('ArrowDown'), { ...lists, screen: 'Work', rows: WORK, keys: 'label:Work' }, { anew: true });
  await step('→ into its list', () => press('ArrowRight'), { ...lists, rows: WORK, cursor: 10, keys: null });
  await step('Enter, the first email', () => press('Enter'), { ...reads, rows: WORK, cursor: 10, email: 10 });
  await step('j, the second', () => press('j'), { ...reads, cursor: 9, email: 9 });
  await step('j, the third', () => press('j'), { ...reads, cursor: 7, email: 7 });
  await step('Esc, back to the list', () => press('Escape'), { ...lists, rows: WORK, cursor: 7 });
  await step('e on the row', () => press('e'), { ...lists, rows: [10, 9, 5, 2], cursor: 5 });
  await step('Enter, the next one', () => press('Enter'), { ...reads, rows: [10, 9, 5, 2], cursor: 5, email: 5 });
  await step('e with it open', () => press('e'), split ? { ...reads, rows: [10, 9, 2], cursor: 2, email: 2 } : { ...lists, rows: [10, 9, 2], cursor: 2 });
  // (Beside our list the next email is being read by then, and stays.)
  await step('z', () => press('z'), split ? { ...reads, rows: [10, 9, 5, 2], cursor: 2, email: 2 } : { ...lists, rows: [10, 9, 5, 2], cursor: 5 });
  if (split) await step('Esc', () => press('Escape'), { ...lists, cursor: 2 });
  await step('← and ↓, the next bundle', async () => {
    await press('ArrowLeft');
    await press('ArrowDown');
  }, { ...lists, screen: 'Receipts', rows: RECEIPTS, keys: 'label:Receipts' }, { anew: true });
  // (It was the last one with a label: the next bundle is the mail without any.)
  await step('e on the whole bundle', () => press('e'), { ...lists, screen: 'No label', rows: [4, 1], keys: 'nolabel' }, { anew: true });
  await step('z, the bundle is back', () => press('z'), { ...lists, screen: 'Receipts', rows: RECEIPTS, keys: 'label:Receipts' }, { anew: true });
  await step('→ into its list', () => press('ArrowRight'), { ...lists, cursor: 8, keys: null });
  await step('l, and a label for the row', async () => {
    await press('l');
    await page.keyboard.type('Work');
    await press('Enter');
    await until(page, (id) => window.gmail.box.get(id).labels.includes('Work'), idOf(8));
    await press('Escape');
  }, { ...lists, screen: 'Receipts', rows: RECEIPTS, cursor: 8 }, { dim: true });
  await step('\\, the panel folds', () => press('\\'), { ...lists, panel: 'rail' });
  await step('\\, and unfolds', () => press('\\'), { ...lists, panel: 'wide' });

  await film.stop();
  report(b.errs);
  await b.close();
}
