/**
 * F5 on an email of a further page of the inbox, and then j or k: the email
 * next to it comes up at once, as the inbox was noted down in the tab before
 * (lib/core/lastInbox.ts). Gmail loads no list for that, and the email never
 * makes way for our list. (With nothing noted the inbox is read first:
 * lib/screen/startPaged.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { ROW_MS } from './app';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail(t(n), labels, { unread: true, ...more });
/** Eight in the inbox, on pages of three. */
const MAILS = [m(8), m(7, ['Work']), m(6), m(5), m(4, ['Work']), m(3), m(2), m(1)];

const doc = (w: SwitchWorld): Document => w.gmail.doc;
function key(w: SwitchWorld, k: string): void {
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keyup']) doc(w).body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
/** What stands where, as it changes: the stage of our screen, the email in it, and where Gmail is. */
const sight = (w: SwitchWorld): string => {
  const { onShow, opened } = w.gmail;
  return `${doc(w).documentElement.getAttribute(STAGE)}: ${onShow === 'reader' ? num(opened) : onShow === 'other' ? 'another view' : onShow === null ? 'nothing yet' : 'no email'}`;
};
function watch(w: SwitchWorld): string[] {
  const seen: string[] = [];
  w.sched.onMoment = () => {
    const now = sight(w);
    if (now !== seen.at(-1)) seen.push(now);
  };
  return seen;
}
/** A tab that was up for a while, and the same tab after F5 on the email `on`. `now`: the mailbox by then. */
function anew(on: number, o: { split?: boolean; now?: Facts[]; noted?: Facts[] } = {}): SwitchWorld {
  const { split = true, now = MAILS, noted = MAILS } = o;
  const before = switchWorld(noted, { page: 3, split });
  before.sched.advance(20_000);
  before.dispose();
  const w = switchWorld(now, { page: 3, split, beside: before, at: 'inbox/' + gmailLongId(t(on)) });
  w.sched.advance(10_000);
  expect(w.app.core.view.open).toBe(t(on));
  return w;
}
/** The rows of our list, and the one the cursor is on. */
const rows = (w: SwitchWorld): string => [...doc(w).querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');
const reads = (w: SwitchWorld): string => `reads ${num(w.app.core.view.open)}, cursor ${num(w.app.core.view.cursor)}`;

describe.each([
  ['alone on show', false, 'read'],
  ['in the split layout', true, 'read-split'],
])('the email next to one of a further page, right after F5, %s', (_, split, stage) => {
  it.each([
    ['j', 3],
    ['k', 5],
  ])('%s brings it up at once: our list never stands alone, and no list is read for it', (k, to) => {
    const w = anew(4, { split });
    const seen = watch(w);
    const from = w.gmail.address;
    key(w, k);
    w.sched.advance(400);
    expect(reads(w)).toBe(`reads ${to}, cursor ${to}`);
    w.sched.advance(20_000);
    expect(seen.filter((s, i) => i === 0 || s !== seen[i - 1])).toEqual([`${stage}: 4`, `${stage}: ${to}`]);
    expect([from, w.gmail.address]).toEqual(['inbox/' + gmailLongId(t(4)), 'inbox/' + gmailLongId(t(to))]);
    // It is read now, as every email that comes up, and no other is.
    expect(MAILS.filter((f) => !w.gmail.box.get(f.id)!.unread).map((f) => num(f.id))).toEqual([to, 4].sort((a, b) => b - a).map(String));
    w.dispose();
  });

  it('and so on, key by key, and what is done to one is done to that one', () => {
    const w = anew(4, { split });
    const seen = watch(w);
    for (const k of ['j', 'j']) {
      key(w, k);
      w.sched.advance(3000);
    }
    expect(reads(w)).toBe('reads 2, cursor 2');
    key(w, 's');
    w.sched.advance(5000);
    expect(seen).toEqual([`${stage}: 4`, `${stage}: 3`, `${stage}: 2`]);
    expect(MAILS.filter((f) => w.gmail.box.get(f.id)!.starred).map((f) => num(f.id))).toEqual(['2']);
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect(w.app.core.rows('inbox').map(num).join(' ')).toBe('8 7 6 5 4 3 2 1');
    w.dispose();
  });
});

describe('what was next to it the last time', () => {
  it('and is known not to be there any more is passed over', () => {
    // 5 has a new message since: it is on the first page now, above.
    const w = anew(4, { now: [m(5), m(8), m(7, ['Work']), m(6), m(4, ['Work']), m(3), m(2), m(1)] });
    key(w, 'k');
    w.sched.advance(3000);
    expect(reads(w)).toBe('reads 6, cursor 6');
    // From there it is the last row of the first page: that one is known to stand above it.
    key(w, 'k');
    w.sched.advance(3000);
    expect(reads(w)).toBe('reads 7, cursor 7');
    w.dispose();
  });

  it('says itself what it is, once it is up: the note is of the time before', () => {
    const w = anew(4, { now: MAILS.map((f) => (f.id === t(3) ? { ...f, labels: ['Bills'] } : f)) });
    key(w, 'j');
    w.sched.advance(5000);
    expect([reads(w), w.app.core.facts(t(3))!.labels, w.app.core.facts(t(3))!.unread]).toEqual(['reads 3, cursor 3', ['Bills'], false]);
    w.dispose();
  });

  it('nobody knows where the note does not have the email itself: the inbox is read, and the empty pane stays where the email comes up', () => {
    const w = anew(4, { noted: MAILS.filter((f) => f.id !== t(4)) });
    const seen = watch(w);
    key(w, 'j');
    w.sched.advance(30_000);
    expect(reads(w)).toBe('reads 3, cursor 3');
    expect(seen.map((s) => s.split(':')[0]).filter((s, i, all) => s !== all[i - 1])).toEqual(['list-split', 'read-split']);
    w.dispose();
  });

  it('is nowhere below the last one of the note', () => {
    const w = anew(1);
    key(w, 'j');
    w.sched.advance(30_000);
    expect(w.app.core.rows('inbox').map(num).join(' ')).toBe('8 7 6 5 4 3 2 1');
    expect(w.app.engine.broken).toBe(false);
    w.dispose();
  });
});

describe('F5 on an email of a further page, where the inbox was noted', () => {
  /** The tab from its first moment on, and what stood where in it. */
  function fresh(on: number, o: { split?: boolean; now?: Facts[]; noted?: Facts[] } = {}): { w: SwitchWorld; seen: string[] } {
    const { split = true } = o;
    const before = switchWorld(o.noted ?? MAILS, { page: 3, split });
    before.sched.advance(20_000);
    before.dispose();
    const w = switchWorld(o.now ?? MAILS, { page: 3, split, beside: before, at: 'inbox/' + gmailLongId(t(on)) });
    return { w, seen: watch(w) };
  }

  it('our list and the email come in the same moment, though the email does not say yet that it is in the inbox', () => {
    const { w, seen } = fresh(4);
    w.sched.advance(10_000);
    expect(seen).toEqual(['boot: nothing yet', 'boot: 4', 'boot: no email', 'read-split: 4']);
    expect([reads(w), rows(w), w.app.core.facts(t(4))!.labels]).toEqual(['reads 4, cursor 4', '8 7 6 5 4* 3 2 1', ['Work']]);
    w.dispose();
  });

  it('what the email says itself counts once it does', () => {
    const { w } = fresh(4, { now: MAILS.map((f) => (f.id === t(4) ? { ...f, labels: ['Bills'] } : f)) });
    w.sched.advance(10_000);
    expect(w.app.core.facts(t(4))!.labels).toEqual(['Bills']);
    w.dispose();
  });

  it('archived elsewhere since, it stays on show until it is left, and has no row then: the cursor is on the one below it', () => {
    const { w, seen } = fresh(4, { now: MAILS.map((f) => (f.id === t(4) ? { ...f, inbox: false } : f)) });
    w.sched.advance(20_000);
    expect([seen.at(-1), reads(w)]).toEqual(['read-split: 4', 'reads 4, cursor 4']);
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect([rows(w), w.gmail.did]).toEqual(['8 7 6 5 3* 2 1', []]);
    w.dispose();
  });

  it('one that was not in the inbox then is a view of Gmail\'s own', () => {
    const { w } = fresh(9, { now: [m(9, [], { inbox: false }), ...MAILS], noted: [m(9, [], { inbox: false }), ...MAILS] });
    w.sched.advance(20_000);
    expect([reads(w), num(w.app.core.view.guest), sight(w)]).toEqual(['reads none, cursor 8', '9', 'native: 9']);
    w.dispose();
  });

  it('e archives it, and the one below it comes up; e again takes that one, and z z has both back', () => {
    const { w, seen } = fresh(4);
    w.sched.advance(6_000);
    seen.splice(0);
    key(w, 'e');
    w.sched.advance(3_000);
    expect([reads(w), w.gmail.box.get(t(4))!.inbox, seen]).toEqual(['reads 3, cursor 3', false, ['read-split: 4', 'read-split: no email', 'read-split: 3']]);
    key(w, 'e');
    w.sched.advance(3_000);
    expect([reads(w), w.gmail.box.get(t(3))!.inbox]).toEqual(['reads 2, cursor 2', false]);
    key(w, 'z');
    key(w, 'z');
    key(w, 'Escape');
    w.sched.advance(30_000);
    expect([w.app.core.rows('inbox').map(num).join(' '), MAILS.every((f) => w.gmail.box.get(f.id)!.inbox)]).toEqual(['8 7 6 5 4 3 2 1', true]);
    w.dispose();
  });

  /** What has become of the inbox, and what is read, after these keys, pressed one right after the other once the email is up. */
  function after(...keys: string[]): string {
    const { w } = fresh(4);
    w.sched.advance(6_000);
    for (const k of keys) {
      key(w, k);
      w.sched.advance(30);
    }
    w.sched.advance(30_000);
    const gone = MAILS.filter((f) => !w.gmail.box.get(f.id)!.inbox).map((f) => num(f.id));
    const starred = MAILS.filter((f) => w.gmail.box.get(f.id)!.starred).map((f) => num(f.id));
    const is = `${reads(w)}, gone ${gone}, starred ${starred}`;
    expect(w.app.runner.idle() || w.app.core.view.open !== null).toBe(true);
    w.dispose();
    return is;
  }
  it.each([
    [['Escape'], 'reads none, cursor 4, gone , starred '],
    [['Escape', 'e'], 'reads none, cursor 3, gone 4, starred '],
    [['Escape', 's'], 'reads none, cursor 4, gone , starred 4'],
    [['Escape', 'Enter'], 'reads 4, cursor 4, gone , starred '],
    [['Escape', 'j'], 'reads none, cursor 3, gone , starred '],
    [['Escape', 'k', 'k'], 'reads none, cursor 6, gone , starred '],
    [['Escape', 'j', 'Enter'], 'reads 3, cursor 3, gone , starred '],
    // (Its rows are there by the note, and the user sees which one the cursor is on.)
    [['Escape', 'j', 'e'], 'reads none, cursor 2, gone 3, starred '],
    [['Escape', 'e', 'e'], 'reads none, cursor 2, gone 4,3, starred '],
    [['Escape', 'e', 'z'], 'reads none, cursor 4, gone , starred '],
  ])('%j while its page is still to be read: %s', (keys, is) => {
    expect(after(...keys)).toBe(is);
  });

  it('a second e before the next row is there archives nothing: nobody has seen which email that would be', () => {
    // So much has come in since that Gmail's first page has none of the noted rows: nobody knows where these stand now.
    const NEW = [m(11), m(10), m(9)];
    const { w } = fresh(4, { now: [...NEW, ...MAILS], noted: MAILS });
    w.sched.advance(6_000);
    key(w, 'Escape');
    w.sched.advance(30);
    key(w, 'e');
    w.sched.advance(30);
    expect([rows(w), reads(w), w.app.core.astray]).toEqual(['11 10 9', 'reads none, cursor 3', 'next']);
    key(w, 'e');
    w.sched.advance(30_000);
    expect([...NEW, ...MAILS].filter((f) => !w.gmail.box.get(f.id)!.inbox).map((f) => num(f.id))).toEqual(['4']);
    expect([rows(w), reads(w)]).toEqual(['11 10 9 8 7 6 5 3* 2 1', 'reads none, cursor 3']);
    // Its row is there: e is about that one again.
    key(w, 'e');
    w.sched.advance(3_000);
    expect(w.gmail.box.get(t(3))!.inbox).toBe(false);
    w.dispose();
  });

  /** Two rows of 40 px are in sight at a time, in our list. `top`: how far it is scrolled. */
  function laidOut(w: SwitchWorld): { top: number; undo(): void } {
    const proto = doc(w).defaultView!.HTMLElement.prototype;
    const ours = (): HTMLElement[] => [...doc(w).querySelectorAll<HTMLElement>(`#${HOST_ID} [${ROW}]`)];
    const scroller = doc(w).querySelector<HTMLElement>(`#${HOST_ID} .tf`)!;
    let top = 0;
    Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => 80 });
    // (Nothing glides: these scenes are about where our list stands.)
    const { animate } = proto;
    proto.animate = undefined as unknown as typeof animate;
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = v) });
    proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      const from = this.hasAttribute(ROW) ? ours().indexOf(this) * 40 - top : 0;
      // (What is not laid out, as Gmail's menu while it is closed, has no height: Escape would be for a menu that is open.)
      const high = this.closest('[style*="display: none"]') ? 0 : this === scroller ? 80 : 40;
      return { top: from, bottom: from + high, height: high, left: 0, right: 0, width: 100 } as DOMRect;
    };
    return {
      get top() {
        return top;
      },
      set top(to: number) {
        top = to;
      },
      undo: () => {
        proto.animate = animate;
        for (const name of ['clientHeight', 'getBoundingClientRect']) Reflect.deleteProperty(proto, name);
      },
    };
  }

  /** The email itself was not in the inbox when that was noted: nobody knows where it stands before its page is read. */
  const without = (n: number) => ({ noted: MAILS.filter((f) => f.id !== t(n)) });

  it('its row is brought into sight as it comes in, seconds after the key', () => {
    const { w } = fresh(1, without(1));
    w.sched.advance(6_000);
    const list = laidOut(w);
    try {
      key(w, 'Escape');
      expect([rows(w), list.top]).toEqual(['8 7 6', 0]);
      while (w.app.core.mail.isAdrift(t(1))) w.sched.advance(5);
      expect([rows(w).includes('1*'), list.top >= 200]).toEqual([true, true]);
      w.sched.advance(30_000);
      expect([rows(w), list.top >= 200]).toEqual(['8 7 6 5 4 3 2 1*', true]);
    } finally {
      list.undo();
      w.dispose();
    }
  });

  it('but not where the user has scrolled our list meanwhile: that goes there with the next key that moves the cursor', () => {
    const { w } = fresh(1, without(1));
    w.sched.advance(6_000);
    const list = laidOut(w);
    try {
      key(w, 'Escape');
      w.sched.advance(100);
      list.top = 30;
      w.sched.advance(30_000);
      expect([rows(w), list.top]).toEqual(['8 7 6 5 4 3 2 1*', 30]);
      // A key about that row is about the email the user has just closed, and moves nothing either.
      key(w, 's');
      w.sched.advance(3_000);
      expect([w.gmail.box.get(t(1))!.starred, list.top]).toEqual([true, 30]);
      key(w, 'k');
      w.sched.advance(1_000);
      expect([rows(w), list.top >= 200]).toEqual(['8 7 6 5 4 3 2* 1', true]);
    } finally {
      list.undo();
      w.dispose();
    }
  });

  it('noted, its row is in sight right after the key, and the next key goes on from there', () => {
    const { w } = fresh(1);
    w.sched.advance(6_000);
    const list = laidOut(w);
    try {
      key(w, 'Escape');
      expect([rows(w), list.top >= 200]).toEqual(['8 7 6 5 4 3 2 1*', true]);
      key(w, 'k');
      w.sched.advance(30_000);
      expect([rows(w), list.top >= 200]).toEqual(['8 7 6 5 4 3 2* 1', true]);
    } finally {
      list.undo();
      w.dispose();
    }
  });

  it('where its row never comes the cursor is on the first one after a while, and what waited for it is done to no other', () => {
    const { w } = fresh(4, without(4));
    w.sched.advance(6_000);
    // (No further page comes any more, and no Refresh is taken: the read of the inbox does not end before the wait does.)
    w.gmail.quirks.stalls = 1;
    w.gmail.quirks.deaf = 1;
    key(w, 'Escape');
    w.sched.advance(100);
    key(w, 'j');
    key(w, 'Enter');
    w.sched.advance(ROW_MS - 1_000);
    expect([rows(w), w.app.core.astray]).toEqual(['8 7 6', 'read']);
    // (Gmail is still asked for the page then: it is not that which ends the wait.)
    w.sched.advance(2_000);
    expect([rows(w), reads(w), w.app.core.astray]).toEqual(['8* 7 6', 'reads none, cursor 8', null]);
    w.dispose();
  });
});
