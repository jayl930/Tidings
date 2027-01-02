/**
 * The look of the rows of our own list: the rules of the approved look, for the
 * rows in our list's place and for nothing else on Gmail's page. What a browser
 * makes of them is tried in a real browser (e2e/v2-look.mjs); here: what the
 * rules say.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { cardsCss } from './cards';
import { COLUMN, DRESSED, HOST_ID, THEME } from './column';
import { NEAR, ROW_ALIGN, ROW_HIGH, ROW_INNER, SIZED } from './copy';
import { CURSOR_GLIDES } from './cursorGlide';
import { chipCss, hideChip, installLook, lookCss, removeLook } from './look';

function page(): Document {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  return win.document as unknown as Document;
}

/** Every rule of the sheet: its selectors, and what it sets. */
const RULES = [...lookCss().replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors!.split(',').map((s) => s.trim()), body: body!.replace(/\s+/g, ' ').trim() }));
/** What the rules with exactly this selector set. */
const of = (selector: string): string =>
  RULES.filter((r) => r.selectors.includes(selector))
    .map((r) => r.body)
    .join(' ');
const L = `#${HOST_ID}`;
const DARK = `html[${THEME}="dark"] ${L}`;
const G = `[${DRESSED}] ${COLUMN}`;
const DARK_G = `html[${THEME}="dark"]${G}`;
const color = (css: string, name: string) => new RegExp(`--tidings-row-${name}: ([^;]+);`).exec(css)?.[1];

