// Rows of every kind look in the new structure as they do in the structure in use, which is the approved look: the same
// mail is opened in both, in the same window on the same page (e2e/lib/v2.mjs), and of each row the places (1px at the
// most), the colours and the letters of all that is on it are compared.
// - Rows without a label, with one, three, a long one, a nested one, coloured and colourless ones, with an attachment, a
//   star, several senders, read and unread; ticked, under the cursor, both.
// - In a label's bundle and on Home (where Gmail writes a chip "Inbox" on the rows, which nobody sees), in the light and
//   in the dark theme, with wide rows and with narrow ones beside an empty pane.
// - The squares of the labels in the panel.
// How an email beside the list stands is in e2e/v2-parity.mjs, the rules of the rows one by one in e2e/v2-look.mjs.
// node e2e/v2-looks.mjs <extension dir>
import { ACCOUNT, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, inUse, launch, mail, panel, report, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const COLORS = { Work: '#16a765', Plain: '#e1e3e1', Family: '#ffd6e0' };
const LONG = 'A label with a name that is longer than most';
const KINDS = {
  12: { labels: ['Work'] },
  11: { labels: ['Work', 'Plain'], unread: true },
  10: { labels: ['Work', 'Plain', 'Family'], attachment: true },
  9: { labels: ['Work', LONG], unread: true, senders: ['First', 'Second'] },
  8: { labels: ['Work', 'Clients/Acme'], subject: 'A subject with so many words in it that it does not fit on the line of its row, whatever the window, and is cut short at the end of it' },
  7: { labels: ['Work', 'Family', LONG, 'Clients/Acme'], unread: true, attachment: true },
  6: { labels: [], unread: true },
  5: { labels: [] },
};
const MAILS = Object.entries(KINDS).map(([n, more]) => mail(Number(n), { unread: false, starred: true, ...more, labelColors: COLORS })).reverse();
/** The marks looked at, by the number of the mail. */
const MARKS = { 12: ['btb'], 10: ['x7'], 9: ['x7', 'btb'], 5: ['x7'] };
/** The structure in use draws a clip of its own after the subject. Ours has Gmail's, in the cell every row has for it (e2e/v2-look.mjs), so that one is left out here. */
const NO_CLIP = 'body tr.zA:has(.brd) .bog.bog::after { content: none !important; }';
const DARK = 'div.bkK > div.nH { background: #1f1f1f; } table.F { color: #e3e3e3; }';
/** What the stand-in page alone has on its rows (e2e/v2-cards.mjs says more). */
const OWN = '.T1fcme tr.zA { content-visibility: visible; } tr.zA.btb { outline: 0; }';

/** The page in one structure ('0' the one in use, '1' the new one), on Home with all of its rows. */
async function open(mode, split, css) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve((await fakeGmail({ mails: MAILS, split, quirks: { bySelf: 0 } }, OWN + css + (mode === '0' ? NO_CLIP : ''))).replace('<head>', `<head><title>Inbox - ${ACCOUNT} - Gmail</title>`));
  await page.goto(GMAIL + '#inbox');
  if (mode === '1') await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, MAILS.length, 40_000);
  else await until(page, () => document.querySelectorAll('td[data-gbh-name]').length === 1 && !document.getElementById('gb-snap'), null, 40_000);
  await page.waitForTimeout(700);
}

