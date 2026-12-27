// The first seconds of a tab in the new structure while there is no row yet (e2e/lib/first.mjs; how Home comes is in
// e2e/v2-first-frame.mjs, what is pressed meanwhile in e2e/v2-first-keys.mjs): lib/screen/stage.ts.
// - Gmail slow, and no list at all: the grey cards for a while, then Gmail's own page beside the panel; what Gmail
//   says of it is in sight the whole time.
import { b, gmail, known, load, PLAIN, print, there, uniq } from './lib/first.mjs';
import { check, report } from './lib/v2.mjs';

await b.keep('prefs', PLAIN);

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
