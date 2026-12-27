/**
 * Gmail is on its way behind our list to make a change, and the user takes it
 * somewhere else before it was told: by its own menu, by the browser's Back, by a
 * link to an email. Gmail refused nothing then (lib/core/commands.ts, `refused`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, Op, ThreadId } from '../core/types';
import { owedIn, owedNotesIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (): Facts[] => Array.from({ length: 30 }, (_, i) => mail(t(30 - i), (30 - i) % 2 ? [] : ['Work'], { unread: false }));
/** It stands on a further page of Gmail's list: Gmail is sent to it by its id. */
const FAR = t(7);

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
/** The tab, and every change the user was ever told that it could not be made. */
function tab(o: AppWorldOptions = {}, mails: Facts[] = box()): AppWorld & { failed: string[] } {
  const w = Object.assign(appWorld(mails, { page: 10, quirks: { bySelf: 0 }, ahead: false, ...o }), { failed: [] as string[] });
  worlds.push(w);
  w.sched.advance(20_000);
  const { failures } = w.app.core.commands;
  const push = failures.push.bind(failures);
  failures.push = (...all) => (w.failed.push(...all.map((c) => c.op.type)), push(...all));
  return w;
}

const LABEL: Op = { type: 'label', label: 'Work', on: true };
const STAR: Op = { type: 'star', on: true };
const ARCHIVE: Op = { type: 'archive' };
const CHANGES: [name: string, op: Op, made: (f: Facts) => boolean][] = [
  ['a star', STAR, (f) => f.starred],
  ['an archive', ARCHIVE, (f) => !f.inbox],
  ['a label', LABEL, (f) => f.labels.includes('Work')],
  ['"mark as unread"', { type: 'read', on: false }, (f) => f.unread],
];

/** Ways of the user's away from where Gmail is, and back to our list. */
type Way = [name: string, away: (w: AppWorld) => void, home?: (w: AppWorld) => void];
const WAYS: Way[] = [
  ["Gmail's own Sent", (w) => w.gmail.visit('sent'), (w) => w.gmail.visit('inbox')],
  ["Gmail's own Sent, and the browser's Back", (w) => w.gmail.visit('sent'), (w) => w.gmail.browserBack()],
  ['a link to an email', (w) => w.gmail.visit('inbox/' + gmailLongId(t(25))), (w) => w.gmail.visit('inbox')],
  ["Gmail's own Inbox", (w) => w.gmail.visit('inbox')],
];

const far = (w: AppWorld): Facts => w.gmail.box.get(FAR)!;
/** Until Gmail is on its way to the mail behind our list. False: it does not go. */
function sets(w: AppWorld, most = 15_000): boolean {
  for (let ms = 0; ms < most; ms++) {
    if (w.gmail.address.includes(gmailLongId(FAR))) return true;
    w.sched.advance(1);
  }
  return false;
}
/** So many times the user goes somewhere else so long after Gmail has set out for that mail, and comes back. How often they did. */
function breaksOff(w: AppWorld, [, away, home]: Way, times: number, after: number): number {
  for (let n = 0; n < times; n++) {
    if (!sets(w)) return n;
    w.sched.advance(after);
    away(w);
    if (!home) w.sched.advance(1);
    else w.sched.advance(700), home(w);
  }
  return times;
}

