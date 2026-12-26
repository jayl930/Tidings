/**
 * The note of the last tab (lib/app/inboxNote.ts) in random use with the tab
 * loaded anew (reload.ts): each tab writes down what is in the inbox, and the
 * next one starts its panel with that. In some runs what the next one finds
 * is an older note, one of another account, one that names bundles that are
 * gone and lacks some that are there, or none.
 *
 * What has to be so (lib/core/lastInbox.ts says why):
 * - No list has a row by the note. Every conversation in a list of ours was
 *   shown by Gmail's page in this very tab, but for the one email that is
 *   being read. And no change to mail goes by it (reload.ts sees to it that
 *   Gmail does nothing nobody asked for).
 * - Until the inbox is read the panel is the note, as long as the user has done
 *   nothing. The note is gone the moment the inbox is read, and what the
 *   panel lists at rest is what is in Gmail's inbox.
 * - A bundle that is cleared before that goes as a whole (lib/core/clearing.ts):
 *   everything of it that was there at the key, nothing that came in later,
 *   and one z brings all of it back.
 */
import { noteKey } from '../app/inboxNote';
import type { Noted } from '../core/lastInbox';
import { newestOf } from '../core/clearing';
import { bundlesOf, DEFAULT_PANEL, type Counted } from '../core/panel';
import { HOME, INBOX, labelOf, NO_LABEL, type Command, type Facts, type ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { ACCOUNT, type PageWorld } from './world';

type Dice = () => number;
type Row = Noted & { id: ThreadId };

/** What the tabs started with, and what was done while the note stood, in all runs so far. */
export const notes: Record<string, number> = {};
const count = (what: string): void => void (notes[what] = (notes[what] ?? 0) + 1);

const wrong = (what: string): never => {
  throw new Error(what);
};
const rowsOf = (value: unknown): Row[] => (value as { rows?: Row[] } | null)?.rows ?? [];

/** The panel's bundles as text, in no order: which there are, and how much is in each. */
const panelOf = (all: readonly { key: string; total: number; unread: number }[]): string =>
  all
    .filter((b) => b.key !== HOME)
    .map((b) => `${b.key} ${b.total} (${b.unread})`)
    .sort()
    .join(', ');
const panelFrom = (w: PageWorld, rows: readonly Counted[]): string => panelOf(bundlesOf(rows, { ...DEFAULT_PANEL, ...w.gmail.grouping }));

/** What the next tab finds where the notes are kept. */
export function noteFor(over: PageWorld, dice: Dice, say: (what: string) => void): Record<string, unknown> {
  const key = noteKey(ACCOUNT);
  const last = over.kept?.get(key) ?? null;
  const roll = dice();
  const as = (what: string, values: Record<string, unknown>): Record<string, unknown> => {
    say(`the note of the last tab: ${rowsOf(last).length ? what : 'none was written'}`);
    count(rowsOf(last).length ? what : 'none');
    return values;
  };
  if (!last || roll < 0.05) return as('none', {});
  if (roll < 0.45) return as('as it was', { [key]: last });
  if (roll < 0.65) {
    const all = over.kept!.written.filter(([k]) => k === key).map(([, value]) => value);
    return as('an older one', { [key]: all[Math.floor(dice() * all.length)] ?? last });
  }
  if (roll < 0.75) return as('of another account', { [noteKey('another@example.com')]: last });
  // Bundles that are gone, and mail that is no more; and one that is there now is missing.
  const rows = rowsOf(last);
  const labels = [...new Set(rows.flatMap((r) => r.labels))];
  const without = labels[Math.floor(dice() * labels.length)];
  const gone = [1, 2, 3].map((n) => ({ ...rows[0]!, id: `#thread-f:${9000 + n}`, unread: n > 1, labels: ['Gone', ...(n > 2 ? ['A'] : [])], labelColors: {} }));
  return as('of other bundles', { [key]: { ...(last as object), rows: [...gone, ...rows.filter((r) => !without || !r.labels.includes(without))] } });
}

/** The rules that hold in a tab from its first moment: looked at whenever something changed. `from`: what it finds where the notes are kept. */
export function noteRules(w: PageWorld, from: Record<string, unknown>): void {
  const { core } = w;
  const noted = rowsOf(from[noteKey(ACCOUNT)]);
  const shown = new Set<ThreadId>();
  let heard = 0;
  let touched = false;
  let said = '';
  core.watch(() => {
    for (; heard < w.said.length; heard++) {
      const ev = w.said[heard]!;
      if ('rows' in ev) for (const f of ev.rows) shown.add(f.id);
      if ('id' in ev && ev.id) shown.add(ev.id);
    }
    for (const list of [INBOX, core.view.key]) {
      for (const id of core.rows(list)) if (!shown.has(id) && id !== core.view.open) wrong(`${id} has a row in the list of ${list}, and Gmail's page has not shown it in this tab`);
    }
    if (core.remembers && core.readThrough) wrong('the inbox is read, and the panel goes by the note of the last tab still');
    if (core.remembers && !noted.length) wrong('there was no note for this account, and the panel goes by one');
    touched ||= core.view.open !== null || core.view.guest !== null || core.commands.open().length > 0;
    if (!core.remembers || touched) return;
    said ||= panelFrom(w, noted);
    if (panelOf(core.bundles()) !== said) wrong(`until the inbox is read the panel is the note, ${said}, and it says ${panelOf(core.bundles())}`);
  });
}

/** At rest: the panel lists what is in Gmail's inbox, and nothing of the note. */
export function panelIsGmail(w: PageWorld): void {
  if (w.core.remembers) wrong('everything is at rest, and the panel goes by the note of the last tab still');
  const [ours, theirs] = [panelOf(w.core.bundles()), panelFrom(w, w.gmail.query(INBOX))];
  if (ours !== theirs) wrong(`the panel lists ${ours}, and in Gmail's inbox is ${theirs}`);
}

/** A bundle that was cleared before the inbox was read. */
export interface Cleared {
  /** Every change made for it: the key, and the z. */
  made: Set<number>;
  /** All of it that was there at the key. */
  there: Set<ThreadId>;
  /** Everything is at rest: what of it is to be out of the inbox. (What could not be done, and was said to the user, is as Gmail has it.) */
  over(): { out: Set<ThreadId>; open: Set<ThreadId> };
}

/**
 * The user clears a bundle while the note stands and only some of the inbox
 * is known; mail comes in meanwhile, and now and then they take it back.
 * `not`: mail something else is still to be done to. `left`: what came in is
 * told, for whoever keeps count of the mailbox.
 */
export function clearsEarly(w: PageWorld, dice: Dice, say: (what: string) => void, not: ReadonlySet<ThreadId>, came: (f: Facts) => void): Cleared | null {
  const { core, gmail, sched } = w;
  const some = <T>(xs: readonly T[]): T => xs[Math.floor(dice() * xs.length)]!;
  const early = (): boolean => core.remembers && !core.readThrough && core.rows(INBOX).length > 0;
  for (let ms = 0; ms < 8000 && !early(); ms += 20) sched.advance(20);
  sched.advance(Math.floor(dice() * dice() * 3000));
  if (!early()) return null;
  const free = core.bundles().filter((b) => b.total > 0 && (labelOf(b.key) !== null || b.key === NO_LABEL) && !gmail.query(b.key).some((f) => not.has(f.id)));
  if (!free.length) return null;
  const { key } = some(free);
  core.show(key, dice() < 0.5 ? 'list' : 'panel');
  sched.advance(some([0, 0, 50, 400]));
  if (!early() || core.view.key !== key) return null;
  // (A message from after the newest one that is known at the key is not what the key was about, as far as anyone can tell.)
  const number = (id: ThreadId): number => Number('0x' + gmail.lastOf(id));
  const newest = newestOf(core.rows(INBOX), core.lastMessage);
  const all = gmail.query(key).filter((f) => newest !== null && number(f.id) <= Number('0x' + newest)).map((f) => f.id);
  const rows = core.rows().length;
  const c: Command | null = core.clear({ type: 'archive' });
  say(`${sched.now} ${key} is cleared while the note stands, with ${rows} of ${all.length} known${c ? ` = #${c.id}` : ''}`);
  if (!c) return null;
  count(rows < all.length ? 'cleared with some of it unknown' : 'cleared with all of it known');
  const made = new Set([c.id]);
  const there = new Set([...all, ...c.ids]);
  if (dice() < 0.6) {
    sched.advance(Math.floor(dice() * 1500));
    const label = labelOf(key);
    const f = mail(`thread-f:${8000 + Math.floor(dice() * 900)}`, label === null ? [] : [label], { unread: true });
    gmail.arrive(f);
    came(f);
    count('new mail for a bundle that was cleared');
    say(`${sched.now} new mail for it: ${f.id}`);
  }
  let z: Command | null = null;
  if (dice() < 0.4) {
    sched.advance(some([0, 200, 1500, 6000, 20_000]));
    z = core.undo();
    say(`${sched.now} z${z ? ` = #${z.id} ${z.state}` : ''}`);
    if (z) made.add(z.id);
    // (Where it could not be done it is back by itself, and z is about something else.)
    if (c.state !== 'failed' && z !== c && z?.undoes !== c.id) wrong(`z after a bundle was cleared is about ${z ? `#${z.undoes ?? z.id}` : 'nothing'}, and not about #${c.id}`);
    count('and taken back');
  }
  return {
    made,
    there,
    over() {
      const failed = c.state === 'failed' || z?.state === 'failed';
      const open = new Set([...(failed ? there : []), ...(c.missed ?? []), ...(z?.missed ?? [])]);
      return { open, out: new Set([...there].filter((id) => !z && !open.has(id))) };
    },
  };
}
