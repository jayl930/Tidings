// How the rows of our own list look in the new structure (lib/engine/look.ts), in a real browser with the
// extension loaded. Gmail's page is the stand-in of the unit tests, laid out as Gmail lays its own out
// (e2e/lib/v2.mjs): its rows are as high as what is in them, a conversation with attachments has their chips
// under its subject, and the rows that are out of sight are left undrawn and counted by a guess (all as
// measured live, 2026-12-24).
// - Every row of ours is as high as the next one, in sight or not: 40px on one line, 80px in the narrow list
//   beside an email. The ones out of sight are left undrawn, as Gmail's own are, but counted as exactly that
//   high and not by a guess; the ones in sight are drawn by our own word (what is painted of them, frame by
//   frame: e2e/v2-frames.mjs). The attachments show as a clip after the subject, not as chips, and it is seen after a
//   subject that is too long for its line as well, whichever of Gmail's boxes cuts that. So the row the
//   user is on is where it was when our list comes back from somewhere else in Gmail.
// - In an unread conversation only the senders of the unread mail are in bold, as in Gmail's own row.
// - The look is the one of the structure in use: the same sample rows put on that structure's page (the old
//   stand-in, in a bundle) and into our list give the same values, in the light and in the dark colours and
//   with the keys in the panel of bundles; the divider beside an email is the same line.
// - The dark colours come with Gmail's dark theme, and a label's bundle does not show that label's own chip.
// node e2e/v2-look.mjs <extension dir> <the old stand-in page> <out dir>
import fs from 'node:fs';
import { decodePng } from './lib/frames.mjs';
import { cutOut } from './lib/pictures.mjs';
import { boxes, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, sight, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const OLD = fs.readFileSync(process.argv[3], 'utf8');
const b = await launch(ext);
const N = 60;
// Every third conversation has an attachment, every second one two labels, a few are unread.
const MAILS = Array.from({ length: N }, (_, i) => {
  const n = N - i;
  // (One of the unread ones has two senders: the mail of the first was read.)
  return mail(n, { unread: n % 7 === 0, attachment: n % 3 === 0, labels: n % 2 ? ['Newsletters', 'Work'] : [], labelColors: { Newsletters: '#ffd6e0', Work: '#b3efd3' }, ...(n === 49 ? { senders: ['Sender 49', 'Another'] } : {}) });
});
const CHIPS = N / 3;
const uniq = (list) => [...new Set(list)];
const settled = (p) => p.waitForTimeout(300);

// ---- the sample: the same rows, read the same way, on the page of either structure ----
/**
 * Rows as Gmail writes them, in each state a row of a bundle can be in, put where the rules of the structure
 * reach them (`mode`: 'old' = Gmail's own list in a bundle of the structure in use, 'new' = our list), read
 * and taken away again before anything else runs. `own`: the label of the bundle on screen. `dark`: in the
 * dark colours. `panel`: with the keys in the panel of bundles. What comes back names only what the look sets.
 */
const lookOf = ({ mode, own, dark, panel }) => {
  const chip = (t) => `<div class="ar as"><div class="at" title="${t}"><div class="au"><div class="av">${t}</div></div></div></div>`;
  const row = (name, cls, more = '') =>
    `<tr class="zA ${cls}" data-sample="${name}"><td class="PF xY"><div></div></td><td class="yX xY"><div class="yW"><span class="bA4">Sender</span></div></td>` +
    `<td class="a4W xY"><div class="xS"><div class="xT"><div class="yi">${chip(own)}${chip('Another')}</div><div class="y6"><span class="bog"><span>Subject</span></span></div><span class="y2"> - Text</span></div></div>${more}</td></tr>`;
  const files = '<div class="brd"><div class="brc">file.pdf</div></div>';
  // Where the keys are: the structure in use says it on the page's body and leaves Gmail's mark on the row;
  // ours takes the mark off the row.
  const at = (cls) => (panel && mode === 'new' ? cls.replace(' btb', '') : cls);
  const html = `<table class="F cf zt"><tbody>${row('read', 'yO')}${row('unread', 'zE')}${row('files', 'yO', files)}${row('cursor', at('yO btb'))}${row('ticked', 'yO x7')}${row('ticked2', 'yO x7')}${row('both', at('yO x7 btb'))}${row('last', 'yO')}</tbody></table>`;
  const root = document.documentElement;
  const was = root.getAttribute('data-tidings-theme');
  const marks = [];
  if (mode === 'old') {
    if (dark) marks.push('gb-dark');
    if (panel) marks.push('gb-panel-focus');
    for (const m of marks) if (document.body.classList.contains(m)) throw new Error(`the page already says ${m}`);
    document.body.classList.add(...marks);
  } else if (dark) root.setAttribute('data-tidings-theme', 'dark');
  const home = mode === 'old' ? [...document.querySelectorAll('div[role="main"]')].find((m) => m.id !== 'gb-snap' && m.offsetParent) : document.getElementById('tidings-list');
  const holder = document.createElement('div');
  holder.innerHTML = html;
  home.append(holder);
  const st = (el, pseudo) => getComputedStyle(el, pseudo);
  const pick = (s, names) => Object.fromEntries(names.map((n) => [n, s[n]]));
  const table = holder.querySelector('table');
  const out = { table: { ...pick(st(table), ['marginLeft', 'marginRight']), short: Math.round(holder.getBoundingClientRect().width - table.getBoundingClientRect().width) } };
  for (const tr of holder.querySelectorAll('tr')) {
    const sender = tr.querySelector('td.yX');
    const subject = tr.querySelector('.bog');
    const dot = st(sender, '::before');
    // (How it is laid out is not compared: ours shares the line with the words. Where it stands is looked at in pictures, below.)
    const clip = st(subject, '::after');
    out[tr.getAttribute('data-sample')] = {
      row: pick(st(tr), ['backgroundColor', 'boxShadow', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius', 'transitionProperty', 'transitionDuration']),
      cells: [...new Set([...tr.children].map((td) => JSON.stringify(pick(st(td), ['backgroundColor', 'boxShadow', 'borderTopWidth', 'borderBottomWidth']))))],
      handle: [st(tr.querySelector('td.PF > *')).visibility, st(tr.querySelector('td.PF'), '::before').visibility],
      sender: pick(st(sender), ['position', 'paddingLeft']),
      dot: dot.content === 'none' ? null : { ...pick(dot, ['position', 'left', 'width', 'height', 'marginTop', 'borderTopLeftRadius']), inTextColour: dot.backgroundColor === st(sender).color },
      faint: st(tr.querySelector('.y2')).color,
      files: tr.querySelector('.brd') ? st(tr.querySelector('.brd')).display : null,
      clip:
        clip.content === 'none'
          ? null
          : { ...pick(clip, ['width', 'height', 'marginLeft', 'verticalAlign', 'opacity', 'maskImage', 'maskSize', 'maskRepeat', 'maskPosition']), inTextColour: clip.backgroundColor === st(subject).color },
      chips: [...tr.querySelectorAll('div.ar.as')].map((c) => st(c).display !== 'none'),
    };
  }
  holder.remove();
  if (mode === 'old') document.body.classList.remove(...marks);
  else if (was === null) root.removeAttribute('data-tidings-theme');
  else root.setAttribute('data-tidings-theme', was);
  return out;
};
const looks = async (p, mode) => ({
  light: await p.evaluate(lookOf, { mode, own: 'Newsletters' }),
  dark: await p.evaluate(lookOf, { mode, own: 'Newsletters', dark: true }),
  panel: await p.evaluate(lookOf, { mode, own: 'Newsletters', panel: true }),
  panelDark: await p.evaluate(lookOf, { mode, own: 'Newsletters', panel: true, dark: true }),
});
/** The line between a list and the email beside it (`el`), light and dark. */
const lineOf = ({ mode, sel }) => {
  const el = mode === 'old' ? [...document.querySelectorAll(sel)].find((d) => d.offsetParent) : document.querySelector(sel);
  const read = () => {
    const s = getComputedStyle(el);
    return { wide: Math.round(el.getBoundingClientRect().width * 10) / 10, image: s.backgroundImage, size: s.backgroundSize, at: s.backgroundPosition, repeat: s.backgroundRepeat, borders: [s.borderLeftWidth, s.borderRightWidth], shadow: s.boxShadow };
  };
  const root = document.documentElement;
  const light = read();
  if (mode === 'old') document.body.classList.add('gb-dark');
  else root.setAttribute('data-tidings-theme', 'dark');
  const dark = read();
  if (mode === 'old') document.body.classList.remove('gb-dark');
  else root.removeAttribute('data-tidings-theme');
  return { light, dark };
};

// ---- the structure in use, on its own stand-in page: in a bundle, Gmail's split layout ----
const old = await b.ctx.newPage();
await old.addInitScript(() => localStorage.setItem('fake-split', '1'));
b.serve(OLD);
await old.goto(GMAIL + '#inbox');
await until(old, () => !!document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun'));
await old.waitForTimeout(3000);
await old.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.textContent.includes('Newsletters')).click());
await until(old, () => document.body.classList.contains('gb-in-bundle'));
await old.waitForTimeout(3000);
const oldLook = await looks(old, 'old');
// A row under the mouse (not the one Gmail's cursor is on).
const oldRow = await old.evaluate(() => {
  const r = [...document.querySelectorAll('div[role="main"]:not(#gb-snap) tr.zA')].filter((x) => x.offsetParent && !x.classList.contains('btb'))[0].getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
});
await old.mouse.move(oldRow[0], oldRow[1]);
await settled(old);
const oldHover = await old.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y).closest('tr.zA')).backgroundColor, oldRow);
await old.mouse.move(2, 2);
// An email beside the list: the line between them.
await old.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role="main"]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
  rows.forEach((r) => r.classList.remove('btb'));
  rows[0].classList.add('btb');
  rows[0].focus();
});
await old.keyboard.press('ArrowRight');
await until(old, () => [...document.querySelectorAll('div[role="main"] .Nu.S3 h2.hP')].some((h) => h.offsetParent));
await old.waitForTimeout(1200);
const oldLine = await old.evaluate(lineOf, { mode: 'old', sel: 'div[role="main"] .Nr > .Nt' });
await old.close();

