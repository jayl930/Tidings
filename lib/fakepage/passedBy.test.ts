/**
 * Read in Gmail is what the user has seen, and nothing else: whatever they press,
 * and however fast. An email they go on from while Gmail loads it can come up
 * behind our screen all the same, and is read in Gmail by that. One that was up
 * for a moment is read there too. Each of them is unread again in the end, in
 * Gmail as in our list, and one they had before them is read in both. And nothing
 * is owed any more once they have touched nothing for long.
 *
 * Random use (random.test.ts) leaves out mail Gmail's list says nothing of, and
 * this is some of it: the page made for tests marks an email as read up to 3s
 * after it came up. Archived by then, it stays unread in Gmail, and is read in our
 * list (two keys and more of e and j, 0.7s apart: 5 of 200 runs). Real Gmail does
 * it the moment the email is up, where it was sent there by its address, and that
 * is how the new structure sends it (18 of 18, live 2026-12-25). So here the page
 * has the times of real Gmail (`newAfter`), and there is nothing to leave out.
 */
import { expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { SEEN_MS } from '../screen/unseen';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { type } from './userHand';
import { appWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId): number => Number(id.slice(9));
/** What they press, the most common more than once. */
const KEYS = ['e', 'e', 'e', 'j', 'j', 'j', 'k', 'z', 's', 'Enter', 'Escape'];
/** So long after the last key all is told: what nobody waits for goes once they have touched nothing for 30s. */
const LONG = 45_000;
/** The look is made so often, ms, and an email is seen a frame after it came up. */
const STEP = 5;
const FRAME = 30;

/** Twenty emails, twelve on a page, all but the first one unread, and that one up. Then three to seven keys, and a long rest. What is wrong after that. */
function run(seed: number): string {
  const dice = rng(seed * 7919);
  const w = appWorld(Array.from({ length: 20 }, (_, i) => mail(t(20 - i), i % 3 ? ['Work'] : [], { unread: i > 0 })), { split: true, page: 12, seed, quirks: { bySelf: 0, comesLate: 0.7 } });
  const { core, engine } = w.app;
  w.gmail.newAfter = [300, 900];
  w.sched.advance(12_000);
  /** For how long each email was before the user, at the longest, ms. */
  const shown = new Map<ThreadId, number>();
  let on: ThreadId | null = null;
  let since = 0;
  const pass = (ms: number): void => {
    for (let i = 0; i < ms; i += STEP) {
      w.sched.advance(STEP);
      const id = engine.showing() === core.view.open ? core.view.open : null;
      if (id !== on) [on, since] = [id, w.sched.now];
      if (id) shown.set(id, Math.max(shown.get(id) ?? 0, w.sched.now - since));
    }
  };
  type(w.gmail.doc.body, 'Enter');
  pass(2500);
  const did: string[] = [];
  for (let left = 3 + Math.floor(dice() * 5); left > 0; left--) {
    const key = KEYS[Math.floor(dice() * KEYS.length)]!;
    const gap = Math.floor(60 + dice() ** 2 * 1300);
    did.push(`${key} ${gap}`);
    type(w.gmail.doc.body, key);
    pass(gap);
  }
  pass(LONG);
  const wrong = core.commands.open().map((c) => `${c.op.type} of ${c.ids.map(num).join()} is owed`);
  for (const f of w.gmail.box.values()) {
    const ours = core.mail.believed(f.id)!;
    const ms = shown.get(f.id) ?? 0;
    const way = (x: typeof ours): string => `${x.inbox ? 'inbox' : 'archived'}, ${x.unread ? 'unread' : 'read'}${x.starred ? ', starred' : ''}`;
    if (way(f) !== way(ours)) wrong.push(`${num(f.id)} is ${way(f)} in Gmail, and ${way(ours)} in our list`);
    if (num(f.id) !== 20 && !f.unread && ms < SEEN_MS) wrong.push(`${num(f.id)} is read in Gmail, and was up for ${ms}ms`);
    if (f.unread && ms > SEEN_MS + FRAME) wrong.push(`${num(f.id)} is unread in Gmail, and was up for ${ms}ms`);
  }
  w.dispose();
  return wrong.length ? `seed ${seed}, ${did.join(', ')}: ${wrong.join('; ')}` : '';
}

it('what the user had before them is read in Gmail and in our list, all else is unread in both, and nothing is owed', () => {
  const { TIDINGS_FROM: from = '1', TIDINGS_COUNT: count = '16' } = process.env;
  for (let i = 0; i < Number(count); i++) expect(run(Number(from) + i)).toBe('');
}, 60_000);
