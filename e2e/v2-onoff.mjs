// Bundles switched off and on in the new structure, a theme picked in Gmail, and Meet on show: what comes and goes
// with the tab open. The structure in use is the approved look, so the same is done in both, on the same page
// (e2e/lib/v2.mjs), and compared:
// - the button in Gmail's top bar: where it stands, and every pixel of it, on and off, with the mouse on it, in a
//   light and in a dark theme;
// - what the browser is asked to animate when bundles go and come: what moves, from where to where, for how long
//   and by which curve;
// - the frames of it: enough of them, none held up, and nothing jumps where the panel comes or goes.
// Off, the page is compared with a tab that runs nothing of ours: every box of Gmail's is where it is there. Such a
// tab stays plain through a reload, from its first frame, with the button in the first frame of Gmail's bar.
// Tabs of both structures follow each other's switch.
// A theme picked with the tab open is on everything of ours in the frame it is on Gmail's page, with the colours
// Gmail has names for in our list too. Meet has the page to itself, and our list is back as it was left.
import { boxes, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';
import { decodePng } from './lib/frames.mjs';

const b = await launch(process.argv[2]);
const MAILS = Array.from({ length: 40 }, (_, i) => mail(40 - i, { unread: false, labels: i % 3 ? [] : ['Work'] }));
/**
 * Gmail's own icons in its top bar are grey, and so is the icon of the button of the structure in use there while bundles
 * are on, whatever its own sheet says: 68,71,70 (live 2026-12-25, in the light theme). That a rule like this one of
 * Gmail's does it is a guess. In the dark theme nobody has looked yet.
 */
const ICONS = 'header svg { color: #444746; }';
/** Gmail's dark theme, as far as anything of ours goes by it: the card with what is on it, the text, a colour of Gmail's own by its name. */
const DARK = 'header svg { color: inherit !important; } body, header { background: #111 !important; } div.bkK > div.nH, div[role="main"] { background: rgb(32, 33, 36) !important; color: rgb(232, 234, 237); } div.nH.bkK { --gm3-sys-color-surface-container: rgb(30, 31, 32); }';
const NAME = '--gm3-sys-color-surface-container';

/** A tab in one structure ('0' the one in use, '1' the new one, 'none' neither), Gmail's list up. `css`: more rules of Gmail's. */
async function open(mode, { page, hash = '#inbox', css = '' } = {}) {
  page ??= await b.ctx.newPage();
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 } }, ICONS + css));
  await page.goto(GMAIL + hash);
  await until(page, () => !!window.gmail?.onShow);
  return page;
}
const BUTTON = { 0: '.gbt-onoff', 1: '#tidings-onoff' };
const pressed = (page, mode, on) => until(page, ([s, on]) => document.querySelector(s)?.getAttribute('aria-pressed') === String(on), [BUTTON[mode], on]);
/** Everything of ours is there. */
const here = (page, mode) => until(page, (mode) => (mode === '1' ? /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? '') && !!document.getElementById('tidings-panel')?.offsetWidth : !!document.querySelector('gmail-bundles-panel')?.offsetWidth && document.documentElement.hasAttribute('data-gb-ready')), mode, 30_000);
const gone = (page, mode) => until(page, (mode) => (mode === '1' ? !document.documentElement.hasAttribute('data-tidings-stage') && !document.getElementById('tidings-list') : !document.querySelector('gmail-bundles-panel')), mode);
/** What of ours is on the page, but for the button. */
const traces = (page) =>
  page.evaluate(() => {
    const out = [...document.querySelectorAll('[id^="tidings-"]')].filter((e) => e.id !== 'tidings-onoff').map((e) => e.id);
    for (const e of document.querySelectorAll('*')) for (const a of e.attributes) if (a.name.startsWith('data-tidings')) out.push(a.name);
    return [...out, ...(document.documentElement.getAttribute('style') ? ['a style on the root'] : []), ...(document.querySelector('div.nH.bkK').getAttribute('style') ? ["a style on Gmail's column"] : [])];
  });

/**
 * What stands on the page in every frame for `ms`, as it is painted (read after the page was laid out), from just
 * before `act` (run in the page, handed `arg`), and everything the browser animated meanwhile.
 */
