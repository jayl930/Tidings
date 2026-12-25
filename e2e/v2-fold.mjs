// An email opened beside the list folds the panel of bundles, and closed again unfolds it: how the page glides
// over (lib/engine/glide.ts), in the new structure and in the one in use, on the same page in the same window
// (Gmail's page as it was seen live: e2e/lib/v2.mjs).
// Everything the page sets off for it is halted in the frame it begins in, and then looked at moment by moment, at
// the same moments in both: so nothing here goes by how fast the machine is.
// - The panel, the list, the header over it, the email and its buttons show at the same place at every moment, to the
//   pixel, and as much of the email.
// - In the picture of every moment the panel's colour goes on up to the list while that glides left: no gap beside the
//   panel, and nothing of the panel over the list. Closed again, the list comes out from under the panel.
// - The text of the email is laid out once: it has one width, from the first moment on.
// - The rows go with the page, frame by frame, from where they stood to where they stand, and the opened one stays
//   where it is.
// - Nothing glides from email to email, with the panel folded by hand (but the rows), with a panel that is not to fold
//   for an email, and for a user who asked for less motion.
// - Closed in the middle of it, the page turns round where it shows. (The structure in use jumps to the far end first:
//   not compared.)
// Not compared with the structure in use: how the rows glide. There that hangs on Gmail's own keys and on rows that
// change their shape in Gmail's list, and the page here has neither. Its numbers are in lib/screen/glide.test.ts.
// node e2e/v2-fold.mjs <extension dir> <the old stand-in page> <out dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodePng } from './lib/frames.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const out = process.argv[4] ?? '.';
mkdirSync(out, { recursive: true });
const b = await launch(ext);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1275, height: 800 });
const LONG = 'A subject with enough words in it that it goes on for more than one line in any window we look at here';
const MAILS = Array.from({ length: 30 }, (_, i) => mail(30 - i, { unread: false, labels: ['Work'], subject: i % 2 ? 'Short ' + i : LONG }));
const press = (key) => page.keyboard.press(key);
/** Something that has to be so, and what is said when it is not. */
const holds = (what, ok, said = 'no') => check(what, ok ? 'so' : said, 'so');
const rest = (ms = 900) => page.waitForTimeout(ms);

/** The tab in one of the two structures ('0': the one in use), on the bundle of a label. */
async function open(mode) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 } }));
  await page.goto(GMAIL + '#inbox');
  if (mode === '1') await toInbox(page);
  else await until(page, () => document.body.classList.contains('gb-in-bundle') && !!document.querySelector('gmail-bundles-header')?.offsetWidth, null, 30_000);
  await rest(1200);
  // (The whole inbox is no bundle in the structure in use.)
  await page.evaluate(() => {
    const root = (document.getElementById('tidings-panel') ?? document.querySelector('gmail-bundles-panel')).shadowRoot;
    [...root.querySelectorAll('.bun')].find((x) => /Work/.test(x.textContent + x.title)).click();
  });
  await rest(mode === '1' ? 900 : 2500);
  await page.mouse.move(1270, 790);
  // Gmail's own u, by which the structure in use closes an email: the page here has none of Gmail's keys.
  if (mode === '0') await page.evaluate(() => addEventListener('keydown', (e) => void (e.keyCode === 85 && (location.hash = 'inbox'))));
}

/**
 * From here on every glide of a part of the page that a script sets off is halted where it begins (no transition, and
 * nothing tied to a scroll). Not the rows': who moves them goes by the clock, and they are only counted.
 */
const halt = () =>
  page.evaluate(() => {
    window.__halted = [];
    window.__rows = new Set();
    window.__widths = new Set();
    window.__halt = true;
    const look = () => {
      if (!window.__halt) return;
      for (const a of document.getAnimations()) {
        const el = a.effect.target;
        if (window.__halted.includes(a) || a.timeline !== document.timeline || a.constructor.name !== 'Animation' || !el.closest('#tidings-list, #tidings-divide, #tidings-pane, div.nH.bkK')) continue;
        // (Gmail's notice and the like only fade.)
        const how = a.effect.getKeyframes().flatMap((k) => Object.keys(k));
        if (!how.includes('transform') && !how.includes('translate')) continue;
        if (el.closest('[data-tidings-row]')) {
          window.__rows.add(a);
          continue;
        }
        a.pause();
        window.__halted.push(a);
      }
      const text = [...document.querySelectorAll('div[role=main]:not([id]) .a3s')].find((e) => e.offsetWidth);
      if (text) window.__widths.add(text.offsetWidth);
      requestAnimationFrame(look);
    };
    look();
  });
