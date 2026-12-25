/**
 * The cards of our list, on a page: what stands where, what of it is in
 * motion, and that the body of our list has rows in it and nothing else.
 * How they look is tried in a real browser beside the structure in use
 * (e2e/v2-cards.mjs); here: what the rules say, and what is on the page.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { CARDED, CardLayer, cardsCss } from './cards';
import type { Frame } from './copy';
import { FIRST, type Card } from './places';
import type { Slide } from './slides';

const card = (id: string, rows: number, name = id.toUpperCase()): Card => ({ id, name, rows });
const down = (from: number): Slide => ({ what: 'down', from, to: 0, ms: 200, delay: 50, curve: 'ease', at: null });
const seen: Slide = { what: 'seen', from: 1, to: 0, ms: 160, delay: 0, curve: 'ease', at: null };
const none = new Map<string, { acts: readonly Slide[] }>();

/** The frame of our list with `n` rows in it. */
function scene(n: number) {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  const doc = win.document as unknown as Document;
  doc.body.innerHTML = '<div id="root"><div id="scroller"><div id="in"><table><tbody></tbody></table></div></div></div>';
  const at = (sel: string): HTMLElement => doc.querySelector<HTMLElement>(sel)!;
  const frame: Frame = { root: at('#root'), scroller: at('#scroller'), body: at('tbody'), narrower: null, cards: null };
  const rows = Array.from({ length: n }, () => doc.createElement('tr'));
  frame.body.append(...rows);
  const layer = new CardLayer(frame);
  const cards = (): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>('.tidings-card')];
  return {
    doc,
    frame,
    rows,
    layer,
    cards,
    /** The cards that show, each by what its heading says and the numbers its place follows from: which card it is, the rows above it, the rows in it. */
    said: (): string[] =>
      cards()
        .filter((c) => c.style.display !== 'none')
        .map((c) => [...[...c.querySelectorAll('[role="heading"] > *')].map((x) => x.textContent), ...['nth', 'above', 'rows'].map((x) => c.style.getPropertyValue(`--tidings-card-${x}`))].join(' ')),
    first: (): (string | null)[] => rows.map((r) => r.getAttribute(FIRST)),
    more: (c: HTMLElement): string | null => (c.classList.contains('tidings-card-apart') ? c.style.getPropertyValue('--tidings-card-more') : null),
  };
}

