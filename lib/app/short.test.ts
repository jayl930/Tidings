/** A tab on an inbox that is too long to be read to its end: the panel says of how many its counts are. */
import { describe, expect, it } from 'vitest';
import { INBOX, type Facts } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(500 - i), [], { unread: false }));
const until = (w: AppWorld, so: () => boolean): void => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > 120_000) throw new Error('that never came to be');
    w.sched.advance(20);
  }
};
function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
const note = (w: AppWorld): string | null => w.gmail.doc.getElementById('tidings-panel')!.shadowRoot!.querySelector('.coverage')?.textContent ?? null;

describe('an inbox that is not read to its end', () => {
  it('is said to be counted in part once the read is over, by what is known of it, and not while the user has it read again', () => {
    const w = appWorld(box(45), { page: 2, quirks: { bySelf: 0 } });
    until(w, () => w.gmail.address === 'inbox/p4');
    // (Nobody has noted this inbox: soFar.test.ts.)
    expect(note(w)).toBe('Counting 6 of 45 inbox emails.');
    until(w, () => !w.app.core.resorting);
    expect(note(w)).toBe('Showing the newest 40 of 45 inbox emails. Open a bundle for its older ones.');
    w.app.core.show(INBOX);
    w.app.core.actOn([t(500)], { type: 'archive' });
    expect(note(w)).toBe('Showing the newest 39 of 44 inbox emails. Open a bundle for its older ones.');
    until(w, () => w.app.runner.idle());
    // (r, with the keys in the panel, as the button Refresh.)
    key(w, 'ArrowLeft');
    key(w, 'r');
    until(w, () => w.gmail.address === 'inbox/p4');
    expect(note(w)).toBeNull();
    until(w, () => note(w) !== null);
    // (The row that went made room for one more of the inbox.)
    expect(note(w)).toBe('Showing the newest 40 of 44 inbox emails. Open a bundle for its older ones.');
    w.dispose();
  });

  it('is not said of an inbox that is read to its end', () => {
    const w = appWorld(box(20), { page: 2, quirks: { bySelf: 0 } });
    until(w, () => w.gmail.address === 'inbox/p4');
    until(w, () => !w.app.core.resorting);
    w.sched.advance(1_000);
    expect(note(w)).toBeNull();
    w.dispose();
  });
});
