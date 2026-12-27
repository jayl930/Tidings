/**
 * What an email that is up says of itself, by itself: when the core is told,
 * and when not. (On Gmail's page: lib/screen/startPaged.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import type { PortEvent } from '../core/port';
import type { Where } from './dom';
import type { Loop } from './loop';
import { OwnHead } from './ownHead';
import type { Peeking } from './peek';

const X = 'thread-f:1001';
/** An email of the inbox is up, no list has shown it, and our own list is there. */
function up() {
  const said: PortEvent[] = [];
  const g = { hash: 'inbox/FMfcgz', chips: ['Inbox', 'Work'], row: false, has: null as boolean | null, ready: true, said };
  const chip = (name: string) => ({ getAttribute: () => name });
  const doc = { querySelectorAll: () => [], getElementsByClassName: () => [], querySelector: () => null, documentElement: { lang: 'en' }, body: null };
  const head = { querySelectorAll: () => g.chips.map(chip) };
  const view = { ownerDocument: doc, querySelector: () => ({ parentElement: head, textContent: 'Subject', getAttribute: () => X }) } as unknown as HTMLElement;
  const loop = { env: { hash: () => g.hash }, say: (ev: PortEvent) => void said.push(ev) } as unknown as Loop;
  const inbox = { row: () => (g.row ? {} : undefined), has: () => g.has, knownSince: () => 0 };
  const own = new OwnHead(loop, { inbox, answers: { since: () => [] } } as unknown as Peeking, () => 7, () => g.ready);
  const look = () => own.look({ at: 'reader', id: X, view } as Where);
  return Object.assign(g, { own, look });
}

describe('an email no list has shown', () => {
  it('is in the inbox by its own chip, with its labels, and that is said once', () => {
    const g = up();
    g.look();
    expect(g.said, 'nobody is on it yet').toEqual([]);
    g.own.tell(X);
    g.look();
    expect(g.said).toEqual([{ type: 'rows', list: `id:${X}`, stamp: 7, rows: [expect.objectContaining({ id: X, inbox: true, labels: ['Work'], subject: 'Subject' })], complete: false, asked: false }]);
    expect(g.own.holds(X)).toBe(true);
  });

  it('is told of as soon as Gmail has drawn its chips, and our list can be there', () => {
    const g = up();
    Object.assign(g, { chips: [], ready: false });
    g.look();
    g.own.tell(X);
    g.chips = ['Inbox'];
    g.look();
    expect(g.said).toEqual([]);
    g.ready = true;
    g.look();
    expect(g.said.length).toBe(1);
  });

  it.each([
    ['without the chip', { chips: ['Work'] }],
    ['that has a row', { row: true }],
    ['that all of the inbox was read without', { has: false }],
    ["in another of Gmail's lists", { hash: 'starred/FMfcgz' }],
  ])('%s: nothing is said', (_, is) => {
    const g = Object.assign(up(), is);
    g.look();
    g.own.tell(X);
    g.look();
    expect([g.said, g.own.holds(X)]).toEqual([[], false]);
  });
});
