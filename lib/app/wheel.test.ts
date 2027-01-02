/**
 * A turn of the wheel over our list, and the scroll that comes of it: they are
 * none of the email's, and the page is not gone through for them. Nor is it
 * for what stands in Gmail's column, at a step from email to email. (Whoever
 * keeps the email's place hears every wheel and every scroll of the page:
 * lib/engine/emailPlace.ts, emailScroll.ts; what is the email's is said by
 * lib/engine/reader.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { COLUMN, HOST_ID } from '../engine/column';
import { CARD } from '../engine/reader';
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
/** What the whole page, or this part of it, was asked for since the call. */
function asked(of: Document | Element): () => string[] {
  const said: string[] = [];
  for (const name of ['querySelector', 'querySelectorAll'] as const) {
    const ask = of[name].bind(of) as (sel: string) => unknown;
    Object.defineProperty(of, name, { configurable: true, value: (sel: string) => (said.push(sel), ask(sel)) });
  }
  return () => said;
}
function press(w: AppWorld, key: string, ms: number): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(ms);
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
      expect(n()).toEqual([]);
    });
  }

  it("nor beside an email that is up; in the email it is the user reading on, which is asked of Gmail's column alone", () => {
    const w = tab(true);
    w.app.core.open(t(4));
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(4));
    const column = w.gmail.doc.querySelector<HTMLElement>(COLUMN)!;
    const email = column.querySelector<HTMLElement>('div[role="main"] h2.hP')!.closest<HTMLElement>('div.Tm')!;
    const [page, its] = [asked(w.gmail.doc), asked(column)];
    for (let i = 0; i < 20; i++) wheel(w, row(w), scroller(w));
    expect([page(), its()]).toEqual([[], []]);
    wheel(w, email.querySelector('h2.hP')!, email);
    expect(its().length).toBeGreaterThan(0);
    expect(page()).toEqual([]);
  });
});

/**
 * Our list stands before Gmail's column in the page, with a copy of a row for every conversation. What is asked of the
 * whole page for something in that column goes through all of them first: the subject of the email that is up was asked
 * for so 13 to 16 times at every step from one email to the next (6 of the 43ms of script such a step cost beside 500
 * rows, 2027-01-02).
 */
describe('a step from one email to the next, beside our list', () => {
  /** The subject of the email that is up, or the card of Gmail's reader. */
  const ofTheReader = (sel: string): boolean => sel.includes('h2.hP') || sel.includes(CARD);

  it("asks Gmail's column for the email that is up and for the card it stands on, and never the whole page", () => {
    const w = tab(true);
    w.app.core.open(t(4));
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(4));
    const [page, its] = [asked(w.gmail.doc), asked(w.gmail.doc.querySelector<HTMLElement>(COLUMN)!)];
    press(w, 'j', 5000);
    expect(w.gmail.opened).toBe(t(3));
    expect(its().filter(ofTheReader).length).toBeGreaterThan(0);
    expect(page().filter(ofTheReader)).toEqual([]);
    // And back again, and as the email is closed.
    press(w, 'k', 5000);
    press(w, 'Escape', 5000);
    expect(w.gmail.opened).toBeNull();
    expect(page().filter(ofTheReader)).toEqual([]);
  });
});