/** Every row on show, by the number of its mail: what is on it, where, in which colours and letters. */
const rowsOf = (mode) =>
  page.evaluate(
    ([mode, marks]) => {
      const list = mode === '0' ? [...document.querySelectorAll('div[role="main"] .Nu.tf')].find((e) => e.offsetParent) : document.querySelector('#tidings-list .tf');
      const rows = [...list.querySelectorAll('tr.zA')].filter((r) => r.offsetParent);
      const nameOf = (r) => Number((r.getAttribute('data-tidings-row') ?? r.querySelector('[data-thread-id]').getAttribute('data-thread-id')).split(':')[1]) - 1000;
      for (const r of rows) for (const c of ['btb', 'x7']) r.classList.toggle(c, marks[nameOf(r)]?.includes(c) ?? false);
      // (A tint comes over 100 ms.)
      for (const r of rows) for (const a of r.getAnimations({ subtree: true })) a.finish();
      const at = list.getBoundingClientRect();
      const box = (e) => {
        const r = e.getBoundingClientRect();
        return [r.left - at.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
      };
      // (How high the letters of the subject stand, and not the box around them: with files that is as high as the line.)
      const letters = (e) => {
        const text = document.createRange();
        text.selectNodeContents(e.matches('.bog') ? e.firstElementChild : e);
        const [[left, , width], [, top, , height]] = [box(e), box(text)];
        return [left, top, width, height];
      };
      const look = (e, more = []) => Object.fromEntries(['color', 'backgroundColor', 'fontSize', 'fontWeight', 'fontFamily', 'opacity', ...more].map((k) => [k, getComputedStyle(e)[k]]));
      // (The structure in use draws the tint of a row in a card under it, and not on the row itself.)
      const tint = (r) => {
        const s = getComputedStyle(r, r.classList.contains('gbh-row') ? '::after' : null);
        return Object.fromEntries(['backgroundColor', 'borderTopLeftRadius', 'borderBottomLeftRadius'].map((k) => [k, s[k]]));
      };
      const parts = { sender: '.yW', name: '.yW [email]', subject: '.bog', words: '.bog > span', snippet: '.y2', star: '.T-KT', tick: '.oZ-jc', date: '.xW span' };
      return Object.fromEntries(
        rows.map((r) => {
          const out = { row: { box: box(r), ...look(r), ...tint(r) } };
          for (const [name, sel] of Object.entries(parts)) {
            const e = r.querySelector(sel);
            if (e?.offsetWidth) out[name] = { box: name === 'subject' || name === 'words' ? letters(e) : box(e), ...look(e) };
          }
          for (const chip of r.querySelectorAll('.ar.as')) {
            if (!chip.offsetWidth) continue;
            const [body, text] = [chip.querySelector('.at'), chip.querySelector('.av')];
            out['chip ' + body.title] = { box: box(chip), back: getComputedStyle(body).backgroundColor, ...look(text) };
          }
          return [nameOf(r), out];
        }),
      );
    },
    [mode, MARKS],
  );
/** What differs between the two, as "row: part: what: was, is". Places may by 1px. */
function apart(was, is) {
  const out = [];
  for (const n of new Set([...Object.keys(was), ...Object.keys(is)])) {
    for (const part of new Set([...Object.keys(was[n] ?? {}), ...Object.keys(is[n] ?? {})])) {
      const [a, z] = [was[n]?.[part], is[n]?.[part]];
      if (!a || !z) {
        out.push(`${n}: ${part}: only in the ${a ? 'one in use' : 'new one'}`);
        continue;
      }
      for (const k of Object.keys(a)) {
        const same = k === 'box' ? a.box.every((v, i) => Math.abs(v - z.box[i]) <= 1) : a[k] === z[k];
        if (!same) out.push(`${n}: ${part}: ${k}: ${a[k]}, ${z[k]}`);
      }
    }
  }
  return out;
}
/** The square of each label in the panel. (The parts of a name that stand before it are another matter.) */
const squares = async (mode) =>
  mode === '1'
    ? Object.fromEntries((await panel(page)).rows.filter((r) => r.key.startsWith('label:')).map((r) => [r.key, r.color]))
    : page.evaluate(() => Object.fromEntries([...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun[data-key^="label:"]')].map((r) => [r.getAttribute('data-key'), getComputedStyle(r.querySelector('.sq')).backgroundColor])));

await b.keep('settings:' + ACCOUNT, { home: [{ id: 'a', name: 'Starred', query: 'is:starred' }] });
await b.keep('prefs', { hideEmptyPane: false });
await page.setViewportSize({ width: 1400, height: 1000 });
for (const [theme, css] of [['light', ''], ['dark', DARK]]) {
  for (const split of [false, true]) {
    const what = `${theme}, ${split ? 'narrow' : 'wide'} rows`;
    const seen = {};
    for (const mode of ['0', '1']) {
      await open(mode, split, css);
      await page.mouse.move(2, 2);
      const home = await rowsOf(mode);
      const sq = await squares(mode);
      if (mode === '0') await inUse(page, 'Work');
      else await clickBundle(page, 'label:Work');
      await page.mouse.move(2, 2);
      await page.waitForTimeout(400);
      seen[mode] = { home, sq, work: await rowsOf(mode) };
    }
    check(`${what}: all rows were looked at, on Home and in the bundle`, [seen[1].home, seen[1].work].map((r) => Object.keys(r).length), [8, 6]);
    check(`${what}: Home's rows look as in the structure in use`, apart(seen[0].home, seen[1].home), []);
    check(`${what}: the rows of a bundle look as in the structure in use`, apart(seen[0].work, seen[1].work), []);
    check(`${what}: so do the squares in the panel`, seen[1].sq, seen[0].sq);
  }
}

report(b.errs);

await b.close();