const halted = () => page.evaluate(() => window.__halted.filter((a) => a.playState === 'paused').length);
/** All of it goes on to its end, and nothing is halted any more. */
const release = async () => {
  await page.evaluate(() => {
    window.__halt = false;
    for (const a of window.__halted) if (a.playState === 'paused') a.finish();
  });
  await rest(500);
};
/** The page `t` ms into it. */
const sight = (mode, t) =>
  page.evaluate(
    ([mode, t]) => {
      for (const a of window.__halted ?? []) if (a.playState === 'paused') a.currentTime = t;
      const old = mode === '0';
      const shown = (s) => [...document.querySelectorAll(s)].find((e) => e.getBoundingClientRect().width > 0) ?? null;
      const main = 'div[role=main]:not([id])';
      const px = (el) => {
        const r = el?.getBoundingClientRect();
        return r?.width ? [r.left, r.width].map((v) => Math.round(v * 10) / 10) : null;
      };
      const panel = old ? document.querySelector('.gmail-bundles-slot') : document.getElementById('tidings-panel');
      const reading = old || document.documentElement.getAttribute('data-tidings-stage') === 'read-split';
      const email = reading ? shown(old ? `${main} .Nu.S3` : 'div.bkK div.Tm') : null;
      const button = email ? shown(`div.aeH .T-I[title=Archive], ${main} .G-atb .T-I[title=Archive]`) : null;
      const much = (el, up) => (el ? Math.round(+getComputedStyle(up ? el.closest(up) : el).opacity * 100) / 100 : null);
      const r = panel.getBoundingClientRect();
      return {
        panel: px(panel),
        list: px(shown(old ? `${main} .Nu.tf` : '#tidings-list')),
        header: px(shown(old ? '.gmail-bundles-header-slot' : '#tidings-list > .tidings-head')),
        email: px(email),
        text: email && px(shown(`${main} .a3s`)),
        button: px(button),
        seen: [much(email), much(button, old ? '.G-Ni' : '.aeH')],
        front: getComputedStyle(panel).zIndex,
        edge: [r.left, r.right, r.top, r.bottom],
        // (Down in the panel, where it has no bundles.)
        plain: [Math.round(r.left) + 20, Math.round(r.bottom) - 40],
      };
    },
    [mode, t],
  );
/** Two sights of the same moment: what shows somewhere else in the one than in the other. */
const differs = (one, other, names) =>
  names.filter((n) => {
    const [x, y] = [one[n], other[n]];
    if (!x || !y) return x !== y;
    return x.some((v, i) => Math.abs((v ?? -1) - (y[i] ?? -1)) > (n === 'seen' ? 0.02 : 1));
  });

/** The picture of the page at this moment: which pixels from `x1` to `x2`, all the way down, have another colour than the one at a place given (where the panel has nothing in it), or than white. */
async function painted(name) {
  const png = await page.screenshot();
  writeFileSync(path.join(out, `v2-fold-${name}.png`), png);
  const { width, channels, data } = decodePng(png);
  const pixel = (x, y) => [...data.subarray((y * width + x) * channels, (y * width + x) * channels + 3)];
  return (x1, x2, y1, y2, like) => {
    const bad = [];
    const colour = like ? pixel(...like) : [255, 255, 255];
    for (let y = Math.ceil(y1); y < y2; y += 7)
      for (let x = Math.ceil(x1); x < x2; x++) if (pixel(x, y).some((v, k) => Math.abs(v - colour[k]) > 1)) bad.push(`${x},${y}: ${pixel(x, y)} and not ${colour}`);
    return bad;
  };
}

const MOMENTS = [0, 20, 40, 60, 80, 100, 130, 160, 199, 220, 259];
/** Row `n` of the list is opened: by its key, and by a click in the structure in use (the keys it hands to Gmail do nothing here). */
const openRow = (mode, n) =>
  mode === '1' ? press('ArrowRight') : page.evaluate((n) => [...document.querySelectorAll('div[role="main"]:not([id]) tr.zA')].filter((r) => r.offsetWidth)[n].querySelector('.bog').click(), n);