const film = (page, ms, act, arg) =>
  page.evaluate(
    ([ms, act, arg]) =>
      new Promise((done) => {
        const frames = [];
        const moves = new Set();
        const probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
        document.documentElement.append(probe);
        const t0 = performance.now();
        const px = (v) => Math.round(v * 10) / 10;
        const seen = new ResizeObserver(() => {
          const panel = [...document.querySelectorAll('.gmail-bundles-slot, #tidings-panel')].find((e) => e.offsetWidth && e.closest('.aqk'));
          const column = document.querySelector('div.nH.bkK');
          const host = document.getElementById('tidings-list');
          const list = host?.offsetWidth ? host : column;
          const meet = document.querySelector('.meet');
          const main = document.querySelector('div[role="main"]');
          frames.push({
            t: Math.round(performance.now() - t0),
            panel: panel ? px(panel.getBoundingClientRect().width) : null,
            left: px(list.getBoundingClientRect().left),
            right: px(list.getBoundingClientRect().right),
            stage: document.documentElement.getAttribute('data-tidings-stage'),
            // Gmail's own list can be seen.
            gmails: !!main && column.offsetWidth > 0 && getComputedStyle(column).visibility !== 'hidden' && !!main.querySelector('tr.zA'),
            // (Behind our list Gmail's column has no width, and nothing in it is painted.)
            meet: !!meet?.offsetWidth && column.offsetWidth > 0 && getComputedStyle(column).visibility !== 'hidden',
            support: !!document.querySelector('.gb_v.bGJ'),
            button: !!document.querySelector('#tidings-onoff, .gbt-onoff')?.offsetWidth,
            card: getComputedStyle(document.querySelector('div.bkK > div.nH')).backgroundColor,
            ours: host ? getComputedStyle(host).backgroundColor : null,
          });
          for (const run of document.getAnimations()) {
            const el = run.effect?.target;
            const inOurs = el?.matches?.('#tidings-panel, #tidings-list, .gmail-bundles-slot, div.nH.bkK, div[role="main"]') || el?.closest?.('.gmail-bundles-slot');
            if (!inOurs) continue;
            const { duration, easing: whole } = run.effect.getTiming();
            const keys = run.effect.getKeyframes();
            const what = ['flexBasis', 'width', 'opacity', 'transform'].find((k) => keys.some((f) => f[k] !== undefined));
            if (what) moves.add(`${what} ${keys[0][what]} > ${keys.at(-1)[what]} in ${duration}, ${keys[0].easing === 'linear' ? whole : keys[0].easing}`);
          }
        });
        seen.observe(probe);
        let n = 0;
        const loop = () => {
          probe.style.width = 1 + (++n % 2) + 'px';
          if (n === 3) new Function('arg', act)(arg);
          if (performance.now() - t0 < ms) return requestAnimationFrame(loop);
          seen.disconnect();
          probe.remove();
          done({ frames, moves: [...moves].sort() });
        };
        requestAnimationFrame(loop);
      }),
    [ms, act, arg],
  );
/** The part of a film in which `by` changes: how many frames, the longest of them, and how it stood at its two ends. */
function motion(frames, by) {
  const v = frames.map((f) => f[by]);
  const first = v.findIndex((x, i) => i > 0 && x !== v[i - 1]);
  const last = v.length - 1 - [...v].reverse().findIndex((x, i, all) => i > 0 && x !== all[i - 1]) + 1;
  if (first < 0) return { count: 0, longest: 0, from: v[0], to: v.at(-1), ms: 0 };
  let longest = 0;
  for (let i = first; i <= last && i < frames.length; i++) longest = Math.max(longest, frames[i].t - frames[i - 1].t);
  return { count: last - first + 1, longest, from: v[0], to: v.at(-1), ms: frames[Math.min(last, frames.length - 1)].t - frames[first].t, steps: v.slice(first - 1, last + 1) };
}
const smooth = (what, m) => {
  console.log(`     ${what}: ${m.count} frames, ${m.ms} ms, the longest ${m.longest} ms`);
  check(`${what}: it moves in enough frames, and none is held up`, [m.count >= 6, m.longest <= 60], [true, true]);
};
const shot = async (page, sel) => {
  const at = await page.locator(sel).boundingBox();
  return { at: [at.x, at.y, at.width, at.height], png: decodePng(await page.screenshot({ clip: { x: at.x - 6, y: at.y - 6, width: at.width + 12, height: at.height + 12 } })) };
};
/** Where two pictures differ: how many pixels, and the first of them with its colour in either. */
function differ(p, q) {
  if (p.width !== q.width || p.height !== q.height || p.channels !== q.channels) return 'another size';
  const n = p.channels;
  const at = [];
  for (let i = 0; i < p.data.length; i += n) if (p.data.compare(q.data, i, i + n, i, i + n)) at.push(i);
  const [i] = at;
  return at.length ? `${at.length} of ${p.data.length / n} pixels, first ${(i / n) % p.width},${Math.floor(i / n / p.width)}: ${[...p.data.subarray(i, i + n)]} for ${[...q.data.subarray(i, i + n)]}` : 'nowhere';
}