describe('a change the user broke off by going somewhere else', () => {
  describe.each(CHANGES)('%s', (_name, op, made) => {
    it.each(WAYS)('%s: however often, it is made all the same, and nothing is said', (...way) => {
      for (const [times, after] of [[2, 0], [5, 30]] as const) {
        const w = tab();
        w.app.core.actOn([FAR], op);
        const went = breaksOff(w, way, times, after);
        w.sched.advance(60_000);
        expect([went, w.failed, made(far(w)), w.app.core.commands.open().length], `${times} times, ${after}ms after`).toEqual([times, [], true, 0]);
      }
    });
  });

  it('the changes to one mail are made in the order the user gave them, whichever of them was broken off', () => {
    for (const times of [1, 3]) {
      const w = tab();
      w.app.core.actOn([FAR], LABEL);
      w.app.core.actOn([FAR], ARCHIVE);
      breaksOff(w, WAYS[1]!, times, 20);
      // (The label is made by then, or not: the archive is what is broken off next.)
      w.app.core.actOn([FAR], STAR);
      breaksOff(w, WAYS[0]!, times, 20);
      w.sched.advance(60_000);
      expect([w.failed, w.gmail.did.filter((d) => d.ids.includes(FAR)).map((d) => d.op.type)]).toEqual([[], ['label', 'archive', 'star']]);
    }
  });

  it('taken back meanwhile it is never made, and there is nothing to take back in Gmail', () => {
    const w = tab();
    w.app.core.actOn([FAR], ARCHIVE);
    expect(sets(w)).toBe(true);
    w.app.core.undo();
    expect(breaksOff(w, WAYS[0]!, 1, 20)).toBe(1);
    w.sched.advance(60_000);
    expect([w.failed, w.gmail.did, far(w).inbox, w.app.core.commands.open().length]).toEqual([[], [], true, 0]);
  });

  it('is not asked for while the user writes under an email they went to, and is made once they have left that', () => {
    const w = tab();
    w.gmail.keys = w.gmail.replies.on = true;
    w.app.core.actOn([FAR], STAR);
    expect(sets(w)).toBe(true);
    const there = 'inbox/' + gmailLongId(t(25));
    w.gmail.visit(there);
    w.sched.advance(1500);
    const { doc, replies } = w.gmail;
    const win = doc.defaultView!;
    doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true }) as unknown as Event);
    w.sched.advance(200);
    replies.editor!.focus();
    for (let i = 0; i < 300; i++) {
      if (i % 10 === 0) {
        replies.editor!.textContent += 'x';
        replies.editor!.dispatchEvent(new win.Event('input', { bubbles: true }) as unknown as Event);
      }
      w.sched.advance(100);
      expect(w.gmail.address).toContain(there);
    }
    expect([far(w).starred, w.failed, replies.text?.length]).toEqual([false, [], 30]);
    replies.editor!.blur();
    w.sched.advance(10_000);
    w.gmail.visit('inbox');
    w.sched.advance(30_000);
    expect([far(w).starred, w.failed]).toEqual([true, []]);
  });

  it('with an email up beside the list, on the way that is made in a quiet moment', () => {
    for (const way of WAYS.slice(0, 2)) {
      const w = tab({ split: true });
      w.app.core.open(t(28));
      w.sched.advance(1500);
      w.app.core.actOn([FAR], STAR);
      const went = breaksOff(w, way, 3, 20);
      w.sched.advance(60_000);
      expect([went, w.failed, far(w).starred], way[0]).toEqual([3, [], true]);
    }
  });

  it('where Gmail goes off by itself each time, with no hand of the user\'s, it comes to an end, and that is said', () => {
    const w = tab();
    const page = w.gmail as unknown as { go(hash: string, push: boolean, ours: boolean): void };
    const off = new Set<number>();
    w.gmail.env.onHash(() => {
      if (!w.gmail.address.includes(gmailLongId(FAR))) return;
      off.add(w.sched.now);
      w.sched.after(5, () => page.go('settings/general', false, false));
      w.sched.after(400, () => page.go('inbox', false, false));
    });
    w.app.core.actOn([FAR], STAR);
    w.sched.advance(120_000);
    expect([off.size, w.failed, far(w).starred, w.app.core.commands.open().length]).toEqual([2, ['star'], false, 0]);
  });

  it('many that go in one go by way of a search do so all the same, also where the user pressed Gmail\'s own Inbox', () => {
    for (const [, away, home] of [WAYS[0]!, WAYS[3]!]) {
      const w = tab();
      const all = [18, 16, 14, 12, 10, 8, 6, 4].map(t);
      w.app.core.actOn(all, ARCHIVE);
      let went = 0;
      for (let ms = 0; ms < 10_000 && went < 3; ms++) {
        w.sched.advance(1);
        if (!w.gmail.address.startsWith('search/') && !w.gmail.address.startsWith('advanced')) continue;
        went++;
        away(w);
        w.sched.advance(home ? 700 : 1);
        home?.(w);
      }
      w.sched.advance(60_000);
      expect([went, w.failed, w.gmail.did.map((d) => d.ids.length)]).toEqual([3, [], [4, 4]]);
    }
  });
});

describe('a change the user broke off, and the tab is gone before it was made', () => {
  it.each(CHANGES)('%s: the next tab makes it, once, and it is with the tab for as long as it is owed', (_name, op, made) => {
    for (const times of [1, 3]) {
      const w = tab();
      w.app.core.actOn([FAR], op);
      breaksOff(w, WAYS[0]!, times - 1, 20);
      // (Gmail is at its Sent as the tab goes.)
      expect(breaksOff(w, ['', WAYS[0]![1]], 1, 20)).toBe(1);
      const { localStorage } = w.gmail.doc.defaultView!;
      expect(owedIn(localStorage).map((o) => [o.id, o.op])).toEqual([[FAR, op]]);
      expect(made(far(w))).toBe(false);
      const mails = w.gmail.order.map((id) => ({ ...w.gmail.box.get(id)! }));
      const after = tab({ stored: owedNotesIn(localStorage) }, mails);
      after.sched.advance(40_000);
      expect([made(far(after)), after.gmail.did.map((d) => [d.op.type, d.ids]), owedIn(after.gmail.doc.defaultView!.localStorage)], `${times} times`).toEqual([true, [[op.type, [FAR]]], []]);
    }
  });
});

/** The rows of these are on Gmail's first page: they are ticked there, or their star is pressed, which takes a few looks. */
describe('a change that is being made in Gmail\'s list as the user goes somewhere else', () => {
  const CASES: [name: string, ids: ThreadId[], op: Op, made: (f: Facts) => boolean][] = [
    ['a label', [t(25)], LABEL, (f) => f.labels.includes('Work')],
    ['a star that comes off', [t(24)], { type: 'star', on: false }, (f) => !f.starred],
    ['three archived', [t(25), t(24), t(22)], ARCHIVE, (f) => !f.inbox],
    ['a label for three', [t(25), t(23), t(21)], LABEL, (f) => f.labels.includes('Work')],
  ];
  it.each(CASES)('%s: it is made, and nothing is said', (_name, ids, op, made) => {
    for (const [name, away, home] of WAYS.slice(1, 3))
      for (const after of [10, 90])
        for (const gone of [300, 3990]) {
          const w = tab({ quirks: { bySelf: 0, slowBar: 1, lateMenu: 1 } });
          if (op.type === 'star') {
            w.app.core.actOn(ids, STAR);
            w.sched.advance(5000);
          }
          w.app.core.actOn(ids, op);
          for (let n = 0; n < 3; n++) {
            w.sched.advance(after);
            away(w);
            w.sched.advance(home ? gone : 1);
            home?.(w);
            // (Its list is back.)
            w.sched.advance(300);
          }
          w.sched.advance(60_000);
          expect([w.failed, ids.map((id) => made(w.gmail.box.get(id)!)), w.app.core.commands.open().length], `${name}, ${after}ms after, for ${gone}ms`).toEqual([[], ids.map(() => true), 0]);
          w.dispose();
          worlds.pop();
        }
  });
});
