/**
 * "Sort existing mail" in a tab of Gmail (sorting.ts): whose mail it is, and
 * the way to Gmail's filters and back. What is done there is lib/sort's own,
 * and is tried in a browser (e2e/v2-options.mjs).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, NO_LABEL, type Facts } from '../core/types';
import type { TestPage } from '../fakepage/testPage';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import type { App } from './app';
import { FREE_MS, startSorting, type Way } from './sorting';

const m = (n: number, more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, [], { unread: false, ...more });
const MAILS = [m(4), m(3), m(2), m(1)];
const id = (n: number): string => 'thread-f:' + n;

/** The way back, once there is one. `off`: there will be none. */
interface Trip {
  back: ((changed?: boolean) => void) | null;
  off?: boolean;
}

let world: AppWorld | null = null;
let stop: (() => void) | null = null;
afterEach(() => {
  stop?.();
  world?.dispose();
  world = stop = null;
});

/** The app with the sorter beside it, as the tab starts them. `off`: bundles are off, and there is no app. */
function start(o: AppWorldOptions & { off?: boolean } = {}) {
  const w = (world = appWorld(MAILS, o));
  if (o.off) w.app.stop();
  const made: [account: string, at: number][] = [];
  let way: Way | null = null;
  let ended = 0;
  stop = startSorting(w.gmail.env, (): App | null => (o.off ? null : w.app), (account, its) => {
    made.push([account, w.sched.now]);
    way = its;
    return () => void ended++;
  });
  return {
    w,
    made,
    ended: () => ended,
    /** The options page asks: gives the way back once Gmail is there. */
    out(): Trip {
      const trip: Trip = { back: null };
      void way!.out('settings/filters').then((back) => (trip.back = back), () => (trip.off = true));
      return trip;
    },
    /** Time passes until Gmail is there. Says how long that was. */
    async there(trip: Trip): Promise<number> {
      const from = w.sched.now;
      while (!trip.back && w.sched.now - from < 60_000) await this.pass(50);
      return w.sched.now - from;
    },
    key(k: string) {
      const { doc } = w.gmail;
      doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: k, bubbles: true, cancelable: true }) as unknown as Event);
    },
    /** Time passes, and what waits for a word that was given goes on. */
    async pass(ms: number) {
      for (let i = 0; i < ms; i += 50) {
        w.sched.advance(50);
        await Promise.resolve();
      }
    },
  };
}
const history = (gmail: TestPage): string[] => gmail.tab.history.map((h) => h.hash);