// ---- the button, and what moves, in both structures ----
const seen = {};
const page = await open('0');
for (const mode of ['0', '1']) {
  if (mode === '1') await open('1', { page });
  const s = (seen[mode] = { looks: {} });
  const sel = BUTTON[mode];
  await here(page, mode);
  await pressed(page, mode, true);
  await page.waitForTimeout(700);
  // (With the mouse on it first: so the button was painted anew right before either picture. Until it is, the browser may
  // smooth its round edge a shade differently, going by what was painted around it when the tab was opened.)
  const looks = async (name) => {
    await page.hover(sel);
    await page.waitForTimeout(250);
    s.looks[name + ', the mouse on it'] = await shot(page, sel);
    await page.mouse.move(600, 500);
    await page.waitForTimeout(250);
    s.looks[name] = await shot(page, sel);
  };
  s.before = await page.evaluate((sel) => document.querySelector(sel).nextElementSibling?.querySelector('[aria-label="Support"]') !== null, sel);
  s.words = [await page.getAttribute(sel, 'aria-label'), await page.getAttribute(sel, 'data-tooltip')];
  await looks('on');
  s.off = await film(page, 900, 'document.querySelector(arg).click()', sel);
  await gone(page, mode);
  await looks('off');
  s.words.push(await page.getAttribute(sel, 'aria-label'), await page.getAttribute(sel, 'data-tooltip'));
  s.on = await film(page, 1100, 'document.querySelector(arg).click()', sel);
  await here(page, mode);
  // (The structure in use looks at the theme every second and a half.)
  await page.evaluate((css) => window.gmail.theme(css), DARK);
  await page.waitForTimeout(mode === '0' ? 1700 : 100);
  await looks('on, dark');
  await page.keyboard.press('Shift+Backslash');
  await gone(page, mode);
  await looks('off, dark');
  await page.keyboard.press('Shift+Backslash');
  await here(page, mode);
  await page.waitForTimeout(500);
}
check('the button is before Support, and says the same in both', [seen[1].before, seen[1].words], [true, seen[0].words]);
for (const [name, was] of Object.entries(seen[0].looks)) {
  const is = seen[1].looks[name];
  check(`the button, ${name}: it stands where it does in the structure in use`, is.at, was.at);
  check(`the button, ${name}: it differs from that one`, differ(is.png, was.png), 'nowhere');
}
check('off: the browser is asked for the same motion as in the structure in use', seen[1].off.moves, seen[0].off.moves);
check('on: the same', seen[1].on.moves, seen[0].on.moves);
if (process.env.MOVES) console.log(seen[0].off.moves, seen[1].off.moves, seen[0].on.moves, seen[1].on.moves);
for (const mode of ['0', '1']) {
  const name = mode === '1' ? 'the new structure' : 'the structure in use';
  const { off, on } = seen[mode];
  const out = motion(off.frames, 'left');
  smooth(`${name}, off`, out);
  // Where the panel goes, what was beside it is where Gmail has it.
  const edge = off.frames.findIndex((f, i) => i > 0 && f.panel === null && off.frames[i - 1].panel !== null);
  check(`${name}, off: nothing jumps where the panel goes`, edge > 0 && Math.abs(off.frames[edge].left - off.frames[edge - 1].left) <= 2, true);
  check(`${name}, off: from beside the panel to where Gmail has it`, [out.from, out.to], [332, 84]);
  const come = motion(on.frames, 'left');
  smooth(`${name}, on`, come);
  const there = on.frames.findIndex((f) => f.panel !== null);
  check(`${name}, on: the panel is at its full width from its first frame`, [...new Set(on.frames.slice(there).map((f) => f.panel))], [264]);
  check(`${name}, on: nothing jumps where it comes`, Math.abs(on.frames[there].left - on.frames[there - 1].left) <= 2, true);
  check(`${name}, on: from where Gmail has it to beside the panel`, [come.from, come.to], [84, 332]);
}
check('off: our list stays until the panel is gone, and Gmail\'s own is there in the next frame: none is empty', [...new Set(seen[1].off.frames.map((f) => (f.stage === null ? (f.gmails ? "Gmail's" : 'nothing') : f.stage)))], ['list', "Gmail's"]);
check('on: Gmail\'s list stays until ours stands there', [...new Set(seen[1].on.frames.map((f) => (/^list/.test(f.stage ?? '') ? 'ours' : f.gmails ? "Gmail's" : 'nothing')))], ["Gmail's", 'ours']);

