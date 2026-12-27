/**
 * A tab opened on an email of the inbox that does not stand on the first page
 * of Gmail's list, as the user sees it. No list Gmail has shown says whose
 * mail it is: only its own head does (lib/engine/ownHead.ts). The whole of
 * the new structure on Gmail's page (lib/fakepage), and what is in sight is
 * looked at at every single moment.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail(t(n), labels, { unread: true, ...more });
/** Eight in the inbox, on pages of three, and one that was archived. */
const MAILS = [m(9, [], { inbox: false }), m(8), m(7, ['Work']), m(6), m(5), m(4, ['Work']), m(3), m(2), m(1)];
const at = (n: number): string => 'inbox/' + gmailLongId(t(n));

const doc = (w: AppWorld): Document => w.gmail.doc;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
/** What the user has in front of them: our list, what of Gmail's stands there, or both. */
function sight(w: AppWorld): string {
  const { gmail } = w;
  const its = gmail.onShow === 'reader' ? `email ${num(gmail.opened)}` : gmail.onShow === null ? 'nothing' : gmail.onShow === 'other' ? 'another view' : "Gmail's list";
  const s = stage(w);
  if (s === 'boot') return gmail.onShow === null ? 'nothing' : `an empty page over ${its}`;
  if (s === 'list' || s === 'list-split') return 'our list';
  return s === 'read-split' ? `our list and ${its}` : its;
}
/** The app in a tab opened on `hash`, with everything the user gets to see, each thing as it comes on show. */
function tab(hash: string, o: AppWorldOptions = {}, mails = MAILS): { w: AppWorld; seen: string[] } {
  const w = appWorld(mails, { page: 3, ...o, at: hash, quirks: { bySelf: 0, ...o.quirks } });
  const seen: string[] = [];
  let last = '';
  w.sched.onMoment = () => {
    const now = sight(w);
    if (now !== last) seen.push((last = now));
  };
  return { w, seen };
}
/** What came on show since the last time this was asked. */
const since = (seen: string[]): string[] => seen.splice(0);
/** A key, down and up. True: Gmail got to hear of it. */
function key(w: AppWorld, k: string): boolean {
  let heard = false;
  const hear = (): void => void (heard = true);
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keypress', 'keyup']) {
    doc(w).body.addEventListener(type, hear);
    doc(w).body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
    doc(w).body.removeEventListener(type, hear);
  }
  return heard;
}
const view = (w: AppWorld): string => {
  const { open, guest, cursor } = w.app.core.view;
  return `reads ${num(open)}, guest ${num(guest)}, cursor ${num(cursor)}`;
};
/** The rows of our list, and the one the cursor is on. */
const rows = (w: AppWorld): string => [...doc(w).querySelectorAll<HTMLElement>(`#tidings-list [${ROW}]`)].map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe.each([
  ['alone on show', false],
  ['in the split layout', true],
])("a tab opened on an email of the inbox's second page, %s", (_, split) => {
  const EMPTY = 'an empty page over ';
  /** (`late`: its chips are not there when it is back, and nothing was noted in this browser: nobody knows yet that it is in the inbox.) */
  const comes = (n: number, late = false): string[] => ['nothing', `${EMPTY}email ${n}`, `${EMPTY}Gmail's list`, ...(late || !split ? [`email ${n}`] : []), ...(split ? [`our list and email ${n}`] : [])];

  it('that email is the one being read, in the place an email has, as one of the first page is', () => {
    const { w, seen } = tab(at(4), { split });
    w.sched.advance(60_000);
    expect(since(seen)).toEqual(comes(4, true));
    expect([view(w), rows(w)]).toEqual(['reads 4, guest none, cursor 4', '8 7 6']);
    expect([w.gmail.address, w.gmail.did, w.app.engine.broken]).toEqual([at(4), [], false]);
    w.dispose();
  });

  it.each([1, 2, 3])('wherever its page is, and however long Gmail takes over its list: email %i', (n) => {
    const { w, seen } = tab(at(n), { split, seed: n });
    w.gmail.listAfter = 2_500;
    w.sched.advance(60_000);
    expect(since(seen)).toEqual(comes(n));
    expect([view(w), w.gmail.address]).toEqual([`reads ${n}, guest none, cursor ${n}`, at(n)]);
    w.dispose();
  });

  it.each(['Escape', 'u'])('is closed by %s at once: our list, and its row under the cursor as soon as the page with it is read', (by) => {
    const { w, seen } = tab(at(4), { split });
    w.sched.advance(10_000);
    since(seen);
    expect([key(w, by), sight(w), rows(w)]).toEqual([false, 'our list', '8 7 6']);
    w.sched.advance(30_000);
    // (Gmail stands on the page of the next mail by then, behind our list: lib/engine/ahead.ts.)
    expect([since(seen), rows(w), view(w), w.gmail.address]).toEqual([['our list'], '8 7 6 5 4* 3 2 1', 'reads none, guest none, cursor 4', 'inbox/p2']);
    expect([w.app.runner.idle(), w.app.core.facts(t(4))!.labels]).toEqual([true, ['Work']]);
    w.dispose();
  });

  // (4 stands in the middle of the second page, 5 is its first one, 3 its last one.)
  it.each([
    [4, 'j', 3],
    [4, 'k', 5],
    [5, 'k', 6],
    [3, 'j', 2],
    [4, 'jj', 2],
    [4, 'kkk', 7],
    [2, 'k', 3],
    [1, 'k', 2],
    [4, 'jk', 4],
  ])('email %i, %s: the inbox is read until it is known where that leads, and no other email comes up on the way', (n, keys, to) => {
    for (const seed of [1, 2, 3]) {
      const { w, seen } = tab(at(n), { split, seed });
      w.sched.advance(10_000);
      since(seen);
      for (const k of keys) expect(key(w, k)).toBe(false);
      w.sched.advance(30_000);
      expect([view(w), sight(w)], `seed ${seed}`).toEqual([`reads ${to}, guest none, cursor ${to}`, split ? `our list and email ${to}` : `email ${to}`]);
      expect(since(seen).filter((s) => /^email|and email/.test(s) && !s.endsWith(`email ${n}`) && !s.endsWith(`email ${to}`)), `seed ${seed}`).toEqual([]);
      const drawn = rows(w).replace('*', '').split(' ').map(Number);
      expect(drawn, `seed ${seed}`).toEqual([...drawn].sort((a, b) => b - a));
      expect(w.gmail.address, `seed ${seed}`).toBe(at(to));
      const read = w.gmail.order.filter((id) => !w.gmail.box.get(id)!.unread).map(num);
      expect(read.sort(), `seed ${seed}`).toEqual([...new Set([n, to])].map(String).sort());
      w.dispose();
    }
  });

  it('on the way there nothing that changes mail is done, Escape is the later word, and so is a bundle', () => {
    for (const [k, was] of [['Escape', 'none'], ['e', '3']] as const) {
      const { w } = tab(at(4), { split });
      w.sched.advance(10_000);
      key(w, 'j');
      w.sched.advance(50);
      key(w, k);
      w.sched.advance(30_000);
      expect([view(w).split(',')[0], w.gmail.did], k).toEqual([`reads ${was}`, []]);
      w.dispose();
    }
    const { w } = tab(at(4), { split });
    w.sched.advance(10_000);
    key(w, 'j');
    w.app.core.show('label:Work' as never, 'panel');
    w.sched.advance(30_000);
    expect([view(w), rows(w)]).toEqual(['reads none, guest none, cursor 7', '7 4']);
    w.dispose();
  });

  it('e archives it: our list is back, for nobody knows yet which one is next; z has it back at its place', () => {
    const { w } = tab(at(4), { split });
    w.sched.advance(10_000);
    key(w, 'e');
    expect([view(w), rows(w)]).toEqual(['reads none, guest none, cursor 8', '8* 7 6']);
    w.sched.advance(30_000);
    expect([w.gmail.did.map((d) => [d.op.type, d.ids.map(num).join()]), w.gmail.box.get(t(4))!.inbox, rows(w)]).toEqual([[['archive', '4']], false, '8* 7 6 5 3 2 1']);
    key(w, 'z');
    w.sched.advance(30_000);
    expect([w.gmail.box.get(t(4))!.inbox, w.app.core.rows().map(num).join(' '), w.app.runner.idle()]).toEqual([true, '8 7 6 5 4 3 2 1', true]);
    w.dispose();
  });

  it("one that was archived is a view of Gmail's own, as before", () => {
    const { w, seen } = tab(at(9), { split });
    w.sched.advance(60_000);
    expect([since(seen).pop(), view(w).split(',').slice(0, 2).join(), stage(w)]).toEqual(['email 9', 'reads none, guest 9', 'native']);
    w.dispose();
  });
});
