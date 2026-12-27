/**
 * Gmail's notice for what nobody pressed a key for is not shown
 * (lib/engine/hush.ts): on the whole of the new structure, by what stands on
 * the page at every moment.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { OUR_NOTICE } from '../engine/dom';
import { COMES_MS } from '../engine/hush';
import { HUSHED, noticeCss, noticeUp } from '../engine/notice';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** A tab at rest on the whole inbox, three to a page of Gmail's. The mail that is unread is on the second. */
function tab(o: AppWorldOptions = {}): AppWorld {
  const mails: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), [], { unread: n < 3 }));
  const w = appWorld(mails, { page: 3, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  w.sched.advance(10_000);
  w.app.core.show('inbox', 'list');
  w.sched.advance(1000);
  return w;
}
function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
const hushed = (w: AppWorld): boolean => w.gmail.doc.documentElement.hasAttribute(HUSHED);
/** What Gmail's notice says in the next `ms`, each once: as the user sees it, and in brackets what is kept from them. */
function says(w: AppWorld, ms: number): string[] {
  const all: string[] = [];
  for (let i = 0; i < ms; i++) {
    w.sched.advance(1);
    const up = noticeUp(w.gmail.doc);
    const words = up ? (/[^.]*\./.exec(up.words)?.[0] ?? up.words) : '-';
    const now = hushed(w) ? `(${words})` : words;
    if (now !== all.at(-1)) all.push(now);
  }
  return all;
}
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => f.id.slice(9) + (f.unread ? '!' : '')).join(' ');

describe("Gmail's notice", () => {
  it('is not shown for mail that is made unread again behind our list, and is for the change itself, and for the next one', () => {
    const w = tab();
    w.app.core.move(4);
    key(w, 'e');
    const first = says(w, 6000);
    expect(first.filter((x) => x !== '-')).toEqual(['Conversation archived.', '(Conversation marked as unread.)']);
    expect(w.gmail.box.get(t(2))).toMatchObject({ inbox: false, unread: true });
    // The next one is the user's, and there from its first moment, whether the other one is still up or not.
    w.app.core.move(-5);
    key(w, 'e');
    expect(says(w, 3000).filter((x) => x !== '-' && !x.startsWith('('))).toEqual(['Conversation archived.']);
    expect(hushed(w)).toBe(false);
  });

  it('is not shown for what z takes back without the Undo of Gmail, which would take back the z', () => {
    const w = tab();
    w.app.core.move(2);
    key(w, 'e');
    // (Gmail's own Undo is gone by then.)
    w.sched.advance(30_000);
    key(w, 'z');
    const said = says(w, 15_000);
    expect(inbox(w)).toBe('6 5 4 3 2! 1!');
    expect(said.filter((x) => x !== '-')).toEqual(['(Conversation moved to Inbox.)']);
    // (It went by itself, and nothing is left of it.)
    expect(hushed(w)).toBe(false);
  });

  it('nor for a z that the tab before left to this one, and for that of a label', () => {
    const w = tab();
    w.gmail.labels = ['Work'];
    w.app.core.move(2);
    key(w, 'e');
    w.sched.advance(30_000);
    // (As lib/app/owed.ts has it done.)
    w.app.core.actOn([t(4)], { type: 'inbox', from: 'archive' }, 'list', false);
    expect(says(w, 15_000).filter((x) => x !== '-')).toEqual(['(Conversation moved to Inbox.)']);
    w.app.core.actOn([t(6)], { type: 'label', label: 'Work', on: true }, 'list', false);
    expect(says(w, 15_000).filter((x) => x !== '-')).toEqual(['Conversation added to "Work".']);
    key(w, 'z');
    expect(says(w, 15_000).filter((x) => x !== '-')).toEqual(['(Conversation removed from "Work".)']);
  });

  it('is shown for what the user does right after that', () => {
    const w = tab();
    w.app.core.move(4);
    key(w, 'e');
    const { did } = w.gmail;
    // (Archived, and unread again.)
    while (did.length < 2) w.sched.advance(1);
    w.app.core.move(-5);
    key(w, 'e');
    let took = 0;
    const said: string[] = [];
    for (let ms = 1; ms < 6000; ms++) {
      const now = says(w, 1)[0]!;
      if (now !== '-' && now !== said.at(-1)) said.push(now);
      if (!took && did.length > 2) took = ms;
    }
    expect(did.map((d) => d.op.type)).toEqual(['archive', 'read', 'archive']);
    expect(said.at(-1)).toBe('Conversation archived.');
    // (It comes while one for the change before could come still.)
    expect(took).toBeLessThan(COMES_MS - 400);
  });

  it('is shown where z goes by the Undo of Gmail, which offers none for that', () => {
    const w = tab();
    key(w, 'e');
    w.sched.advance(1500);
    key(w, 'z');
    expect(says(w, 3000).filter((x) => x !== '-')).toEqual(['Conversation archived.', 'Action undone.']);
  });

  it('out of sight takes no words of ours away', () => {
    const w = tab();
    const ours = (): string | null => w.gmail.doc.querySelector(`[${OUR_NOTICE}] .bAq`)?.textContent ?? null;
    w.app.core.move(2);
    key(w, 'e');
    w.sched.advance(30_000);
    key(w, 'z');
    w.app.engine.onWords!('Something else.');
    expect(says(w, 5000)).toContain('(Conversation moved to Inbox.)');
    expect(ours()).toBe('Something else.');
    key(w, 'e');
    w.sched.advance(3000);
    expect(ours()).toBeNull();
  });

  it('is out of sight by a rule that leaves ours alone, and nothing of that stays when our screen goes', () => {
    expect(noticeCss()).toContain(`html[${HUSHED}] div.b8.UC:not([${OUR_NOTICE}]), html[${HUSHED}] div.b8.UC:not([${OUR_NOTICE}]) * { visibility: hidden !important; }`);
    const w = tab();
    w.app.core.move(4);
    key(w, 'e');
    for (let ms = 0; ms < 6000 && !hushed(w); ms++) w.sched.advance(1);
    expect(hushed(w)).toBe(true);
    w.app.stop();
    expect(hushed(w)).toBe(false);
  });
});
