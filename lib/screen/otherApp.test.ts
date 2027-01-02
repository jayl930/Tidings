/**
 * Gmail's other apps in the same tab (Meet, Chat), on the whole app: nothing of
 * ours is there while one of them is on show, and everything is as it was when
 * the mail is back.
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, PANEL, STAGE } from '../engine/column';
import { GIVE_WAY_MS } from '../engine/otherApp';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { PICKER_ID } from './picker';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), []));
function up(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(10_000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
/** What is on show, how the panel stands, and whether any element of ours stands in Gmail's row. */
const sight = (w: AppWorld): string => `${doc(w).documentElement.getAttribute(STAGE)} ${doc(w).documentElement.getAttribute(PANEL)} ${doc(w).querySelectorAll('.aqk > [id^="tidings-"]').length}`;
/** The same, each once for as long as it stands, while the clock runs for `ms`. */
function sights(w: AppWorld, ms: number): string[] {
  const seen: string[] = [];
  for (let at = 0; at <= ms; at += 5) {
    const now = sight(w);
    if (seen[seen.length - 1] !== now) seen.push(now);
    w.sched.advance(5);
  }
  return seen;
}
function key(w: AppWorld, k: string): boolean {
  const win = doc(w).defaultView as unknown as typeof globalThis;
  const e = new win.KeyboardEvent('keydown', { key: k, code: 'Key' + k.toUpperCase(), bubbles: true, cancelable: true });
  doc(w).body.dispatchEvent(e);
  return !e.defaultPrevented;
}
const LIST = 'list wide 4';
const NOTHING = 'null null 0';

describe("another app of Gmail's", () => {
  it('has the page to itself from the moment Gmail shows it, and our list is back in one step', () => {
    const w = up(box(5));
    key(w, 'j');
    const scroller = doc(w).querySelector<HTMLElement>(`#${HOST_ID} .tf`)!;
    scroller.scrollTop = 120;
    // The cursor's row is out of sight, above.
    const at = (top: number, bottom: number) => (): DOMRect => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top }) as DOMRect;
    scroller.getBoundingClientRect = at(160, 700);
    doc(w).querySelector<HTMLElement>(`#${HOST_ID} .btb`)!.getBoundingClientRect = at(80, 120);
    w.gmail.visit('calls');
    // Until Gmail has it on show our list stands in front of what is there still: the plain inbox never shows.
    expect(sights(w, 1000)).toEqual([LIST, NOTHING]);
    expect(!!doc(w).querySelector('.meet')).toBe(true);
    expect([key(w, 'j'), key(w, 'e')]).toEqual([true, true]);
    // Nothing of ours comes up there by itself, whatever happens.
    w.gmail.arrive(mail(t(6), []));
    w.gmail.retitle('Inbox (6) - Gmail');
    w.wake();
    w.sched.advance(300_000);
    expect([sight(w), w.gmail.address]).toEqual([NOTHING, 'calls']);
    // (Gone from the page a list forgets how far down it was.)
    scroller.scrollTop = 0;
    w.gmail.visit('inbox');
    expect(sights(w, 3000)).toEqual([LIST]);
    expect(scroller.scrollTop).toBe(120);
    expect(key(w, 'j')).toBe(false);
    w.dispose();
  });

  it.each([false, true])('has it in the very step in which Gmail shows it (in place of what holds its mail: %s)', (instead) => {
    const w = up(box(5));
    w.gmail.appInstead = instead;
    w.gmail.visit('calls');
    for (let ms = 0; !doc(w).querySelector('.meet'); ms++) {
      expect([ms < GIVE_WAY_MS, sight(w)]).toEqual([true, LIST]);
      w.sched.advance(1);
    }
    expect(sight(w)).toBe(NOTHING);
    w.dispose();
  });

  it('has it soon also where nothing on the page tells that it is there', () => {
    const w = up(box(5));
    w.gmail.appAfter = 60_000;
    w.gmail.visit('chat/home');
    w.sched.advance(GIVE_WAY_MS - 50);
    expect(sight(w)).toBe(LIST);
    w.sched.advance(100);
    expect(sight(w)).toBe(NOTHING);
    w.dispose();
  });

  it('closes what stands open over our list', () => {
    const w = up(box(5));
    key(w, 'l');
    expect(!!doc(w).getElementById(PICKER_ID)).toBe(true);
    w.gmail.visit('calls');
    w.sched.advance(1000);
    expect(!!doc(w).getElementById(PICKER_ID)).toBe(false);
    w.dispose();
  });

  it("on the way back to a view of Gmail's own the panel comes with that view, not beside what is left of the other app", () => {
    const w = up(box(5));
    w.gmail.visit('calls');
    w.sched.advance(1000);
    w.gmail.visit('sent');
    const was = sights(w, 50);
    expect([was, w.gmail.onShow, doc(w).querySelector('.meet')?.isConnected]).toEqual([[NOTHING], 'other', true]);
    expect(sights(w, 1000)).toEqual([NOTHING, 'native wide 4']);
    w.dispose();
  });

  it('from an email beside our list nothing changes until the other app is there', () => {
    const w = up(box(5), { split: true });
    key(w, 'j');
    const e = new (doc(w).defaultView as unknown as typeof globalThis).KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
    doc(w).body.dispatchEvent(e);
    w.sched.advance(3000);
    const reading = sight(w);
    expect(reading.startsWith('read-split')).toBe(true);
    w.gmail.visit('calls');
    expect(sights(w, 1000)).toEqual([reading, NOTHING]);
    w.dispose();
  });
});
