// The first seconds of a tab in the new structure while there is no row yet (e2e/lib/first.mjs; how Home comes is in
// e2e/v2-first-frame.mjs): lib/screen/earlyKeys.ts, lib/screen/stage.ts.
// - What is typed before there is a row is not lost, and does nothing to Gmail's list behind ours. Gmail is asked for
//   an email as soon as there are rows; how long it takes to have it up is its own affair (0.3 to 1.6 s in the stand-in).
// - Gmail slow, and no list at all: the grey cards for a while, then Gmail's own page beside the panel; what Gmail
//   says of it is in sight the whole time.
import { b, gmail, known, load, PLAIN, print, there, uniq } from './lib/first.mjs';
import { check, ELSEWHERE, GMAIL, report, until } from './lib/v2.mjs';

await b.keep('prefs', PLAIN);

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
    return { early, ...(await page.evaluate(() => ({ at: [...document.querySelectorAll('#tidings-list [data-tidings-row]')].findIndex((r) => r.classList.contains('btb')), asked: /^#inbox\/./.test(location.hash), up: window.gmail.opened, did: window.gmail.did.length }))) };
  };
  const FIRST = () => !!document.getElementById('tidings-list')?.offsetWidth;
  const SECOND = () => !!document.getElementById('tidings-list')?.offsetWidth && !document.querySelector('[data-tidings-early]');
  for (const [when, name] of [[FIRST, 'as our card comes'], [SECOND, 'with our own keys there']]) {
    check(`keys, ${name}: down, down is the third row once there are rows`, await press(['ArrowDown', 'ArrowDown'], when), { early: true, at: 2, asked: false, up: null, did: 0 });
    check(`keys, ${name}: e changes nothing`, await press(['e', 'Enter'], when), { early: true, at: 0, asked: false, up: null, did: 0 });
  }
  const home = await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-row]')[1].getAttribute('data-tidings-row'));
  const { early, at, asked } = await press(['j', 'Enter'], FIRST);
  check('keys: j and Enter: Gmail is asked for an email as soon as there are rows', [early, at, asked], [true, 1, true]);
  const up = () => page.evaluate(() => [window.gmail.opened, document.documentElement.getAttribute('data-tidings-stage'), document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id')]);
  await until(page, () => window.gmail.opened !== null && document.documentElement.getAttribute('data-tidings-stage') === 'read', null, 3_000).catch(() => {});
  check('keys: j and Enter open the second row', await up(), [home, 'read', home]);
  // (The inbox is still to be read then: that waits until the email is closed.)
  await page.waitForTimeout(1500);
  check('keys: and it stays up', await up(), [home, 'read', home]);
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
  print(name, frames);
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
await b.close();
