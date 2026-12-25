// The first seconds of a tab in the new structure, frame by frame, held against the structure in use on the same
// stand-in (e2e/lib/v2.mjs): lib/app/boot.ts, lib/widgets/early.ts, lib/screen/stage.ts.
// - Home: from the frame in which Gmail puts its row on the page our panel stands in its place, with its head and Home,
//   and beside it our header and Home's cards in grey. No part of that moves until the rows are there, in either
//   layout and with the panel folded to its rail; and each row comes where its grey one stood.
// - A tab opened on an email: the panel from the same frame, Gmail's card with nothing in it, then the email.
// - Bundles off: Gmail as it is without us, in every frame.
// - Gmail slow, and no list at all: the grey cards for a while, then Gmail's own page beside the panel; what Gmail
//   says of it is in sight the whole time.
// - What is typed before there is a row is not lost, and does nothing to Gmail's list behind ours.
// The times of both structures are said side by side.
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const LABELS = ['Work', 'Travel', 'Bills', 'News'];
const MAILS = Array.from({ length: 24 }, (_, i) => mail(24 - i, { unread: i % 2 === 0, starred: i % 5 === 0, labels: i % 3 ? [LABELS[i % 4]] : [] }));

/**
 * From before anything of the page ran: how it stands in every frame that is painted, read after it was laid out. Each
 * way it stood once, with the time (ms from the start of the page) and for how many frames.
 */
