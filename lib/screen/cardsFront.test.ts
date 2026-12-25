/**
 * What shows in front of what while rows and cards of Home leave: a row in
 * front of the card it leaves, and behind the one that closes up over its
 * place. Here the numbers the page is given for it; what the rules make of
 * them is in lib/engine/cards.test.ts, and the picture in
 * e2e/v2-cards-motion.mjs.
 */
import { describe, expect, it } from 'vitest';
import { INBOX, type Facts } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts>): Facts => mail(t(n), [], more);

/** Home with two cards of two, on a page where a row has a height and the browser can move things. */
function home(): AppWorld {
  const w = appWorld([m(6, { starred: true }), m(5, { starred: true }), m(4, { important: true }), m(3, { important: true })], { home: true, quirks: { bySelf: 0 } });
  const proto = w.gmail.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => 400 });
  proto.getBoundingClientRect = () => ({ top: 0, bottom: 40, height: 40 }) as DOMRect;
  proto.animate = () => ({ startTime: null, cancel: () => {} }) as unknown as Animation;
  w.sched.advance(10_000);
  return w;
}
/** How far in front each row is that is leaving. */
const front = (w: AppWorld): string[] => [...w.gmail.doc.querySelectorAll<HTMLElement>('#tidings-list [aria-hidden="true"] > table')].map((x) => x.style.zIndex);
const cards = (w: AppWorld): number => w.gmail.doc.querySelectorAll('#tidings-list .tidings-card:not(.tidings-card-leaves)').length;

describe('rows that leave Home', () => {
  it('show in front of the card they leave and behind the next one, and behind them all when their card goes too', () => {
    const w = home();
    const trash = (n: number): void => void w.app.core.actOn([t(n)], { type: 'trash' });
    expect([cards(w), front(w)]).toEqual([2, []]);
    trash(5);
    expect([cards(w), front(w)]).toEqual([2, ['1']]);
    w.sched.advance(1_000);
    trash(3);
    expect([cards(w), front(w)]).toEqual([2, ['2']]);
    w.sched.advance(20);
    trash(4);
    expect([cards(w), front(w)]).toEqual([1, ['0', '0']]);
    w.sched.advance(1_000);
    expect(front(w)).toEqual([]);
    w.dispose();
  });

  it('have no such number in a plain list', () => {
    const w = home();
    w.app.core.show(INBOX);
    w.app.core.actOn([t(5)], { type: 'archive' });
    expect(front(w)).toEqual(['']);
    w.dispose();
  });
});