describe('sorting existing mail', () => {
  it("is asked for by the account Gmail's page names, or by its place where it names none", async () => {
    const s = start();
    await s.pass(3000);
    expect(s.made.map(([account]) => account)).toEqual(['someone@example.com']);
    stop!();
    expect(s.ended()).toBe(1);
    s.w.dispose();
    const none = start({ account: null });
    await none.pass(3000);
    expect(none.made).toEqual([]);
    await none.pass(5000);
    expect(none.made.map(([account]) => account)).toEqual(['u0']);
  });

  it('is there the moment the page names the account, with bundles off as well', async () => {
    const s = start({ off: true, account: null });
    await s.pass(3000);
    expect(s.made).toEqual([]);
    const at = s.w.sched.now;
    s.w.gmail.signIn('late@example.com');
    s.w.sched.advance(0);
    expect(s.made).toEqual([['late@example.com', at]]);
    await s.pass(10_000);
    expect(s.made.length).toBe(1);
  });

  it('has the tab where it was afterwards: the bundle, the row under the cursor, and a history as long as before', async () => {
    const s = start();
    await s.pass(20_000);
    const { core } = s.w.app;
    core.move(1);
    core.move(1);
    const before = { key: core.view.key, cursor: core.view.cursor, history: history(s.w.gmail) };
    expect(before.cursor).toBe(id(2));
    const trip = s.out();
    expect(await s.there(trip)).toBeLessThan(FREE_MS);
    await s.pass(500);
    expect([s.w.gmail.address, s.w.gmail.doc.documentElement.getAttribute('data-tidings-stage')]).toEqual(['settings/filters', 'native']);
    // It takes its time there, and the user's keys do nothing to our list, which nobody sees.
    s.key('e');
    await s.pass(20_000);
    trip.back!();
    await s.pass(3000);
    expect({ key: core.view.key, cursor: core.view.cursor, history: history(s.w.gmail) }).toEqual(before);
    expect([core.rows(INBOX).length, s.w.gmail.did]).toEqual([4, []]);
  });

  it('has the email that was up on show again', async () => {
    const s = start();
    await s.pass(20_000);
    s.w.app.core.open(id(3));
    await s.pass(2000);
    const at = s.w.gmail.address;
    expect([s.w.gmail.opened, at.startsWith('inbox/')]).toEqual([id(3), true]);
    const trip = s.out();
    expect(await s.there(trip)).toBeLessThan(FREE_MS);
    await s.pass(1000);
    expect([s.w.gmail.address, s.w.gmail.opened]).toEqual(['settings/filters', null]);
    trip.back!();
    await s.pass(2000);
    expect([s.w.gmail.address, s.w.gmail.opened, s.w.app.core.view.open ?? s.w.app.core.view.guest]).toEqual([at, id(3), id(3)]);
  });

  it('waits until Gmail has been told what the user did a moment before, and not for ever', async () => {
    const s = start();
    await s.pass(20_000);
    s.key('e');
    const trip = s.out();
    expect(s.w.gmail.box.get(id(4))!.inbox).toBe(true);
    expect(await s.there(trip)).toBeLessThan(FREE_MS);
    expect([s.w.gmail.box.get(id(4))!.inbox, s.w.gmail.address]).toEqual([false, 'settings/filters']);
    trip.back!();
    await s.pass(3000);
    // (A Gmail that never gets there: what waits for it has waited long enough.)
    Object.defineProperty(s.w.app.runner, 'done', { get: () => false });
    const again = s.out();
    await s.pass(FREE_MS - 100);
    expect(again.back).toBeNull();
    await s.pass(200);
    expect(s.w.gmail.address).toBe('settings/filters');
  });

  /** The user writes a reply under the email 3, and is out of its box again. */
  async function replying(s: ReturnType<typeof start>): Promise<void> {
    const { gmail, app } = s.w;
    gmail.replies.on = true;
    await s.pass(20_000);
    app.core.open(id(3));
    await s.pass(3000);
    s.key('r');
    await s.pass(200);
    const box = gmail.replies.editor!;
    const win = gmail.doc.defaultView!;
    box.focus();
    for (const c of 'thanks') {
      for (const type of ['keydown', 'keyup']) box.dispatchEvent(new win.KeyboardEvent(type, { key: c, bubbles: true, cancelable: true }) as unknown as Event);
      box.textContent += c;
      box.dispatchEvent(new win.Event('input', { bubbles: true }) as unknown as Event);
      await s.pass(50);
    }
    box.blur();
    expect([gmail.replies.text, gmail.replies.saved.get(id(3))]).toEqual(['thanks', undefined]);
  }

  it('has Gmail come home first from the list it loads mail ahead on, and does not wait for long', async () => {
    const s = start({ page: 2 });
    await s.pass(20_000);
    s.w.app.core.show(NO_LABEL, 'list');
    await s.pass(3000);
    expect(s.w.gmail.address).toBe('search/in%3Ainbox+has%3Anouserlabels/p2');
    const trip = s.out();
    expect(await s.there(trip)).toBeLessThan(1000);
    await s.pass(500);
    expect(s.w.gmail.address).toBe('settings/filters');
    trip.back!();
    await s.pass(500);
    expect([s.w.gmail.address, s.w.app.core.view.key]).toEqual(['inbox', NO_LABEL]);
  });

  it('waits until Gmail has saved a reply that is being written, and has it again afterwards', async () => {
    const s = start();
    await replying(s);
    const trip = s.out();
    await s.pass(500);
    expect([trip.back, s.w.gmail.opened]).toEqual([null, id(3)]);
    expect(await s.there(trip)).toBeLessThan(FREE_MS);
    await s.pass(1000);
    expect([s.w.gmail.address, s.w.gmail.replies.saved.get(id(3)), s.w.gmail.replies.lost]).toEqual(['settings/filters', 'thanks', []]);
    trip.back!();
    await s.pass(2000);
    expect(s.w.gmail.opened).toBe(id(3));
  });

  /** Where the caret is: in which text, and behind how much of it. */
  const caretIn = (s: ReturnType<typeof start>): unknown[] => {
    const { doc } = s.w.gmail;
    const { focusNode, focusOffset } = doc.getSelection()!;
    return [doc.activeElement === s.w.gmail.replies.editor, focusNode?.nodeValue ?? null, focusOffset];
  };

  it('has the caret in the reply again where it was, and what is typed meanwhile does nothing', async () => {
    const s = start({ split: true });
    await replying(s);
    await s.pass(5000);
    const { gmail, app } = s.w;
    const box = gmail.replies.editor!;
    box.focus();
    gmail.doc.getSelection()!.collapse(box.firstChild!, 4);
    const trip = s.out();
    await s.there(trip);
    await s.pass(1000);
    expect([gmail.address, gmail.replies.editor]).toEqual(['settings/filters', null]);
    let heard = 0;
    gmail.doc.addEventListener('keydown', () => void heard++);
    const types = () => ['g', 'i', 'e', 'c', '\\', 'Enter'].forEach((k) => s.key(k));
    types();
    trip.back!();
    types();
    await s.pass(100);
    types();
    await s.pass(1000);
    expect([gmail.replies.editor === box, caretIn(s)]).toEqual([false, [true, 'thanks', 4]]);
    expect([heard, gmail.did, app.core.view.open, gmail.address.startsWith('inbox/')]).toEqual([0, [], id(3), true]);
    // Once it is there the keys are the box's, and out of it they are ours again.
    gmail.replies.editor!.blur();
    s.key('e');
    await s.pass(5000);
    expect(gmail.did.length).toBe(1);
  });

  it.each([
    ['with an email up', true],
    ['in the list', false],
  ])('has the caret in a message at the corner again where it was, and it stays there: %s', async (_name, reads) => {
    const s = start({ split: true });
    if (reads) await replying(s);
    await s.pass(5000);
    const { gmail } = s.w;
    gmail.message.open();
    const text = gmail.message.text!;
    text.textContent = 'a message';
    gmail.doc.getSelection()!.collapse(text.firstChild!, 3);
    const trip = s.out();
    await s.there(trip);
    await s.pass(1000);
    // Gmail has given the focus to a link there, and what is typed is for nobody.
    expect([gmail.doc.activeElement?.className, gmail.address]).toEqual(['f0', 'settings/filters?compose=new']);
    let heard = 0;
    gmail.doc.addEventListener('keydown', (e) => void (e.key === 'e' && heard++));
    s.key('e');
    trip.back!();
    for (let i = 0; i < 100; i++) {
      await s.pass(100);
      expect(gmail.doc.activeElement === text).toBe(true);
    }
    const { focusNode, focusOffset } = gmail.doc.getSelection()!;
    expect([gmail.message.twice, gmail.message.text === text, focusNode === text.firstChild, focusOffset, heard, gmail.did]).toEqual([[], true, true, 3, 0, []]);
  });

  it('has the inbox read afresh where the labels were changed there, and not otherwise', async () => {
    const s = start();
    await s.pass(20_000);
    let read = 0;
    s.w.app.refresh = () => void read++;
    for (const [changed, times] of [[false, 0], [true, 1]] as const) {
      const trip = s.out();
      await s.there(trip);
      trip.back!(changed);
      await s.pass(500);
      expect([s.w.gmail.address, read]).toEqual(['inbox', times]);
    }
  });

  it('says so where the tab is through before Gmail is: nobody waits for it for ever', async () => {
    const s = start();
    await s.pass(3000);
    s.key('e');
    await s.pass(0);
    const trip = s.out();
    await s.pass(50);
    expect(trip).toEqual({ back: null });
    stop!();
    await s.pass(100);
    expect(trip).toEqual({ back: null, off: true });
  });

  it('leaves someone who went somewhere else where they are', async () => {
    const s = start();
    await s.pass(3000);
    const trip = s.out();
    await s.there(trip);
    s.w.gmail.visit('sent');
    await s.pass(500);
    trip.back!();
    await s.pass(1000);
    expect(s.w.gmail.address).toBe('sent');
  });

  it('works with bundles off too', async () => {
    const s = start({ off: true });
    await s.pass(3000);
    expect(s.made.length).toBe(1);
    const trip = s.out();
    await s.pass(200);
    expect(s.w.gmail.address).toBe('settings/filters');
    trip.back!();
    await s.pass(500);
    expect([s.w.gmail.address, history(s.w.gmail)]).toEqual(['inbox', ['inbox']]);
  });
});