await b.ctx.addInitScript(() => {
  if (!/^\/mail\//.test(location.pathname)) return;
  const film = (window.__film = []);
  const px = (r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  const box = (el) => {
    const r = el?.getBoundingClientRect();
    return r && r.width && r.height ? px(r) : null;
  };
  const seen = (el) => !!el && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  const read = () => {
    const column = document.querySelector('div.nH.bkK');
    if (!column) return;
    const root = document.documentElement;
    const ours = document.getElementById('tidings-panel');
    const slot = document.querySelector('.gmail-bundles-slot');
    const panel = ours ?? slot;
    const inPanel = ours?.shadowRoot ?? slot?.querySelector('gmail-bundles-panel')?.shadowRoot;
    const host = document.getElementById('tidings-list');
    const head = host?.querySelector(':scope > .tidings-head')?.shadowRoot?.querySelector('h1') ?? document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1');
    const grey = host?.querySelector('[data-grey]')?.shadowRoot;
    const skel = document.querySelector('.gb-skel');
    const cards = grey ? [...grey.querySelectorAll('.card')] : [...(skel?.querySelectorAll('.s-card') ?? [])];
    const main = [...document.querySelectorAll('div[role="main"]')].find((m) => m.id !== 'gb-snap');
    const row = host ? host.querySelector('[data-tidings-row]') : root.hasAttribute('data-gb-ready') && document.body.classList.contains('gb-in-bundle') ? main?.querySelector('tr.zA') : null;
    const now = {
      stage: root.getAttribute('data-tidings-stage'),
      panel: panel?.offsetWidth ? box(panel) : null,
      title: box(inPanel?.querySelector('.title')),
      names: [...(inPanel?.querySelectorAll('.name') ?? [])].map((x) => x.textContent).join(' '),
      first: box(inPanel?.querySelector('.bun')),
      header: seen(head) ? `${head.textContent} ${box(head)?.slice(0, 2)}` : skel ? `${skel.querySelector('.s-h')?.textContent} ${box(skel.querySelector('.s-h span'))?.slice(0, 2)}` : null,
      // (Out of sight with the rest of our list they have no box.)
      cards: cards.map(box).filter((x) => x),
      grey: cards.length ? box((grey ?? skel).querySelector('.row, .s-row')) : null,
      row: seen(row) ? box(row) : null,
      column: box(column)?.slice(0, 1) ?? null,
      // Something of Gmail's own list, or of an email of its, can be seen.
      theirs: seen(main) && column.offsetWidth > 0 ? (main.querySelector('h2.hP') ? 'email' : main.querySelector('tr.zA') && !document.body.classList.contains('gb-in-bundle') ? 'list' : null) : null,
      hint: document.querySelector('input[name="q"]')?.placeholder ?? null,
    };
    const said = JSON.stringify(now);
    const last = film.at(-1);
    if (last?.said === said) last.frames++;
    else film.push({ t: Math.round(performance.now()), frames: 1, said, now });
  };
  const watch = new ResizeObserver(read);
  let n = 0;
  const loop = () => {
    if (!probe.isConnected && document.documentElement) {
      document.documentElement.append(probe);
      watch.observe(probe);
    }
    probe.style.width = 1 + (++n % 2) + 'px';
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});

/** An email's number in Gmail's address. */
const short = (n) => (1000 + n).toString(16).padStart(16, '0');
const film = (page) => page.evaluate(() => window.__film.map(({ t, frames, now }) => ({ t, frames, ...now })));
/** A page of Gmail's, and its start: as the real one its row comes a little after the document, its top bar with it. */
const gmail = (o = {}) => fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, lateMs: 150, listMs: 900, bar: true, title: 'Inbox (12) - someone@example.com - Gmail', hint: ['Ask Gmail', 1200], ...o });
const there = (page, mode) => until(page, (mode) => (mode === '1' ? !!document.querySelector('#tidings-list [data-tidings-row]')?.offsetHeight && !document.querySelector('[data-grey]') : document.body.classList.contains('gb-in-bundle') && !document.querySelector('.gb-skel') && !!document.querySelector('div[role="main"] tr.zA')?.offsetHeight), mode, 30_000);

/** A tab in one structure that was up for a while, so that it is known how it stood. */
async function known(mode, o = {}, hash = '#inbox') {
  const page = await b.ctx.newPage();
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await gmail(o));
  await page.goto(GMAIL + hash);
  await there(page, mode);
  await page.waitForTimeout(1500);
  return page;
}
/** It is loaded again: every way it stood until `then` holds and half a second more. */
async function load(page, o, then, { hash = '#inbox', html } = {}) {
  b.serve(html ?? (await gmail(o)));
  await page.goto(ELSEWHERE);
  await page.goto(GMAIL + hash);
  await then(page);
  await page.waitForTimeout(500);
  return film(page);
}
const uniq = (all, of) => [...new Set(all.map((f) => JSON.stringify(of(f))))].map((x) => JSON.parse(x));
const times = {};
/** When a part first stood there, ms from the frame that has Gmail's row, and how it moved from then on. */
const since = (frames, of) => {
  const at = frames.find((f) => of(f) !== null && of(f) !== undefined && (!Array.isArray(of(f)) || of(f).length));
  return at ? at.t - frames[0].t : null;
};

for (const [name, o, prefs] of [
  ['Home', {}, {}],
  ['Home, the panel on its rail', {}, { collapsed: true }],
  ['Home in the split layout, with an empty pane', { split: true }, { hideEmptyPane: false }],
]) {
  await b.keep('prefs', { width: 264, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: true, ...prefs });
  for (const mode of ['0', '1']) {
    const page = await known(mode, o);
    const frames = await load(page, o, (p) => there(p, mode));
    times[`${name} ${mode}`] = { panel: since(frames, (f) => f.panel), title: since(frames, (f) => f.title), header: since(frames, (f) => f.header), cards: since(frames, (f) => f.cards), names: since(frames, (f) => (/ /.test(f.names) ? 1 : null)), rows: since(frames, (f) => f.row) };
    if (process.env.FILM) for (const f of frames) console.log(mode, f.t - frames[0].t, f.frames, JSON.stringify({ ...f, t: undefined, frames: undefined }));
    if (mode === '1') {
      const [first] = frames;
      const wide = !prefs.collapsed;
      check(`${name}: the panel, its head, our header and Home's cards are there in the first frame that has Gmail's row`, [first.panel?.[2], !!first.title, first.header?.split(' ')[0], first.cards.length > 0], [wide ? 264 : 64, wide, 'Home', true]);
      for (const part of ['panel', 'title', 'first', 'header']) check(`${name}: ${part} never moves`, uniq(frames, (f) => f[part]).length, 1);
      const grey = frames.filter((f) => f.cards.length);
      check(`${name}: nor does a card, for as long as they are grey`, uniq(grey, (f) => f.cards).length, 1);
      check(`${name}: no frame shows Gmail's own list`, frames.filter((f) => f.theirs).length, 0);
      check(`${name}: and none is empty between the grey cards and the rows`, frames.filter((f) => !f.cards.length && !f.row).length, 0);
      const row = frames.find((f) => f.row);
      check(`${name}: the first row comes where its grey one stood`, [row.row[1], row.row[3]], [grey[0].grey[1], grey[0].grey[3]]);
      check(`${name}: and stays there`, uniq(frames.filter((f) => f.row), (f) => f.row).length, 1);
      check(`${name}: Gmail's search box says one thing from the first frame on`, uniq(frames, (f) => f.hint), ['Ask Gmail']);
    }
    await page.close();
  }
}