// ---- Gmail's page of the new structure ----
const page = await b.ctx.newPage();
/** A tab on Gmail's page: switched to the new structure ('1') or to neither ('none'). `css`: more rules for the page. */
async function open(mode, setup = {}, css = '') {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css));
  await page.goto(GMAIL + '#inbox');
  if (mode === 'none') await until(page, (n) => document.querySelectorAll('div[role="main"] tr.zA').length === n, N);
  else {
    await toInbox(page);
    await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  }
  if (setup.split && mode === 'none') await until(page, () => !!document.querySelector('div[role="main"] .ae4.Zs'));
}
const press = (key) => page.keyboard.press(key);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
const cursorAt = (x) => Math.round((x.cursorRow[1] - x.scroller[1]) * 10) / 10;
const inSight = (x) => cursorAt(x) >= 0 && x.cursorRow[1] + x.cursorRow[3] <= x.scroller[1] + x.scroller[3] + 0.1;
/**
 * The rows of a list from the top (`sel`): how high each is, how far below the first one it stands, whether
 * the browser draws it or leaves it be while it is out of sight, and how high the browser takes the whole
 * list to be.
 */
const rowsOf = (sel) =>
  page.evaluate((s) => {
    const rows = [...document.querySelectorAll(s)];
    const r1 = (v) => Math.round(v * 10) / 10;
    const top = rows[0].getBoundingClientRect().top;
    let scroller = rows[0].parentElement;
    while (scroller && !scroller.classList.contains('tf')) scroller = scroller.parentElement;
    return {
      high: rows.map((r) => r1(r.getBoundingClientRect().height)),
      down: rows.map((r) => r1(r.getBoundingClientRect().top - top)),
      drawn: [...new Set(rows.map((r) => getComputedStyle(r).contentVisibility))],
      files: rows.filter((r) => r.querySelector('.brd')).length,
      all: scroller.scrollHeight,
    };
  }, sel);