// ---- off, the page is Gmail's as it is without us ----
await page.keyboard.press('Shift+Backslash');
await gone(page, '1');
await page.waitForTimeout(300);
check('off: nothing of ours is on the page but the button', await traces(page), []);
check('off: Gmail is on its inbox', await page.evaluate(() => [location.hash, window.gmail.onShow]), ['#inbox', 'home']);
const plain = await open('none');
await plain.waitForTimeout(300);
await plain.evaluate((css) => window.gmail.theme(css), DARK);
check("off: every box of Gmail's is where it is without us", await boxes(page), await boxes(plain));
const before = await page.evaluate(() => window.gmail.presses);
for (const k of ['j', 'e', 'ArrowLeft', 'Backslash']) await page.keyboard.press(k);
await page.waitForTimeout(300);
check('off: no key does anything of ours', [await traces(page), await page.evaluate(() => window.gmail.presses)], [[], before]);

// ---- a tab loaded while they are off ----
// (In a tab behind another one the browser draws a frame a second.)
await page.bringToFront();
await page.evaluate(() => sessionStorage.setItem('film', '1'));
await page.addInitScript(() => {
  if (!sessionStorage.getItem('film')) return;
  window.__first = [];
  const look = () => {
    const column = document.querySelector('div.nH.bkK');
    if (document.querySelector('.gb_v.bGJ')) window.__bar = (window.__bar ?? 0) + 1;
    if (window.__bar || column) window.__first.push([column ? getComputedStyle(column).visibility : null, document.documentElement.hasAttribute('data-tidings-stage'), !document.querySelector('.gb_v.bGJ') || !!document.getElementById('tidings-onoff')?.offsetWidth, document.getElementById('tidings-onoff')?.getAttribute('data-theme') ?? null]);
    if (!(window.__bar > 20)) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
await page.reload();
await until(page, () => window.__bar > 20);
const first = await page.evaluate(() => window.__first);
check("loaded while off: Gmail's column can be seen in every frame, and nothing of ours is there", [...new Set(first.map((f) => `${f[0]} ${f[1]}`))], ['visible false']);
check("the button is there in the first frame of Gmail's bar", first.every((f) => f[2]), true);
check('and has the theme Gmail had last, until Gmail shows another', first.find((f) => f[3])?.[3], 'dark');
await page.waitForTimeout(300);
check('and nothing comes later', await traces(page), []);
await page.evaluate(() => sessionStorage.removeItem('film'));

// ---- tabs of one browser ----
const old = await open('0');
// (Its first script draws the button, and its second one, a while later, hears the clicks on it.)
await until(old, () => document.querySelector('.gbt-onoff')?.hasAttribute('data-gb-boot') === false, null, 30_000);
await pressed(old, '0', false);
await old.waitForTimeout(100);
await old.click('.gbt-onoff');
await here(page, '1');
await pressed(page, '1', true);
await page.click('#tidings-onoff');
await pressed(old, '0', false);
await gone(page, '1');
check('a tab of the structure in use and one of the new follow each other', [await traces(page), await old.getAttribute('.gbt-onoff', 'aria-pressed')], [[], 'false']);
await old.close();
await plain.close();
await page.bringToFront();
for (let i = 0; i < 4; i++) await page.click('#tidings-onoff', { delay: 0 });
await page.waitForTimeout(700);
check('four quick clicks: off, as before, and nothing left behind', [await traces(page), await page.getAttribute('#tidings-onoff', 'aria-pressed')], [[], 'false']);
for (let i = 0; i < 3; i++) await page.click('#tidings-onoff', { delay: 0 });
await here(page, '1');
await page.waitForTimeout(500);
check('three more: on, with one of everything', await page.evaluate(() => ['tidings-panel', 'tidings-list', 'tidings-onoff'].map((id) => document.querySelectorAll('#' + id).length)), [1, 1, 1]);

// ---- a theme picked with the tab open ----
await toInbox(page);
await page.keyboard.press('l');
await until(page, () => !!document.getElementById('tidings-picker'));
const themes = () =>
  page.evaluate((name) => {
    const theme = (e) => e?.getAttribute('data-theme');
    const list = document.getElementById('tidings-list');
    return [document.documentElement.getAttribute('data-tidings-theme') ?? 'light', theme(document.getElementById('tidings-panel')), theme(list.querySelector('.tidings-head')), theme(document.getElementById('tidings-picker')), theme(document.getElementById('tidings-onoff')), getComputedStyle(list.querySelector('[data-tidings-row]')).getPropertyValue(name)];
  }, NAME);
check('light', await themes(), ['light', 'light', 'light', 'light', 'light', '']);
const turned = await film(page, 500, 'window.gmail.theme(arg)', DARK);
check('dark: the card of our list has the colour of Gmail\'s in every frame', turned.frames.filter((f) => f.card !== f.ours), []);
check('and Gmail did turn dark', [turned.frames[0].card, turned.frames.at(-1).card], ['rgb(255, 255, 255)', 'rgb(32, 33, 36)']);
check('dark: on everything of ours, with the colours Gmail has names for', await themes(), ['dark', 'dark', 'dark', 'dark', 'dark', 'rgb(30, 31, 32)']);
await page.evaluate(() => window.gmail.theme(''));
await page.waitForTimeout(60);
check('and light again', await themes(), ['light', 'light', 'light', 'light', 'light', '']);
await page.keyboard.press('Escape');
await until(page, () => !document.getElementById('tidings-picker'));

// ---- Meet ----
await page.evaluate(() => (document.querySelector('#tidings-list .tf').scrollTop = 300));
await page.waitForTimeout(100);
const was = await boxes(page);
const down = await page.evaluate(() => document.querySelector('#tidings-list .tf').scrollTop);
const away = await film(page, 700, 'window.gmail.visit(arg)', 'calls');
const word = (f) => (f.meet ? (f.stage || f.panel !== null ? 'Meet and ours' : 'Meet') : f.stage === 'list' ? 'ours' : f.gmails ? "Gmail's list" : 'nothing');
check('Meet: our list stays until Meet is there, and then nothing of ours is', [...new Set(away.frames.map(word))], ['ours', 'Meet']);
const meet = await page.evaluate(() => {
  const r = document.querySelector('.meet').getBoundingClientRect();
  return [r.left, r.right, document.querySelectorAll('.aqk > [id^="tidings-"]').length];
});
check('Meet stands where it does without us', meet, [84, 1224, 0]);
const back = await film(page, 900, 'window.gmail.visit(arg)', 'inbox');
check('back: our list, and never Gmail\'s own', [...new Set(back.frames.map(word))], ['Meet', 'ours'].filter((w) => back.frames.map(word).includes(w)));
check('back in one step: the panel at its width and our list beside it from the first frame', [...new Set(back.frames.filter((f) => f.stage).map((f) => `${f.panel} ${f.left}`))], ['264 332']);
await page.waitForTimeout(300);
check('everything is where it was, as far down our list as before', [await boxes(page), await page.evaluate(() => document.querySelector('#tidings-list .tf').scrollTop)], [was, down]);

// ---- an email up ----
await page.keyboard.press('Enter');
await stageIs(page, 'read');
await page.waitForTimeout(300);
const email = await page.evaluate(() => [location.hash, window.gmail.opened]);
await page.click('#tidings-onoff');
await gone(page, '1');
await page.waitForTimeout(300);
check('off with an email up: it stays up', await page.evaluate(() => [location.hash, window.gmail.opened]), email);
check('and it is an email of our list', !!email[1] && MAILS.some((m) => m.id === email[1]), true);
await page.click('#tidings-onoff');
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
await page.waitForTimeout(500);
check('on again: the panel is beside it, and it still stays', [await page.evaluate(() => [location.hash, window.gmail.opened]), (await boxes(page)).column?.[0]], [email, 332]);

void idOf;
report(b.errs);
await b.close();
