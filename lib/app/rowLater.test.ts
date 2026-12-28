/**
 * A tab loaded anew on an email of a further page, and then Escape: when the
 * row of that email comes from Gmail itself, on a page that takes as long as Gmail does
 * (lib/fakepage/page.ts). Nothing goes before it: no search for Home, and no
 * Refresh of a first page that shows the same. (Where our list stands then:
 * besideNote.test.ts.)
 */
import { describe, expect, it, vi } from 'vitest';
import type { Facts } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { mail } from '../sim/world';

// (Three pages of fifty rows, drawn in full: a scene takes a second or two of the machine.)
vi.setConfig({ testTimeout: 30_000 });

const t = (n: number): string => 'thread-f:' + n;
const MAILS: Facts[] = Array.from({ length: 130 }, (_, i) => mail(t(1000 - i), i % 3 ? ['Work'] : [], { unread: false, starred: i % 20 === 0 }));
/** On the second page, and with nothing that puts it on Home. */
const ON = t(933);

/** The tab, with the email up for `read` ms, and where Gmail was sent from the key on. */
function closed(split: boolean, seed: number, read: number): { w: SwitchWorld; went: string[]; from: number } {
  const before = switchWorld(MAILS, { page: 50, split });
  before.sched.advance(15_000);
  before.dispose();
  const w = switchWorld(MAILS, { page: 50, split, seed, beside: before, firstList: 1_300, at: 'inbox/' + gmailLongId(ON) });
  w.sched.advance(200);
  while (w.app.engine.showing() !== ON || w.app.engine.arriving) w.sched.advance(5);
  w.sched.advance(read);
  const went: string[] = [];
  w.sched.onMoment = () => {
    const at = w.gmail.address.replace(/^search.*/, 'search');
    if (at !== went.at(-1)) went.push(at);
  };
  const { doc } = w.gmail;
  doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }) as unknown as Event);
  return { w, went, from: w.sched.now };
}

describe('the row of an email of a further page that was closed', () => {
  // (It took 3.6 to 4.4s.)
  it.each([
    [false, 1, 2_000],
    [true, 2, 2_000],
    [true, 3, 30_000],
  ])('comes with the first page that is loaded after the key (split %s, seed %i, read for %i ms)', (split, seed, read) => {
    const { w, went, from } = closed(split, seed, read);
    const presses = w.gmail.presses;
    // (Until then it stands there as it was noted: reloadRows.test.ts.)
    expect(w.app.core.mail.isNoted(ON)).toBe(true);
    while (w.app.core.mail.isNoted(ON)) w.sched.advance(5);
    // (0.1 to 0.4s back to Gmail's list, and 1 to 1.9s for the page.)
    expect([w.sched.now - from < 2_400, went, w.gmail.presses - presses]).toEqual([true, ['inbox', 'inbox/p2', 'inbox/p3'], 0]);
    // The rest of the inbox comes after it, with the first page fresh at the end, and Home after that. (And then Gmail stands on the page the cursor is on: lib/engine/ahead.ts.)
    w.sched.advance(20_000);
    expect([went, w.gmail.presses - presses, w.app.core.rows('inbox').length, w.app.core.view.cursor]).toEqual([['inbox', 'inbox/p2', 'inbox/p3', 'inbox', 'search', 'inbox', 'inbox/p2'], 1, 130, ON]);
    w.dispose();
  });

  it('mail that has come in meanwhile is there in the end, and pushes nothing out', () => {
    const { w } = closed(true, 1, 10_000);
    w.gmail.arrive(mail(t(2000), ['Work']));
    w.sched.advance(30_000);
    expect([w.app.core.rows('inbox')[0], w.app.core.rows('inbox').length]).toEqual([t(2000), 131]);
    w.dispose();
  });
});