const PLAIN = { width: 264, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: true };
await b.keep('prefs', PLAIN);

// ---- a tab opened on an email ----
for (const [name, o] of [['An email', {}], ['An email in the split layout', { split: true }]]) {
  for (const mode of ['0', '1']) {
    const page = await known(mode, o);
    const up = (p) => until(p, () => !!document.querySelector('div[role="main"] h2.hP')?.getBoundingClientRect().height, null, 30_000);
    const frames = await load(page, o, up, { hash: '#inbox/' + short(20) });
    times[`${name} ${mode}`] = { panel: since(frames, (f) => f.panel), title: since(frames, (f) => f.title), names: since(frames, (f) => (/ /.test(f.names) ? 1 : null)), email: since(frames, (f) => (f.theirs === 'email' ? 1 : null)) };
    if (process.env.FILM) for (const f of frames) console.log(name, mode, f.t - frames[0].t, f.frames, JSON.stringify({ ...f, t: undefined, frames: undefined }));
    if (mode === '1') {
      const [first] = frames;
      check(`${name}: the panel and its head are there in the first frame that has Gmail's row, and no header or card of ours`, [!!first.panel, !!first.title, first.header, first.cards.length], [true, true, null, 0]);
      check(`${name}: the email comes up`, frames.at(-1).theirs, 'email');
      check(`${name}: no frame shows Gmail's own list`, frames.filter((f) => f.theirs === 'list').length, 0);
      // (The panel folds for an email: once, and to its rail.)
      const widths = uniq(frames, (f) => f.panel?.[2]);
      check(`${name}: the panel never leaves the page, and its width goes one way`, [frames.some((f) => !f.panel), widths.every((w, i) => !i || w < widths[i - 1])], [false, true]);
    }
    await page.close();
  }
}

// ---- bundles off: Gmail as it is without us ----
{
  const page = await known('1');
  await page.click('#tidings-onoff');
  await page.waitForTimeout(500);
  const ours = (f) => [f.stage, f.panel, f.header, f.cards.length, f.column, f.hint];
  const frames = await load(page, {}, (p) => p.waitForTimeout(3_000));
  const plain = await (async () => {
    await page.goto(ELSEWHERE);
    await switchTab(page, 'none');
    return load(page, {}, (p) => p.waitForTimeout(3_000));
  })();
  check("bundles off: every frame is as in a tab without us", uniq(frames, ours), uniq(plain, ours));
  check('bundles off: and nothing of ours is in any', uniq(frames, (f) => [f.stage, f.panel, f.header, f.cards.length]), [[null, null, null, 0]]);
  await switchTab(page, '1');
  await load(page, {}, (p) => p.waitForTimeout(1_000));
  await page.click('#tidings-onoff');
  await there(page, '1');
  await page.close();
}