describe('the cards of our list', () => {
  it('stand behind the rows, which stay the only children of the body of the list', () => {
    const s = scene(5);
    s.layer.draw([card('a', 2, 'Unread'), card('b', 1, 'Starred'), card('c', 2, 'Other')], false);
    expect([...s.frame.body.children]).toEqual(s.rows);
    expect(s.said()).toEqual(['Unread 2 0 0 2', 'Starred 1 1 2 1', 'Other 2 2 3 2']);
    // The room for the headings is on the first row of each.
    expect(s.first()).toEqual(['top', null, 'next', 'next', null]);
    expect([s.frame.root.classList.contains(CARDED), s.frame.cards?.length]).toEqual([true, 3]);
    // Before everything else that stands beside the rows' table.
    expect([...s.doc.querySelector('#in')!.children].map((el) => el.tagName)).toEqual(['DIV', 'TABLE']);
  });

  it('are the same ones when their rows and names change, and one that has no row any more is gone', () => {
    const s = scene(3);
    s.layer.draw([card('a', 1), card('b', 1), card('c', 1)], false);
    const [a, , c] = s.cards();
    s.rows[1]!.remove();
    s.layer.draw([card('a', 1, 'Renamed'), card('c', 1)], false);
    expect(s.cards()).toEqual([a, c]);
    expect(s.said()).toEqual(['Renamed 1 0 0 1', 'C 1 1 1 1']);
    expect([s.rows[0], s.rows[2]].map((r) => r!.getAttribute(FIRST))).toEqual(['top', 'next']);
  });

  it('leave nothing behind in a plain list', () => {
    const s = scene(3);
    const before = s.doc.body.innerHTML;
    s.layer.draw([card('a', 1), card('b', 2)], false);
    s.layer.draw(null, false);
    expect(s.doc.body.innerHTML.replace(/ class=""/g, '')).toBe(before);
    expect(s.frame.cards).toBeNull();
    s.layer.draw([card('a', 1), card('b', 2)], false);
    s.layer.stop();
    expect(s.doc.body.innerHTML.replace(/ class=""/g, '')).toBe(before);
  });

  it('glide as one where both edges go the same way', () => {
    const s = scene(2);
    s.layer.draw([card('a', 1), card('b', 1)], false);
    const way = down(40);
    const b = s.cards()[1]!;
    expect(s.layer.moving(new Map([['head:b', { acts: [way] }], ['foot:b', { acts: [way] }]]), none)).toEqual([{ el: b, acts: [way] }]);
    expect(s.more(b)).toBeNull();
  });

  it('are as high as their rows show: the box goes along with the lower edge and is cut off at the upper one', () => {
    const s = scene(3);
    s.layer.draw([card('a', 2), card('b', 1)], false);
    const [a, b] = s.cards() as [HTMLElement, HTMLElement];
    const box = (c: HTMLElement): HTMLElement => c.querySelector<HTMLElement>('.tidings-card-box')!;
    // A row left the first card: its heading stays, its lower edge comes up by a row, from lower than it stands.
    const way = down(40);
    expect(s.layer.moving(new Map([['foot:a', { acts: [way] }]]), none)).toEqual([{ el: box(a), acts: [way], against: undefined }]);
    expect(s.more(a)).toBe('40px');
    // A row came back in it: the lower edge goes down from higher up, and there is nothing to draw beyond it.
    const room = down(-40);
    s.layer.moving(new Map([['foot:a', { acts: [room] }]]), none);
    expect(s.more(a)).toBe('0px');
    // At the end of a scrolled list the heading comes down and the lower edge stays: what the card does is undone on the box.
    expect(s.layer.moving(new Map([['head:b', { acts: [room] }]]), none)).toEqual([
      { el: b, acts: [room] },
      { el: box(b), acts: [], against: room },
    ]);
    expect([s.more(a), s.more(b)]).toEqual([null, '40px']);
    // Both, each its own way: as far as the two can be apart.
    const [up, low] = [down(-40), down(80)];
    s.layer.moving(new Map([['head:b', { acts: [up] }], ['foot:b', { acts: [low] }]]), none);
    expect(s.more(b)).toBe('120px');
    // It is over.
    expect(s.layer.moving(none, none)).toEqual([]);
    expect([s.more(a), s.more(b)]).toEqual([null, null]);
  });

  it('go with their last row: out of sight until they are said to be leaving, behind the others, and gone when they are not any more', () => {
    const s = scene(3);
    s.layer.draw([card('a', 1), card('b', 1), card('c', 1)], false);
    const [a, b, c] = s.cards();
    s.rows[1]!.remove();
    s.layer.draw([card('a', 1), card('c', 1)], true);
    // (The page is asked how far our list goes in between.)
    expect(s.said()).toEqual(['A 1 0 0 1', 'C 1 1 1 1']);
    const leaving = new Map([['head:b', { acts: [seen], top: 108 }], ['foot:b', { acts: [seen], top: 200 }]]);
    expect(s.layer.moving(none, leaving)).toEqual([{ el: b, acts: [seen], leaves: true }]);
    // It says what it said, and stands where it stood.
    expect(s.said()).toEqual(['B 1 1 1 1', 'A 1 0 0 1', 'C 1 1 1 1']);
    expect([b!.style.top, s.cards()]).toEqual(['108px', [b, a, c]]);
    expect([a, b, c].map((x) => x!.classList.contains('tidings-card-leaves'))).toEqual([false, true, false]);
    // How far in front a row shows that leaves one of them: each before its own, and behind the one below that.
    expect(['a', 'b', 'c'].map((id) => s.layer.front(id))).toEqual([1, 0, 2]);
    s.layer.moving(none, none);
    expect(s.cards()).toEqual([a, c]);
  });

  it('come back as they are when they are still leaving', () => {
    const s = scene(2);
    s.layer.draw([card('a', 1), card('b', 1)], false);
    const [a, b] = s.cards();
    s.rows[1]!.remove();
    s.layer.draw([card('a', 1)], true);
    s.layer.moving(none, new Map([['head:b', { acts: [seen], top: 108 }]]));
    s.frame.body.append(s.rows[1]!);
    s.layer.draw([card('a', 1), card('b', 1)], true);
    expect(s.cards()).toEqual([a, b]);
    expect([b!.style.top, b!.style.display, b!.classList.contains('tidings-card-leaves')]).toEqual(['', '', false]);
    expect(s.said()).toEqual(['A 1 0 0 1', 'B 1 1 1 1']);
  });

  it('that are leaving are gone at once when nothing is to move any more', () => {
    const s = scene(2);
    s.layer.draw([card('a', 1), card('b', 1)], false);
    s.rows[1]!.remove();
    s.layer.draw([card('a', 1)], true);
    s.layer.moving(new Map([['foot:a', { acts: [down(40)] }]]), new Map([['head:b', { acts: [seen], top: 108 }]]));
    expect([s.cards().length, s.more(s.cards()[1]!)]).toEqual([2, '40px']);
    s.layer.still();
    expect([s.said(), s.more(s.cards()[0]!)]).toEqual([['A 1 0 0 1'], null]);
  });
});

