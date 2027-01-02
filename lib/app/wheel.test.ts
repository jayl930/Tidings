/**
 * A turn of the wheel over our list, and the scroll that comes of it: they are
 * none of the email's, and the page is not gone through for them. (Whoever
 * keeps the email's place hears every wheel and every scroll of the page:
 * lib/engine/emailPlace.ts, emailScroll.ts; what is the email's is said by
 * lib/engine/reader.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : []));

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(split: boolean): AppWorld {
  const w = appWorld(MAILS, { split, quirks: { bySelf: 0 } });
  worlds.push(w);
  w.sched.advance(10_000);
  return w;
}
/** How often the whole page was asked for something since the call. */
function asked(doc: Document): () => number {
  let n = 0;
  for (const name of ['querySelector', 'querySelectorAll'] as const) {
    const ask = doc[name].bind(doc) as (sel: string) => unknown;
    Object.defineProperty(doc, name, { configurable: true, value: (sel: string) => (n++, ask(sel)) });
  }
  return () => n;
}
/** The wheel is turned over this, and what scrolls it says so. */
function wheel(w: AppWorld, over: Element, scrolls: Element): void {
  const win = w.gmail.doc.defaultView!;
  over.dispatchEvent(new win.MouseEvent('wheel', { bubbles: true }) as unknown as Event);
  scrolls.dispatchEvent(new win.Event('scroll') as unknown as Event);
}
const ours = (w: AppWorld): HTMLElement => w.gmail.doc.getElementById(HOST_ID)!;
const row = (w: AppWorld): HTMLElement => ours(w).querySelector<HTMLElement>('tr')!;
const scroller = (w: AppWorld): HTMLElement => ours(w).querySelector<HTMLElement>('.tf')!;

describe('the wheel over our list', () => {
  for (const split of [false, true]) {
    it(`asks the page nothing with no email up (split: ${split})`, () => {
      const w = tab(split);
      const n = asked(w.gmail.doc);
      for (let i = 0; i < 20; i++) wheel(w, row(w), scroller(w));
      expect(n()).toBe(0);
    });
  }

  it('nor beside an email that is up, and in the email it is the user reading on', () => {
    const w = tab(true);
    w.app.core.open(t(4));
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(4));
    const n = asked(w.gmail.doc);
    for (let i = 0; i < 20; i++) wheel(w, row(w), scroller(w));
    expect(n()).toBe(0);
    const email = w.gmail.doc.querySelector<HTMLElement>('div[role="main"] h2.hP')!.closest<HTMLElement>('div.Tm')!;
    const before = n();
    wheel(w, email.querySelector('h2.hP')!, email);
    expect(n()).toBeGreaterThan(before);
  });
});
