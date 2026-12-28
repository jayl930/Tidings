/**
 * The panel of a tab from its first moments until the inbox is read, page by
 * page: it lists the inbox as it was noted down in the tab before
 * (inboxNote.ts), and is put right in one step (lib/core/lastInbox.ts has the
 * rules, and its own test).
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, PANEL_ID } from '../engine/column';
import { SAYS } from '../engine/noRows';
import { ACCOUNT } from '../fakepage/world';
import { SECOND_MS, switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { asNoted, noteKey } from './inboxNote';

const t = (n: number): ThreadId => 'thread-f:' + n;
const read = { unread: false };
/** Three pages of three. Home has one mail of the first page. */
const MAILS: Facts[] = [mail(t(9), ['Work'], { starred: true }), mail(t(8), ['Travel'], read), mail(t(7), [], read), mail(t(6), ['Work']), mail(t(5), ['Travel'], read), mail(t(4), ['Work'], read), mail(t(3), ['Bills'], read), mail(t(2), ['Bills'], read), mail(t(1), ['Travel'], read)];
const SAME = 'Home1 | Work3 Travel3 Bills2 No label1, 2 unread in 9';

const doc = (w: SwitchWorld): Document => w.gmail.doc;
const inPanel = (w: SwitchWorld) => doc(w).getElementById(PANEL_ID)!.shadowRoot!;
/** The panel's entries with their counts, and its foot. Empty while there are rows in grey. */
const panel = (w: SwitchWorld): string => {
  const all = [...inPanel(w).querySelector('.list')!.children].filter((x) => !x.classList.contains('leaving'));
  if (all.some((x) => x.getAttribute('aria-hidden')) || all.length < 2) return '';
  return `${all.map((x) => (x.className === 'sep' ? '|' : `${x.querySelector('.name')?.textContent}${x.querySelector('.c')?.textContent}`)).join(' ')}, ${inPanel(w).querySelector('.sum')!.textContent}`;
};
const click = (w: SwitchWorld, key: string): void => inPanel(w).querySelector<HTMLElement>(`[data-key="${key}"]`)!.click();
const rows = (w: SwitchWorld): string => [...doc(w).querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => r.getAttribute(ROW)!.slice(-1)).join(' ');
/** Every way the panel stood once it had anything to list, until the inbox is read; and how much of the inbox was known at the first. */
function film(w: SwitchWorld, ms = 15_000): { seen: string[]; from: number } {
  const seen: string[] = [];
  let from = -1;
  for (let at = 0; at < ms; at += 10) {
    w.sched.advance(10);
    const is = panel(w);
    if (!is || is === seen.at(-1)) continue;
    if (!seen.length) from = w.app.core.rows('inbox').length;
    seen.push(is);
  }
  return { seen, from };
}
/** A tab that was up for a while, and the next one of the same browser. `now`: the mailbox by then. */
function next(now = MAILS, noted?: (kept: SwitchWorld['kept']) => void): { before: SwitchWorld; w: SwitchWorld } {
  const before = switchWorld(MAILS, { page: 3 });
  before.sched.advance(20_000);
  before.dispose();
  noted?.(before.kept);
  // (Gmail's top bar, which says whose mail it is, is there a while before its list, and after our script.)
  const w = switchWorld(now, { page: 3, beside: before, firstList: 1500 });
  w.sched.after(SECOND_MS + 300, () => w.gmail.signIn(ACCOUNT));
  return { before, w };
}