const OURS = '#tidings-list [data-tidings-row]';
const GMAILS = 'div[role="main"] tr.zA';
const grid = (rows, each) => rows.down.every((d, i) => d === each * i);
const toSent = async () => {
  await page.evaluate(() => window.gmail.visit('sent'));
  await stageIs(page, 'native');
  await until(page, () => window.gmail.onShow === 'other');
};

// ---- Gmail without us: what its own rows do, so that the checks below have something to bite on ----
await open('none');
let g = await rowsOf(GMAILS);
check('plain: a row with attachments is twice as high as the others, by their chips', [g.high[0], g.high[1], g.high[2], g.high[3], g.files], [80, 40, 40, 80, CHIPS]);
check('plain: rows out of sight are left undrawn, and one with attachments counts as an ordinary row until it was seen', [g.drawn, g.high[N - 1 - 2], g.high[N - 1]], [['auto'], 40, 40]);
await open('none', { split: true });
g = await rowsOf(GMAILS);
check('plain split: a narrow row is 80px in sight, and counts 40px while it was never seen', [g.high[0], g.high[N - 1]], [80, 40]);

// ---- our list, rows on one line ----
await open('1');
await stageIs(page, 'list');
let r = await rowsOf(OURS);
check('our rows stand in a frame with the class under which Gmail leaves rows undrawn, and carry the chips of their attachments', [await page.evaluate(() => !!document.querySelector('#tidings-list .T1fcme, #tidings-list.T1fcme')), r.files], [true, CHIPS]);
// (A row of the stand-in has 10px of padding above and below what is in it.)
const rowInner = () => page.evaluate(() => getComputedStyle(document.querySelector('#tidings-list [data-tidings-row]')).getPropertyValue('--tidings-row-inner'));
const sorted = (list) => [...list].sort();
check('our rows in sight are drawn by our word, the ones out of sight are left undrawn and counted as high as a row is, read off the first one', [sorted(r.drawn), await rowInner()], [['auto', 'visible'], '20px']);
check('every row is 40px high and stands right under the one before it, down to the last', [uniq(r.high), grid(r, 40), r.all], [[40], true, N * 40]);
const marks = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
  const clip = (row) => getComputedStyle(row.querySelector('.bog'), '::after');
  const withFiles = rows.filter((row) => row.querySelector('.brd'));
  const without = rows.filter((row) => !row.querySelector('.brd'));
  return {
    chips: [...new Set(withFiles.map((row) => getComputedStyle(row.querySelector('.brd')).display))],
    clips: [...new Set(withFiles.map((row) => [clip(row).content, clip(row).width, clip(row).height].join(' ')))],
    none: [...new Set(without.map((row) => clip(row).content))],
  };
});
check('the attachments show as a clip after the subject and not as chips; a row without any has no clip', marks, { chips: ['none'], clips: ['"" 13px 13px'], none: ['none'] });
// Down the list with the keys: nothing changes its height on the way.
const seen = [];
for (let i = 0; i < 50; i++) {
  await press('j');
  if (i % 10 === 9) seen.push(await rowsOf(OURS));
}
check('down the list with the keys, no row changes its height and the list stays as long', [uniq(seen.flatMap((s) => s.high)), seen.every((s) => grid(s, 40)), uniq(seen.map((s) => s.all))], [[40], true, [N * 40]]);
// (Our list goes after the cursor in a glide of 0.2s.)
await settled(page);
let x = await boxes(page);
check('after 50 j the cursor is on the 51st row, in sight', [(await sight(page)).cursor, inSight(x)], [[idOf(N - 50)], true]);
// Somewhere else in Gmail and back: our list was off the page meanwhile.
const before = cursorAt(x);
await toSent();
await page.evaluate(() => window.gmail.visit('inbox'));
await stageIs(page, 'list');
x = await boxes(page);
r = await rowsOf(OURS);
check('back from another list of Gmail: the row the user is on stands where it stood, the rows as high as they were', [(await sight(page)).cursor, cursorAt(x), inSight(x), uniq(r.high), grid(r, 40)], [[idOf(N - 50)], before, true, [40], true]);

