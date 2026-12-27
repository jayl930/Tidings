/**
 * The buttons over an email in a column that is a little too narrow for them
 * (oneLine.ts): how close they get, and what stands on Gmail's bar for it.
 * The page has no layout here: a small one is made of the same spaces. In a
 * real browser: e2e/v2-parity.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { closer, CLOSE, keepOneLine, oneLineCss } from './oneLine';

describe('how close the buttons get', () => {
  it('not at all where they fit, or would not fit however close', () => {
    expect(closer(0, 10, 2)).toBeNull();
    expect(closer(-30, 10, 2)).toBeNull();
    // (8px at each of 10 sides, 16px at each of 2 gaps.)
    expect(closer(113, 10, 2)).toBeNull();
    expect(closer(112, 10, 2)).toEqual({ side: 4, gap: 4 });
  });

  it('first the space beside each icon goes, down to 4px, then the one between two groups', () => {
    expect(closer(15, 10, 2)).toEqual({ side: 10.5, gap: 20 });
    expect(closer(80, 10, 2)).toEqual({ side: 4, gap: 20 });
    expect(closer(90, 10, 2)).toEqual({ side: 4, gap: 15 });
    // Never a part of a pixel too wide.
    expect(closer(1, 3, 0)).toEqual({ side: 11.6, gap: 20 });
  });
});

/** Before the first icon, and at the end of each group, px: Gmail's own, whatever the spaces are. */
const LEAD = 12;
const END = 8;

/** A bar with two groups of buttons, 3 and 2, laid out by the spaces that hold on it, on a second line where `room` is too little for them (`never`: always on two). */
function bar(room: number, { never = false } = {}) {
  const doc = new Window().document as unknown as Document;
  const group = (n: number, more = ''): string => `<div class="G-Ni${more}">${'<div class="T-I"></div>'.repeat(n)}</div>`;
  doc.body.innerHTML = `<div class="aeH"><div class="G-tF">${group(3, ' G-aE')}${group(2)}</div></div>`;
  const at = doc.querySelector<HTMLElement>('.aeH')!;
  const buttons = [...doc.querySelectorAll<HTMLElement>('.T-I')];
  const space = (name: string, own: number): number => (at.hasAttribute(CLOSE) ? parseFloat(at.style.getPropertyValue(name)) : own);
  const side = (): number => space('--tidings-acts-side', 12);
  const gap = (): number => space('--tidings-acts-gap', 20);
  const count = (g: Element): number => g.children.length;
  const state = { room };
  doc.defaultView!.getComputedStyle = ((el: HTMLElement) => ({ marginLeft: `${-side()}px`, marginRight: el.matches('.G-aE') ? `${gap()}px` : '0px' })) as unknown as typeof getComputedStyle;
  /** From the bar's left edge to the end of the last icon. */
  const wide = (): number => LEAD + 5 * 20 + (2 * 5 - 2 - 1) * side() + gap() + END;
  const wraps = (): boolean => never || wide() > state.room;
  /** Where a group begins. (On two lines each line is put to the right.) */
  const from = (g: Element): number => (wraps() ? 34 : 0) + LEAD - side() + (g.previousElementSibling ? 3 * (20 + 2 * side()) + END + gap() - side() : 0);
  (doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement).getBoundingClientRect = function (this: HTMLElement): DOMRect {
    if (this === at) return { left: 0 } as DOMRect;
    if (this.matches('.G-tF')) return { left: LEAD } as DOMRect;
    if (this.matches('.G-Ni')) return { width: count(this) * (20 + 2 * side()) + END, right: from(this) + count(this) * (20 + 2 * side()) + END } as DOMRect;
    const group = this.parentElement!;
    const left = from(group) + side() + [...group.children].indexOf(this) * (20 + 2 * side());
    return { top: this === buttons.at(-1) && wraps() ? 24 : 0, left, right: left + 20 } as DOMRect;
  };
  let stood = 0;
  return { state, wide, fit: () => keepOneLine(at, buttons, state.room, () => void stood++), marks: () => [at.hasAttribute(CLOSE), at.style.cssText], stood: () => stood };
}
/** All of them as Gmail has them: 100 of icons, 7 sides, one gap, and what is Gmail's own. */
const OWN = LEAD + 100 + 7 * 12 + 20 + END;

describe('the bar', () => {
  it("has Gmail's own spaces where there is room", () => {
    const b = bar(OWN);
    b.fit();
    expect(b.marks()).toEqual([false, '']);
  });

  it('gets on one line where there is a little too little, and has its own spaces back with more room', () => {
    const b = bar(OWN - 20);
    b.fit();
    expect(b.marks()[0]).toBe(true);
    expect(b.wide()).toBeLessThanOrEqual(OWN - 20);
    expect(b.wide()).toBeGreaterThan(OWN - 23);
    const close = b.marks();
    // Looked at again it stays as it is, and with other room it is reckoned from Gmail's own spaces.
    b.fit();
    expect(b.marks()).toEqual(close);
    b.state.room = OWN - 60;
    b.fit();
    expect(b.wide()).toBeLessThanOrEqual(OWN - 60);
    b.state.room = OWN;
    b.fit();
    expect(b.marks()).toEqual([false, '']);
  });

  it("keeps Gmail's spaces on two lines: where no space is little enough, and where it is on two all the same", () => {
    for (const b of [bar(OWN - 90), bar(OWN - 20, { never: true })]) {
      b.fit();
      expect(b.marks()).toEqual([false, '']);
      expect(b.stood()).toBeGreaterThan(0);
    }
  });

  it('is laid out by its rules only while it is marked', () => {
    expect(oneLineCss('BAR').trim().split('\n').every((line) => line.startsWith(`BAR[${CLOSE}] .G-tF `))).toBe(true);
  });
});