describe('the panel at the start of a tab', () => {
  it('lists the bundles as they were before a single row is known, and nothing moves while the pages are read', () => {
    const { w } = next();
    expect(film(w)).toEqual({ seen: [SAME], from: 0 });
    w.dispose();
  });

  it('is put right in one step once all pages are in', () => {
    const now = [mail(t(10), ['News']), ...MAILS.filter((f) => f.id !== t(3) && f.id !== t(2))];
    const { w } = next(now);
    const { seen } = film(w);
    expect(seen).toEqual([SAME, 'Home1 | Work3 News1 Travel3 No label1, 3 unread in 8']);
    // And that is what the tab after it starts with.
    expect((w.kept.get(noteKey(ACCOUNT)) as { rows: unknown[] }).rows).toHaveLength(8);
    w.dispose();
  });

  it('a bundle picked before its mail is known shows the rows as they come, and does not say meanwhile that there are none', () => {
    const { w } = next();
    while (!panel(w)) w.sched.advance(10);
    click(w, 'label:Bills');
    const seen: string[] = [];
    for (let at = 0; at < 15_000; at += 10) {
      w.sched.advance(10);
      expect(doc(w).getElementById(HOST_ID)?.textContent ?? '').not.toContain(SAYS);
      expect(doc(w).querySelector('.tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? 'Bills').toBe('Bills');
      if (rows(w) !== seen.at(-1)) seen.push(rows(w));
    }
    expect(seen).toEqual(['', '3 2']);
    w.dispose();
  });

  it('a bundle that is cleared then goes as a whole, also what no page has shown yet: gone from the panel at once, from Gmail in the end, and new mail stays', () => {
    const { w } = next();
    while (!panel(w)) w.sched.advance(10);
    while (w.app.core.rows('inbox').length !== 3) w.sched.advance(10);
    click(w, 'label:Work');
    w.sched.advance(20);
    expect([rows(w), panel(w)]).toEqual(['9', SAME]);
    doc(w).querySelector('.tidings-head')!.shadowRoot!.querySelector<HTMLElement>('[aria-label="Archive all"]')!.click();
    const LESS = 'Home1 | Travel3 Bills2 No label1, 6 in inbox';
    expect(panel(w)).toBe(LESS);
    w.gmail.arrive(mail(t(10), ['Work']));
    const { seen } = film(w, 30_000);
    // (What has come in since is there once the inbox is read, as ever.)
    expect(seen).toEqual([LESS, 'Home1 | Work1 Travel3 Bills2 No label1, 1 unread in 7']);
    expect(w.gmail.order.filter((id) => w.gmail.box.get(id)!.inbox && w.gmail.box.get(id)!.labels.includes('Work'))).toEqual([t(10)]);
    w.app.core.undo();
    w.sched.advance(30_000);
    expect(w.gmail.order.filter((id) => w.gmail.box.get(id)!.inbox)).toHaveLength(10);
    w.dispose();
  });

  it('a note of another account is as none, and so is one that is not as we write it: the panel has its bundles as they come', () => {
    for (const spoil of [
      (kept: SwitchWorld['kept']) => {
        kept.set(noteKey('other@example.com'), kept.get(noteKey(ACCOUNT)));
        kept.set(noteKey(ACCOUNT), null);
      },
      (kept: SwitchWorld['kept']) => kept.set(noteKey(ACCOUNT), { at: 1, rows: [{ id: 5 }] }),
    ]) {
      const { w } = next(MAILS, spoil);
      const { seen, from } = film(w);
      expect(from).toBeGreaterThan(0);
      expect([seen.length > 1, seen.at(-1)]).toEqual([true, SAME]);
      w.dispose();
    }
  });

  it('reads the note as either structure writes it, and none that has something else in it', () => {
    const row = { id: '#' + t(1), unread: true, labels: ['Work'], labelColors: { Work: 'red', Odd: 5 }, senders: [], subject: '' };
    expect(asNoted({ at: 1, rows: [row] })).toEqual([{ id: t(1), unread: true, labels: ['Work'], labelColors: { Work: 'red' }, senders: [], subject: '' }]);
    for (const odd of [null, undefined, 5, {}, { rows: [] }, { rows: [row, null] }, { rows: [{ ...row, labels: 'Work' }] }, { rows: [{ ...row, unread: 1 }] }]) expect(asNoted(odd), JSON.stringify(odd)).toBeNull();
  });
});