const glides = (page_, ms = 4000) => until(page_, () => window.__halted.some((a) => a.playState === 'paused'), null, ms).then(() => true, () => false);

const seen = {};
for (const mode of ['0', '1']) {
  const name = mode === '0' ? 'in use' : 'new';
  await b.keep('prefs', {});
  await open(mode);
  for (let i = 0; i < 2; i++) await press('ArrowDown');
  await rest(400);
  const before = await sight(mode, 0);
  seen[mode] = {};

  await halt();
  await openRow(mode, 2);
  holds(`${name}: an email opened beside the list sets the page off`, await glides(page), 'nothing began within 4s');
  await rest(150);
  const opening = (seen[mode].opening = []);
  for (const t of MOMENTS) {
    const s = await sight(mode, t);
    opening.push(s);
    if (mode === '0' || ![0, 60, 130, 199].includes(t)) continue;
    // Beside the panel its colour goes on to where the list shows.
    const at = await painted(`open-${t}`);
    const gap = at(s.edge[1] - 1, Math.floor(s.list[0]), s.edge[2] + 20, s.edge[3] - 20, s.plain);
    holds(`new: ${t}ms in, no gap between the panel and the list`, !gap.length, `${gap.length} pixels of another colour, the first at ${gap[0]}`);
    // (The first 8px of our list have no row in them: they are as white as its card.)
    const over = at(s.list[0] + 2, s.list[0] + 7, s.edge[2] + 20, s.edge[3] - 20, null);
    holds(`new: ${t}ms in, nothing of the panel lies over the list`, !over.length, `${over.length} pixels of another colour, the first at ${over[0]}`);
  }
  await release();
  const widths = await page.evaluate(() => [...window.__widths]);
  holds(`${name}: the text of the email has one width from the first moment on`, widths.length === 1, `${widths}`);
  const open_ = (seen[mode].open = await sight(mode, 0));

  await halt();
  // (By a click: a step by the keys has a motion of its own, v2-read-next.mjs.)
  if (mode === '1') await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-row]')[3].querySelector('.bog').click());
  else await openRow(mode, 3);
  await rest(1500);
  holds(`${name}: nothing of the page glides from email to email`, (await halted()) === 0);
  await release();

  await halt();
  await press('ArrowLeft');
  holds(`${name}: the email closed sets it off again`, await glides(page), 'nothing began within 4s');
  await rest(150);
  const closing = (seen[mode].closing = []);
  for (const t of MOMENTS.filter((t) => t < 200)) {
    const s = await sight(mode, t);
    closing.push(s);
    if (mode === '0' || ![0, 60, 130].includes(t)) continue;
    const at = await painted(`close-${t}`);
    const front = at(s.edge[1] - 3, s.edge[1] - 1, s.edge[2] + 20, s.edge[3] - 20, s.plain);
    holds(`new: ${t}ms into closing, the panel is whole and in front`, !front.length, `${front.length} pixels of another colour, the first at ${front[0]}`);
    holds(`new: ${t}ms into closing, the list comes out from under it with no gap`, s.list[0] <= s.edge[1] + 0.5 && s.list[0] + s.list[1] > s.edge[1], JSON.stringify([s.edge, s.list]));
  }
  await release();
  const after = (seen[mode].closed = await sight(mode, 0));
  holds(`${name}: at rest again the page is as it was`, !!before && !differs(before, after, ['panel', 'list']).length, JSON.stringify([before, after]));
  holds(`${name}: and nothing of the glide is left on it`, after.front === 'auto' && open_.front === 'auto', `${open_.front}, ${after.front}`);

  if (mode === '0') continue;

  // Closed again while it is on its way.
  await halt();
  await openRow(mode, 2);
  await glides(page);
  await rest(100);
  const half = await sight(mode, 60);
  await press('ArrowLeft');
  await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'list', null, 4000).catch(() => {});
  await rest(150);
  const turned = await sight(mode, 0);
  holds('new: closed in the middle of it, the page turns round where it shows', Math.abs(turned.list[0] - half.list[0]) <= 3 && half.list[0] > 140 && half.list[0] < 320, `${half.list[0]}, then ${turned.list[0]}`);
  await release();

  // The rows, as they show in every frame, each by how much of its way is left: as much as of the list's own.
  for (const [act, key] of [['opened', 'ArrowRight'], ['closed', 'ArrowLeft']]) {
    await page.evaluate(() => {
      window.__shots = [];
      window.__shoot = true;
      const look = () => {
        if (!window.__shoot) return;
        const list = document.getElementById('tidings-list');
        const rows = [...list.querySelectorAll('[data-tidings-row]')].slice(0, 9);
        window.__shots.push({ left: list.getBoundingClientRect().left, tops: rows.map((r) => r.getBoundingClientRect().top), high: rows[0].offsetHeight, on: rows.findIndex((r) => r.classList.contains('btb')) });
        requestAnimationFrame(look);
      };
      look();
    });
    await press(key);
    await rest(1800);
    const shots = await page.evaluate(() => ((window.__shoot = false), window.__shots));
    const [from, to] = [shots[0], shots.at(-1)];
    const moved = shots.filter((x) => x.high === to.high);
    // (All but the way the list itself went are taken from the first frame the rows have their new shape in.)
    const way = act === 'opened' ? 200 : -200;
    const off = moved.flatMap((x, n) => x.tops.map((y, i) => Math.abs(y - (to.tops[i] + ((from.tops[i] - to.tops[i]) * (x.left - to.left)) / way))).map((d, i) => [d, n, i])).filter(([d]) => d > 4);
    holds(`new: ${act}, the rows are in every frame as far on their way as the list is`, from.high !== to.high && !off.length, `${off.length} times apart, first ${off[0]}; ${from.tops} to ${to.tops}`);
    holds(`new: ${act}, the row of the email stays where it is`, to.on > 0 && moved.every((x) => Math.abs(x.tops[to.on] - from.tops[to.on]) <= 1), `row ${to.on}: ${moved.map((x) => Math.round(x.tops[to.on]))}`);
    holds(`new: ${act}, no frame has the rows in their new shape where they stand while the list is still on its way`, !moved.some((x) => Math.abs(x.left - to.left) > 60 && Math.abs(x.tops[5] - to.tops[5]) < 10), 'they jumped');
  }

  // Where nothing of the page is to glide. (The rows are none of the page's own parts.)
  const still = async (what, rows) => {
    const parts = () => page.evaluate(() => [...window.__halted.map(() => 'the page'), ...(window.__rows.size ? ['a row'] : [])]);
    for (const [act, key] of [['opened', 'ArrowRight'], ['closed', 'ArrowLeft']]) {
      await halt();
      await press(key);
      await rest(1500);
      const moved = [...new Set(await parts())];
      holds(`new: ${what}: ${act}, ${rows ? 'the rows glide and nothing else' : 'nothing glides'}`, JSON.stringify(moved) === JSON.stringify(rows ? ['a row'] : []), `${moved}`);
      await release();
    }
  };
  await press('\\');
  await rest();
  await still('folded by hand before', true);
  await press('\\');
  await rest();
  await b.keep('prefs', { autoCollapse: false });
  await rest(500);
  await still('with a panel that does not fold for an email', false);
  await b.keep('prefs', {});
  await rest(400);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await still('for a user who asked for less motion', false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

// The two beside each other.
const ALL = ['panel', 'list', 'email', 'text', 'button', 'seen'];
MOMENTS.forEach((t, i) => {
  const [one, other] = [seen['0'].opening[i], seen['1'].opening[i]];
  const apart = one && other ? differs(one, other, [...ALL, 'header']) : ['one of them is not there'];
  holds(`${t}ms into opening an email both show the same`, !apart.length, apart.map((n) => `${n}: ${one?.[n]} in use, ${other?.[n]} in the new one`).join('; '));
});
MOMENTS.filter((t) => t < 200).forEach((t, i) => {
  const [one, other] = [seen['0'].closing[i], seen['1'].closing[i]];
  const apart = one && other ? differs(one, other, ['panel', 'list']) : ['one of them is not there'];
  holds(`${t}ms into closing it both show the same`, !apart.length && one.front === other.front, apart.map((n) => `${n}: ${one?.[n]} in use, ${other?.[n]} in the new one`).join('; '));
});
await b.close();
report(b.errs);