// The clip is seen whichever of Gmail's boxes cuts the line, and however long the subject is: right after a short one, and
// at the end of the line, on ground of its own, after one that is cut. (Which box it is on the real page is not known.)
const DOTS = 'min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
const CUTS = {
  'the frame of the line': '',
  'the box of the subject': `div.xT { display: flex; } div.y6 { display: block; ${DOTS} }`,
  "the subject's words": `div.xT, div.y6 { display: flex; min-width: 0; } span.bog { display: block; ${DOTS} }`,
  'a line for the subject alone': `div.xS { height: 40px !important; } div.y6, span.y2 { display: block; ${DOTS} }`,
};
const LONG = 'A subject with so many words in it that it does not fit on the line of its row, whatever the window, and is cut short somewhere at the end of it, long before the last one of them';
await open('1');
await stageIs(page, 'list');
await settled(page);
await page.mouse.move(2, 2);
for (const [cut, css] of Object.entries(CUTS)) {
  const style = await page.addStyleTag({ content: css || '/* as it is */' });
  const found = {};
  for (const [n, subject] of [[57, 'Short'], [54, LONG]]) {
    const at = await page.evaluate(([id, subject]) => {
      const row = document.querySelector(`#tidings-list [data-tidings-row="${id}"]`);
      row.querySelector('.bog > span').textContent = subject;
      const [cell, words] = [row.querySelector('td.a4W'), row.querySelector('.bog > span')].map((e) => e.getBoundingClientRect());
      const text = document.createRange();
      text.selectNodeContents(row.querySelector('.bog > span'));
      return { left: Math.floor(cell.left), top: Math.floor(cell.top), width: Math.ceil(cell.width), height: Math.ceil(cell.height), words: Math.max(words.right, text.getBoundingClientRect().right) - Math.floor(cell.left), end: row.querySelector('.bog').getBoundingClientRect().right - Math.floor(cell.left) };
    }, [idOf(n), subject]);
    const cell = async () => cutOut(decodePng(await page.screenshot()), at.left, at.top, at.width, at.height);
    const with_ = await cell();
    const off = await page.addStyleTag({ content: '#tidings-list td.a4W::after, #tidings-list .bog::after { -webkit-mask: linear-gradient(transparent, transparent) !important; mask: linear-gradient(transparent, transparent) !important; }' });
    const without = await cell();
    await off.evaluate((e) => e.remove());
    // Where the two differ is the clip. (Its drawing begins 1px in from its box.)
    const px = [];
    if (with_.width !== without.width) throw new Error('the cell is not as wide as it was');
    for (let i = 0; i < with_.data.length; i += 3) if (Math.abs(with_.data[i] - without.data[i]) > 16) px.push([(i / 3) % at.width, Math.floor(i / 3 / at.width)]);
    const xs = px.map(([x]) => x);
    const [from, to] = [Math.min(...xs), Math.max(...xs)];
    const wanted = Math.min(at.words + 6, at.end - 13);
    // (Nothing else stands there: without the clip its place is all of one colour.)
    const under = new Set(px.map(([x, y]) => without.data[(y * at.width + x) * 3]));
    found[subject === LONG ? 'long' : 'short'] = [px.length > 20, from >= wanted - 1 && to <= wanted + 13, under.size];
  }
  check(`the clip is seen where it belongs, after a short subject and a long one, where ${cut} cuts it`, found, { short: [true, true, 1], long: [true, true, 1] });
  await style.evaluate((e) => e.remove());
}