// ---- what is pressed before there is a row ----
{
  const page = await known('1');
  const press = async (keys, when, listMs = 1500) => {
    b.serve(await gmail({ listMs }));
    await page.goto(ELSEWHERE);
    await page.goto(GMAIL + '#inbox', { waitUntil: 'commit' });
    await page.waitForFunction(when, null, { polling: 'raf' });
    for (const key of keys) await page.keyboard.press(key);
    const early = await page.evaluate(() => !document.querySelector('#tidings-list [data-tidings-row]'));
    await there(page, '1');
    await page.waitForTimeout(700);
    return { early, ...(await page.evaluate(() => ({ at: [...document.querySelectorAll('#tidings-list [data-tidings-row]')].findIndex((r) => r.classList.contains('btb')), up: window.gmail.opened, did: window.gmail.did.length }))) };
  };
  const FIRST = () => !!document.getElementById('tidings-list')?.offsetWidth;
  const SECOND = () => !!document.getElementById('tidings-list')?.offsetWidth && !document.querySelector('[data-tidings-early]');
  for (const [when, name] of [[FIRST, 'as our card comes'], [SECOND, 'with our own keys there']]) {
    check(`keys, ${name}: down, down is the third row once there are rows`, await press(['ArrowDown', 'ArrowDown'], when), { early: true, at: 2, up: null, did: 0 });
    check(`keys, ${name}: e changes nothing`, await press(['e', 'Enter'], when), { early: true, at: 0, up: null, did: 0 });
  }
  const home = await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-row]')[1].getAttribute('data-tidings-row'));
  const opened = await press(['j', 'Enter'], FIRST);
  check('keys: j and Enter open the second row', [opened.early, opened.up], [true, home]);
  await page.close();
}

// ---- Gmail is slow, and Gmail is offline ----
for (const [name, listMs] of [['slow', 8_000], ['no list at all', null]]) {
  const page = await known('1');
  // What Gmail says of it stands over the page, at its top.
  const says = `window.addEventListener('DOMContentLoaded', () => document.documentElement.insertAdjacentHTML('beforeend', '<div id="says" class="vY">Loading...</div>'))`;
  const frames = await load(page, {}, (p) => (listMs ? there(p, '1') : p.waitForTimeout(15_000)), { html: (await gmail({ listMs })).replace('<body>', `<body><script>${says}</script>`) });
  const seen = await page.evaluate(() => {
    const el = document.getElementById('says');
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el;
  });
  if (process.env.FILM) for (const f of frames) console.log(name, f.t - frames[0].t, f.frames, JSON.stringify({ ...f, t: undefined, frames: undefined }));
  const t0 = frames[0].t;
  const end = frames.at(-1);
  const grey = frames.filter((f) => f.cards.length);
  const until = frames[frames.findIndex((f, i) => i && !f.cards.length)]?.t - t0;
  check(`${name}: what Gmail says is in sight`, seen, true);
  check(`${name}: one panel, in its place all the time`, uniq(frames, (f) => f.panel).length, 1);
  if (listMs) {
    check(`${name}: the grey cards stand still until our rows are there`, [uniq(grey, (f) => f.cards).length, end.stage, !!end.row, until > 7_500], [1, 'list', true, true]);
  } else {
    check(`${name}: the grey cards stand still for a while, then Gmail's own page is on show beside the panel`, [uniq(grey, (f) => f.cards).length, end.stage, end.cards.length, until > 11_500 && until < 14_500], [1, 'native', 0, true]);
  }
  await page.close();
}

report(b.errs);
console.log('\nms from the frame that has Gmail\'s row to the first frame that has each part: the structure in use / the new one');
for (const name of new Set(Object.keys(times).map((k) => k.slice(0, -2)))) {
  const [was, is] = ['0', '1'].map((m) => times[`${name} ${m}`]);
  console.log(`${name}: ${Object.keys(was).map((k) => `${k} ${was[k]} / ${is?.[k]}`).join(', ')}`);
}
await b.close();