describe('the look of our rows', () => {
  it("is for the rows in our own list, and for those of Gmail's own views while they are to look the same, and for nothing else on the page", () => {
    expect(RULES.length).toBeGreaterThan(10);
    // (`:where(…)`: the same, as a rule that gives way to every rule of Gmail's.)
    for (const r of RULES) for (const s of r.selectors) expect([L, G, DARK, DARK_G].some((x) => s === x || s.startsWith(x + ' ') || s.startsWith(`:where(${x} `)), s).toBe(true);
  });

  it("draws the rows of Gmail's own views in the colours, the shape and the parts of ours, and leaves to Gmail which of them it draws", () => {
    const theirs = RULES.filter((r) => r.selectors.every((s) => s.startsWith(G + ' ')));
    expect(theirs.length).toBeGreaterThan(10);
    for (const r of theirs) expect(RULES.some((x) => x.body === r.body && x.selectors.join() === r.selectors.map((s) => s.replace(G, L)).join()), r.selectors.join()).toBe(true);
    expect(theirs.some((r) => r.body.includes('content-visibility'))).toBe(false);
    for (const [ours, theirs] of [[L, G], [DARK, DARK_G]] as const) expect(RULES.some((r) => r.selectors.join() === [ours, theirs].join() && r.body.includes('--tidings-row-hover'))).toBe(true);
  });

  it('has the rules for a list in cards with it, after those of a plain one (cards.ts)', () => {
    expect(lookCss().trimEnd().endsWith(cardsCss().trimEnd())).toBe(true);
  });

  it('draws every row and tells it no height, whatever the frame they stand in says, until the height of a row is known', () => {
    expect(of(`${L} tr.zA`)).toContain('content-visibility: visible !important');
    // (With Gmail's guess left on a row, it would remember the height of a shape it no longer has.)
    expect(of(`${L} tr.zA`)).toContain('contain-intrinsic-height: none !important');
  });

  it('leaves the rows out of sight undrawn from then on, each counted as exactly as high as a row is, but never one that is said to be drawn', () => {
    const sized = `${L} .${SIZED} tr.zA:not([${NEAR}])`;
    // (Told its own height too, an undrawn row does not go by the one it remembers of another shape.)
    expect(of(sized)).toBe(`content-visibility: auto !important; contain-intrinsic-height: var(${ROW_INNER}) !important; height: var(${ROW_HIGH}) !important; box-sizing: border-box !important;`);
    // After the rule that draws every row: of two rules that both insist, the later one counts.
    const order = RULES.map((r) => r.selectors.join(', '));
    expect(order.indexOf(sized)).toBeGreaterThan(order.indexOf(`${L} tr.zA`));
  });

  it("tells the cells of a row outright what the row has for its vertical-align, so that a row in motion is styled anew alone: below every rule of Gmail's, and by name until a row was read", () => {
    // (The browser's own sheet says `td { vertical-align: inherit }`: a row whose cells take something by name has all of them
    // styled anew with every change of its own style. What a browser makes of it: e2e/v2-look.mjs.)
    const cells = `:where(${L} tr.zA) > td`;
    expect(of(cells)).toBe(`vertical-align: var(${ROW_ALIGN}, inherit);`);
    // No other rule says it of the cells, and none insists: a rule of Gmail's for a cell, whatever it is told by, still counts.
    expect(RULES.filter((r) => /vertical-align/.test(r.body)).map((r) => r.selectors.join(', '))).toEqual([cells]);
  });

  it('shows no sign of the words Gmail searched for: a row that a search of ours found looks like any other', () => {
    expect(of(`${L} tr.zA span.il`)).toBe('background: none !important; color: inherit !important; font-weight: inherit !important;');
  });

  it('has soft rows: no lines, rounded, inset 8px from the card on both sides', () => {
    expect(of(`${L} table.F.zt`)).toBe('margin: 0 8px; width: calc(100% - 16px) !important;');
    const row = of(`${L} tr.zA`);
    expect(row).toContain('background: transparent !important');
    expect(row).toContain('box-shadow: none !important');
    expect(row).toContain('border-radius: 12px');
    expect(row).toContain('transition: background-color 100ms');
    expect(of(`${L} tr.zA > td`)).toBe('background: transparent !important; box-shadow: none !important; border: 0 !important;');
    // Gmail's own cursor bar, at the left of a row, is not shown: the tint of the whole row is the cursor.
    expect(of(`${L} tr.zA td.PF > *`)).toBe('visibility: hidden !important;');
    expect(of(`${L} tr.zA td.PF::before`)).toBe('visibility: hidden !important;');
  });

  it('a row that glides apart has the card behind its tint, and the tint under that: at rest it has nothing else, and does not come to it by a way through white', () => {
    const rule = of(`${L} .tidings-grows table.F tr.zA`);
    const layers = /background: (.*) !important/.exec(rule)![1]!.split(/, (?=linear|var\(--tidings-row-own, transparent\)$)/);
    expect(layers).toEqual(['linear-gradient(var(--tidings-row-own, transparent) 0 0)', 'linear-gradient(var(--tidings-row-under, transparent) 0 0)', 'linear-gradient(var(--tidings-card, #fff) 0 0)', 'var(--tidings-row-own, transparent)']);
    expect(rule).toContain('transition: none');
  });

  it('tints the row under the mouse, the cursor and the ticks, the cursor on a ticked row a shade deeper', () => {
    expect(of(`${L} tr.zA:hover`)).toBe('background: var(--tidings-row-hover) !important;');
    expect(of(`${L} tr.zA.btb`)).toBe('background: var(--tidings-row-cursor) !important;');
    expect(of(`${L} tr.zA.x7`)).toBe('background: var(--tidings-row-picked) !important;');
    expect(of(`${L} tr.zA.x7.btb`)).toBe('background: var(--tidings-row-both) !important;');
    // In that order: the cursor counts over the mouse, a tick over the cursor, both over either.
    const order = [':hover', '.btb', '.x7', '.x7.btb'].map((s) => RULES.findIndex((r) => r.selectors.includes(`${L} tr.zA${s}`)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(4);
  });

  it('joins ticked rows that stand next to each other into one block', () => {
    expect(of(`${L} tr.zA.x7 + tr.zA.x7`)).toBe('border-top-left-radius: 0; border-top-right-radius: 0;');
    expect(of(`${L} tr.zA.x7:has(+ tr.zA.x7)`)).toBe('border-bottom-left-radius: 0; border-bottom-right-radius: 0;');
  });

  it("under the mark of the cursor's glide, which comes and goes at every step beside an email, the one rule is told by the cursor's row and not by what every row is", () => {
    // What a browser does for a mark that changes: the style of whatever below it carries the first class of a rule's last
    // part is worked out anew, whether the rule is about it or not. (e2e/v2-read-next.mjs counts the rows it does that for.)
    const under = RULES.flatMap((r) => r.selectors).filter((s) => s.includes(`.${CURSOR_GLIDES} `));
    expect(under).toEqual([`${L} .${CURSOR_GLIDES} tr.btb.zA:not(.x7)`]);
    const last = under[0]!.split(' ').at(-1)!;
    expect(/\.([\w-]+)/.exec(last)?.[1]).toBe('btb');
    // And it is the rule it was: for the cursor's row, ticked rows left out, with nothing of its own behind it and at once.
    expect(of(under[0]!)).toBe('background: transparent !important; transition: none !important;');
  });

  it('has the approved colours, and the dark ones in a dark theme', () => {
    const light = of(L);
    expect(['hover', 'cursor', 'picked', 'both', 'faint'].map((n) => color(light, n))).toEqual(['#f3f4f6', '#eef2f7', '#d3e3fd', '#c3d7fb', '#80868b']);
    const dark = of(DARK);
    expect(['hover', 'cursor', 'picked', 'both', 'faint'].map((n) => color(dark, n))).toEqual(['#ffffff14', '#ffffff1a', '#a8c7fa3d', '#a8c7fa52', '#ffffff80']);
    expect(of(`${L} tr.zA .y2`)).toBe('color: var(--tidings-row-faint) !important;');
  });

  it('marks unread mail with a dot before the senders, on one line', () => {
    expect(of(`${L} tr.zA td.yX`)).toBe('position: relative; padding-left: 14px !important;');
    // Not in the narrow rows beside an email: the names start where the subject does.
    expect([of(`${L} .Zs tr.zA td.yX`), of(`${L} .Zs tr.zE td.yX::before`)]).toEqual(['padding-left: 0 !important;', 'content: none;']);
    const dot = of(`${L} tr.zE td.yX::before`);
    for (const part of ['content: "";', 'position: absolute;', 'left: 2px;', 'top: 50%;', 'width: 5px;', 'height: 5px;', 'margin-top: -2.5px;', 'border-radius: 50%;', 'background: currentColor;']) expect(dot).toContain(part);
    // Read mail has none.
    expect(RULES.some((r) => r.selectors.some((s) => s.includes('td.yX::before') && !s.includes('tr.zE')))).toBe(false);
  });

  it("shows Gmail's own clip in its cell in place of Gmail's chips of the attachments, so that every row is as high as the next", () => {
    expect(of(`${L} tr.zA .brd`)).toBe('display: none !important;');
    expect(of(`${L} tr.zA:has(.brd) td.yf img.yE`)).toBe('display: inline !important; visibility: visible !important;');
    // (One sign for them, not two.)
    expect(RULES.filter((r) => r.selectors.some((s) => s.includes('.bog')))).toEqual([]);
  });

  it("has nothing to say about the buttons of a row: they are Gmail's own to show and to hide, Snooze among them", () => {
    expect(RULES.filter((r) => r.selectors.some((s) => /bqX|bqY|bq4|aqw/.test(s)))).toEqual([]);
  });

  it('is put on the page once, and taken off again', () => {
    const doc = page();
    installLook(doc);
    installLook(doc);
    const sheets = [...doc.querySelectorAll('style')];
    expect(sheets.length).toBe(1);
    expect(sheets[0]!.textContent).toBe(lookCss());
    hideChip(doc, 'Work');
    expect(doc.querySelectorAll('style').length).toBe(2);
    removeLook(doc);
    expect(doc.querySelectorAll('style').length).toBe(0);
  });
});

describe("a bundle's own chip", () => {
  it("is not shown on the rows of our list while that label's bundle is on screen", () => {
    expect(chipCss('Work')).toBe(`${L} tr.zA div.ar.as:has(> .at[title="Work"]) { display: none !important; }`);
    expect(chipCss(null)).toBe('');
    const doc = page();
    const INBOX = chipCss('Inbox');
    hideChip(doc, 'Work');
    const sheet = doc.querySelector('style')!;
    expect(sheet.textContent).toBe(`${chipCss('Work')}\n${INBOX}`);
    // Another bundle: the same sheet says the other label. The whole inbox: no label's chip is hidden.
    hideChip(doc, 'Clients/Acme');
    expect(doc.querySelectorAll('style').length).toBe(1);
    expect(sheet.textContent).toBe(`${chipCss('Clients/Acme')}\n${INBOX}`);
    hideChip(doc, null);
    expect(sheet.textContent).toBe(INBOX);
  });

  it('"Inbox", which Gmail writes on the rows of a search, is shown in "View all" alone: in English, and as the page calls it', () => {
    const doc = page();
    doc.body.innerHTML = '<a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#inbox">받은편지함</a>';
    const both = `${chipCss('Inbox')}\n${chipCss('받은편지함')}`;
    hideChip(doc, null);
    const sheet = doc.querySelector('style')!;
    expect(sheet.textContent).toBe(both);
    hideChip(doc, 'Work');
    expect(sheet.textContent).toBe(`${chipCss('Work')}\n${both}`);
    hideChip(doc, 'Work', true);
    expect(sheet.textContent).toBe(chipCss('Work'));
  });

  it('is named as CSS takes a text, whatever stands in the label', () => {
    expect(chipCss('Say "hi"')).toContain('[title="Say \\"hi\\""]');
    expect(chipCss('a\\b')).toContain('[title="a\\\\b"]');
    expect(chipCss('two\nlines')).toContain('[title="two\\a lines"]');
    expect(chipCss('] { color: red } x[')).toContain('[title="] { color: red } x["]');
  });
});