describe('the look of the cards', () => {
  const css = cardsCss();
  /** What the rules with exactly this selector set. */
  const of = (selector: string): string =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((r) => r[1]!.split(',').some((x) => x.trim() === selector))
      .map((r) => r[2]!.replace(/\s+/g, ' ').trim())
      .join(' ');
  const L = '#tidings-list';
  const DARK = 'html[data-tidings-theme="dark"] #tidings-list';

  it('is that of the structure in use: 16px from the edge of the list, 8px more to the rows, 16px round', () => {
    expect(of(`${L} .${CARDED} table.F.zt`)).toBe('position: relative; z-index: 999; margin: 0 24px; width: calc(100% - 48px) !important; background: transparent !important;');
    expect(of(`${L} .tidings-card`)).toContain('left: 16px; right: 16px;');
    // As high as a heading, its rows and the 8px under them; each card 68px and the rows above it further down.
    expect(of(`${L} .tidings-card`)).toContain('top: calc(var(--tidings-card-above) * var(--tidings-row-high, 40px) + var(--tidings-card-nth) * 68px);');
    expect(of(`${L} .tidings-card`)).toContain('height: calc(var(--tidings-card-rows) * var(--tidings-row-high, 40px) + 52px);');
    expect(of(`${L} .tidings-card-box`)).toContain('border-radius: 16px;');
    expect(of(`${L} .${CARDED} tr.zA[${FIRST}="top"]`)).toBe('margin-top: 44px;');
    expect(of(`${L} .${CARDED} tr.zA[${FIRST}="next"]`)).toBe('margin-top: 68px;');
    expect(of(`${L} .${CARDED} table.F.zt > tbody`)).toBe('display: flex !important; flex-direction: column; padding-bottom: 24px;');
  });

  it('has its colours, and the dark ones in a dark theme, also for the marks of the rows', () => {
    expect(of(L)).toBe('--tidings-card-tint: #f6f8fc; --tidings-card-ink: #1f1f1f; --tidings-card-faint: #444746;');
    // (The tint is what #ffffff0f makes of the ground, but nothing shows through it.)
    expect(of(DARK)).toBe('--tidings-card-tint: color-mix(in srgb, #fff 5.88%, var(--tidings-card, #1f1f1f)); --tidings-card-ink: #e3e3e3; --tidings-card-faint: #c4c7c5;');
    expect(of(`${L} .${CARDED}`)).toBe('--tidings-row-hover: #e9eef6; --tidings-row-cursor: #e3e9f2;');
    expect(of(`${DARK} .${CARDED}`)).toBe('--tidings-row-hover: #ffffff14; --tidings-row-cursor: #ffffff1a;');
    // Every row is round there: ticked ones next to each other do not join.
    expect(of(`${L} .${CARDED} tr.zA`)).toBe('border-radius: 12px !important;');
  });

  it('has the ones that leave at the back, then the others from the top down, then the rows; and none of that is about the rest of the page', () => {
    expect(of(`${L} .tidings-card`)).toContain('z-index: calc(var(--tidings-card-nth) + 1);');
    expect(of(`${L} .tidings-card-leaves`)).toBe('z-index: 0;');
    expect(css.indexOf(`${L} .tidings-card-leaves {`)).toBeGreaterThan(css.indexOf(`${L} .tidings-card {`));
    expect(of(`${L} .${CARDED} .tidings-card-ground`)).toBe('isolation: isolate;');
    const s = scene(1);
    s.layer.draw([card('a', 1)], false);
    expect(s.doc.querySelector('.tidings-card-ground')?.id).toBe('in');
  });

  it('has headings no click and no selection lands on', () => {
    expect(of(`${L} .tidings-card-layer`)).toContain('height: 0; pointer-events: none; user-select: none;');
  });
});