// ---- our list beside an email: the narrow rows ----
await open('1', { split: true });
await stageIs(page, 'list');
for (let i = 0; i < 30; i++) await press('j');
await press('Enter');
await emailIs(idOf(N - 30));
await stageIs(page, 'read-split');
r = await rowsOf(OURS);
check('beside an email every row is 80px high and stands right under the one before it, in sight or not', [sorted(r.drawn), await rowInner(), uniq(r.high), grid(r, 80), r.all], [['auto', 'visible'], '60px', [80], true, N * 80]);
for (let i = 0; i < 5; i++) {
  await press('j');
  await emailIs(idOf(N - 31 - i));
}
await settled(page);
r = await rowsOf(OURS);
x = await boxes(page);
check('on to further emails: the rows stay as high, the row of the email in sight', [uniq(r.high), grid(r, 80), inSight(x)], [[80], true, true]);
await press('Escape');
await stageIs(page, 'list');
r = await rowsOf(OURS);
check('closed: the rows are on one line again, each 40px', [await rowInner(), uniq(r.high), grid(r, 40), r.all], ['20px', [40], true, N * 40]);
// The empty pane kept beside the list: narrow rows with no email up, and Gmail's other lists a key away.
await b.keep('prefs', { hideEmptyPane: false });
await stageIs(page, 'list-split');
for (let i = 0; i < 10; i++) await press('j');
await settled(page);
x = await boxes(page);
const narrow = cursorAt(x);
await toSent();
await page.evaluate(() => window.gmail.visit('inbox'));
await stageIs(page, 'list-split');
x = await boxes(page);
r = await rowsOf(OURS);
check('narrow rows, back from another list of Gmail: the row the user is on stands where it stood, the rows 80px', [(await sight(page)).cursor, cursorAt(x), inSight(x), uniq(r.high), grid(r, 80)], [[idOf(N - 45)], narrow, true, [80], true]);
// The line between our list and the pane.
const line = await page.evaluate(lineOf, { mode: 'new', sel: '#tidings-divide' });
check('the divider is the line the structure in use has between list and email, light and dark', line, oldLine);
check('that line is 3px wide with a 1px line in its middle, in another colour in the dark', [line.light.wide, line.light.size, line.light.image === line.dark.image], [3, '1px 100%', false]);
await b.keep('prefs', { hideEmptyPane: true });
await stageIs(page, 'list');

