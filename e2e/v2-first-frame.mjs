// The first seconds of a tab in the new structure, frame by frame, held against the structure in use on the same
// stand-in (e2e/lib/v2.mjs, e2e/lib/first.mjs): lib/app/boot.ts, lib/widgets/early.ts, lib/screen/stage.ts.
// - Home: from the frame in which Gmail puts its row on the page our panel stands in its place, with its head and Home,
//   and beside it our header and Home's cards in grey. No part of that moves until the rows are there, in either
//   layout and with the panel folded to its rail; and each row comes where its grey one stood.
// The times of both structures are said side by side. A tab opened on an email and one with bundles off are in
// e2e/v2-first-email.mjs, keys pressed early and a slow Gmail in e2e/v2-first-slow.mjs.
import { b, known, load, PLAIN, print, sideBySide, since, there, times, uniq } from './lib/first.mjs';
import { check, report } from './lib/v2.mjs';

for (const [name, o, prefs] of [
  ['Home', {}, {}],
  ['Home, the panel on its rail', {}, { collapsed: true }],
  ['Home in the split layout, with an empty pane', { split: true }, { hideEmptyPane: false }],
]) {
  await b.keep('prefs', { ...PLAIN, ...prefs });
  for (const mode of ['0', '1']) {
    const page = await known(mode, o);
    const frames = await load(page, o, (p) => there(p, mode));
    times[`${name} ${mode}`] = { panel: since(frames, (f) => f.panel), title: since(frames, (f) => f.title), header: since(frames, (f) => f.header), cards: since(frames, (f) => f.cards), names: since(frames, (f) => (/ /.test(f.names) ? 1 : null)), rows: since(frames, (f) => f.row) };
    print(`${name} ${mode}`, frames);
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

report(b.errs);
sideBySide();
await b.close();
