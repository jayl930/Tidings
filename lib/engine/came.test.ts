/** Which menu of Gmail's a press brought, by what the page says of each before it and after. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { Came, inView, SURE_MS } from './came';

function page(...menus: string[]): { doc: Document; all: () => HTMLElement[]; sized: (on: boolean) => void } {
  const win = new Window();
  const doc = win.document as unknown as Document;
  doc.head.innerHTML = '<style>.shut { display: none; } .out { visibility: hidden; } .clear { opacity: 0; } .veil div { visibility: hidden !important; }</style>';
  doc.body.innerHTML = menus.map((cls) => `<div role="menu" class="${cls}"></div>`).join('');
  return {
    doc,
    all: () => [...doc.querySelectorAll<HTMLElement>('body > div[role="menu"]')],
    sized: (on) => void (doc.documentElement.getBoundingClientRect = () => ({ width: on ? 1000 : 0, height: 0 }) as DOMRect),
  };
}
const add = (doc: Document, cls: string): HTMLElement => {
  const el = Object.assign(doc.createElement('div'), { className: cls });
  el.setAttribute('role', 'menu');
  doc.body.append(el);
  return el;
};

describe('the menu a press brought', () => {
  it('is one that is new in the page', () => {
    const { doc, all } = page('brx shut');
    const came = new Came(all);
    expect(came.menu('snooze', 500)).toBe(null);
    const el = add(doc, 'brx');
    expect(came.menu('snooze', 0)).toBe(el);
  });

  it.each(['shut', 'out', 'clear'])('is one that was there and %s, once that is taken off it, until it is so again', (how) => {
    const { all } = page(`brx ${how}`);
    const came = new Came(all);
    const el = all()[0]!;
    expect(came.menu('snooze', 1000)).toBe(null);
    el.className = 'brx';
    expect([came.menu('snooze', 0), came.open(el)]).toEqual([el, true]);
    el.className = `brx ${how}`;
    expect(came.open(el)).toBe(false);
  });

  it('is closed once it is transparent, also where it was made by the press, but not while it is on its way', () => {
    const { doc, all } = page();
    const came = new Came(all);
    const el = add(doc, 'brx clear');
    expect([came.menu('snooze', 0), came.open(el)]).toEqual([el, true]);
    el.className = 'brx';
    expect(came.open(el)).toBe(true);
    el.className = 'brx clear';
    expect(came.open(el)).toBe(false);
  });

  it('is one with no size that got one', () => {
    const { all, sized } = page('brx');
    sized(true);
    const el = all()[0]!;
    const came = new Came(all);
    expect([inView(el), came.menu('snooze', 1000)]).toEqual([false, null]);
    el.getBoundingClientRect = () => ({ width: 200, height: 100 }) as DOMRect;
    expect([inView(el), came.menu('snooze', 0)]).toEqual([true, el]);
  });

  it('is one that stood there all along only where it is known to be that button\'s, and a moment after the press', () => {
    const { all } = page('brx', 'x');
    const [snooze, other] = all() as [HTMLElement, HTMLElement];
    const came = new Came(all);
    expect([came.menu('snooze', SURE_MS - 1), came.menu('snooze', SURE_MS), came.menu(null, 5000), came.menu(other, SURE_MS)]).toEqual([null, snooze, null, other]);
  });

  it("is never one that is another button's", () => {
    const { doc, all } = page('aX1 shut');
    const came = new Came(all);
    // (The label menu comes back on show by itself.)
    all()[0]!.className = 'aX1';
    add(doc, 'aX2');
    expect([came.menu('snooze', 1000), came.menu(null, 1000)]).toEqual([null, null]);
    const el = add(doc, 'brx');
    expect(came.menu('snooze', 0)).toBe(el);
  });

  it.each(['shut', 'out'])('is taken by what is written on it while our own style sheet hides all of them (closed: %s)', (how) => {
    const { doc, all } = page(`x ${how}`, 'y');
    const came = new Came(all, true);
    doc.body.className = 'veil';
    const [el, stood] = all() as [HTMLElement, HTMLElement];
    expect(came.menu(null, 0)).toBe(null);
    el.className = 'x';
    expect([inView(el), came.menu(null, 0), came.open(el)]).toEqual([false, el, true]);
    el.className = `x ${how}`;
    expect([came.open(el), came.menu(stood, SURE_MS)]).toEqual([false, stood]);
  });
});