// ---- the look of a row, in a bundle ----
await open('1');
await stageIs(page, 'list');
await clickBundle(page, 'label:Newsletters');
await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N / 2);
await settled(page);
/** Rows of ours by their numbers: what each shows. */
const shown = (ns) =>
  page.evaluate(
    (ids) =>
      ids.map((id) => {
        const row = document.querySelector(`#tidings-list [data-tidings-row="${id}"]`);
        const s = getComputedStyle(row);
        return {
          colour: s.backgroundColor,
          corners: [s.borderTopLeftRadius, s.borderBottomLeftRadius].join(' '),
          dot: getComputedStyle(row.querySelector('td.yX'), '::before').content !== 'none',
          chips: [...row.querySelectorAll('div.ar.as')].filter((c) => getComputedStyle(c).display !== 'none').map((c) => c.querySelector('.at').getAttribute('title')),
        };
      }),
    ns.map(idOf),
  );
const CLEAR = 'rgba(0, 0, 0, 0)';
const CURSOR = 'rgb(238, 242, 247)';
const HOVER = 'rgb(243, 244, 246)';
const TICKED = 'rgb(211, 227, 253)';
const BOTH = 'rgb(195, 215, 251)';
let [first, second, third, unread] = await shown([59, 57, 55, 49]);
check("the cursor's row has its tint, the others none; every row is round at its ends", [first.colour, second.colour, first.corners, second.corners], [CURSOR, CLEAR, '12px 12px', '12px 12px']);
check('an unread row has a dot before its senders, a read one has none', [unread.dot, second.dot], [true, false]);
const names = (sel) => page.evaluate((s) => [...document.querySelectorAll(s + ' .yW [email]')].map((el) => `${el.className} ${getComputedStyle(el).fontWeight}`), sel);
check("in an unread conversation only the senders of the unread mail are in bold, as in Gmail's own row", await names(`#tidings-list [data-tidings-row="${idOf(49)}"]`), ['yP 400', 'zF 700']);
check("in a label's bundle the rows do not show that label's own chip, only their others", [first.chips, second.chips], [['Work'], ['Work']]);
// The row under the mouse.
const at = await page.evaluate((id) => {
  const box = document.querySelector(`#tidings-list [data-tidings-row="${id}"]`).getBoundingClientRect();
  return [box.left + box.width / 2, box.top + box.height / 2];
}, idOf(55));
await page.mouse.move(at[0], at[1]);
await settled(page);
[first, second, third] = await shown([59, 57, 55]);
check('the row under the mouse has the tint the structure in use gives it', [third.colour, oldHover, second.colour], [HOVER, HOVER, CLEAR]);
await page.mouse.move(2, 2);
// Two rows ticked, one under the other (a click on each one's box).
for (const n of [57, 55]) await page.evaluate((id) => document.querySelector(`#tidings-list [data-tidings-row="${id}"] [role="checkbox"]`).click(), idOf(n));
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row].x7').length === 2);
await settled(page);
[first, second, third] = await shown([59, 57, 55]);
check('ticked rows have their tint and join into one block', [second.colour, third.colour, second.corners, third.corners, first.colour], [TICKED, TICKED, '12px 0px', '0px 12px', CURSOR]);
await press('j');
await settled(page);
[first, second, third] = await shown([59, 57, 55]);
check('the cursor on a ticked row is a shade deeper', [second.colour, third.colour, (await sight(page)).cursor], [BOTH, TICKED, [idOf(57)]]);
// The same sample rows on the page of the structure in use and in our list.
const newLook = await looks(page, 'new');
check('the sample rows look as on the page of the structure in use', newLook.light, oldLook.light);
check('and in the dark colours', newLook.dark, oldLook.dark);
check('and with the keys in the panel of bundles', newLook.panel, oldLook.panel);
check('and with the keys in the panel in the dark colours', newLook.panelDark, oldLook.panelDark);
const tints = (look) => ['read', 'cursor', 'ticked', 'both'].map((name) => look[name].row.backgroundColor);
check('(the sample says something: the tints of the approved design, other ones in the dark, the cursor unmarked from the panel)', [tints(newLook.light), tints(newLook.dark).some((c, i) => i > 0 && c === tints(newLook.light)[i]), tints(newLook.panel), newLook.light.table, newLook.light.files.clip !== null, newLook.light.read.clip, newLook.light.read.chips, newLook.light.unread.dot !== null], [
  [CLEAR, CURSOR, TICKED, BOTH],
  false,
  [CLEAR, CLEAR, TICKED, TICKED],
  { marginLeft: '8px', marginRight: '8px', short: 16 },
  true,
  null,
  [false, true],
  true,
]);
// The keys in the panel: no row of ours is marked, a ticked one keeps its tint.
await press('ArrowLeft');
await until(page, () => !!document.getElementById('tidings-panel')?.shadowRoot?.querySelector('aside.focused'));
await settled(page);
[first, second, third] = await shown([59, 57, 55]);
check('with the keys in the panel no row shows the cursor', [(await sight(page)).cursor, first.colour, second.colour, third.colour], [[], CLEAR, TICKED, TICKED]);
await press('ArrowRight');
await until(page, () => !document.getElementById('tidings-panel')?.shadowRoot?.querySelector('aside.focused'));
// The whole inbox: every chip shows.
await toInbox(page);
await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
[first] = await shown([59]);
check('in the whole inbox a row shows all its chips', first.chips, ['Newsletters', 'Work']);
check('the light page says nothing of a dark theme', await page.evaluate(() => document.documentElement.getAttribute('data-tidings-theme')), null);

// ---- Gmail in a dark theme ----
await open('1', {}, 'div.bkK > div.nH { background: #1f1f1f; color: #e3e3e3; }');
await stageIs(page, 'list');
await settled(page);
[first, second] = await shown([60, 59]);
check("in Gmail's dark theme our rows take the dark colours", [await page.evaluate(() => document.documentElement.getAttribute('data-tidings-theme')), first.colour, second.colour], ['dark', newLook.dark.cursor.row.backgroundColor, CLEAR]);

report(b.errs);
await b.close();
