/**
 * The label log: every change of a label the user makes, with the labels
 * the mail had before, for the page of that name in the options. (Later it
 * is what better rules for labels are made from.) It is the log of the
 * structure in use (lib/labelLog.ts), under the same name and in the same
 * shape: both write one log, and labelLogBoth.test.ts holds the two side
 * by side.
 *
 * What goes in it comes from the core (Core.labelled), once Gmail is known
 * to have made the change. So nothing is in it that the user did not do: no
 * row that was read for the first time, no label a filter or a phone gave.
 *
 * - Two changes to one conversation within MERGE_MS are one entry: one label
 *   off and another on is "A to B". One that ends where it began is none.
 * - What is taken back with z goes out of its entry again, however long ago
 *   that was written.
 * - The log is not this tab's alone: the options page empties it, and other
 *   tabs write in it. So nothing of it is remembered here. It is read anew
 *   for every change, and one write is over before the next begins. Where it
 *   cannot be read nothing is written: that would take the rest with it.
 */
import type { Labelled } from '../core/types';
import type { Kept } from './item';

/** One entry, as it is kept. Newest first in the log. */
export interface LabelChange {
  /** When the change was made (ISO). */
  at: string;
  /** When the last part of it was. */
  updated: string;
  /** The conversation, as Gmail's rows name it ("#thread-f:…"). */
  thread: string;
  subject: string;
  /** "Name <address>", or just the names. */
  from: string;
  before: string[];
  after: string[];
  added: string[];
  removed: string[];
  link: string;
  /** 'later': found changed since the last visit. (Only the structure in use has such entries.) */
  seen: 'live' | 'later';
}

/** The time of day, for what is written down with it. */
export interface Clock {
  /** Now, in ms since 1970. */
  now(): number;
  /** Such a time as it is written down (ISO), and back. */
  write(ms: number): string;
  read(written: string): number;
}

/** What an entry says of the mail besides its labels. */
export interface About {
  subject: string;
  from: string;
  /** Its address in Gmail. */
  link: string;
}

/** Changes to one conversation this close together are one entry. */
export const MERGE_MS = 5 * 60 * 1000;

export const logKey = (account: string): string => 'local:labellog:' + account;

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const sorted = (labels: readonly string[]): string[] => [...new Set(labels)].sort();

/** The log with this change in it. `at`: when it was made. `max`: how many entries are kept. */
export function withChange(log: readonly LabelChange[], c: Labelled, about: About, at: number, max: number, clock: Clock): LabelChange[] {
  const thread = '#' + c.id;
  const was = log.find((e) => e.thread === thread && (c.undo || at - clock.read(e.updated) < MERGE_MS));
  // (It was not in the log: made before it was emptied, or while none was kept.)
  if (c.undo && !was) return [...log];
  const rest = log.filter((e) => e !== was);
  const before = was ? was.before : sorted(c.before);
  // (Labels that came from somewhere else in between are not the user's: they are left out.)
  const now = was ? was.after : before;
  const after = sorted(c.on ? [...now, c.label] : now.filter((l) => l !== c.label));
  if (same(before, after)) return rest;
  const entry: LabelChange = {
    at: was ? was.at : clock.write(at),
    updated: clock.write(at),
    thread,
    subject: about.subject || (was?.subject ?? ''),
    from: about.from || (was?.from ?? ''),
    before,
    after,
    added: after.filter((l) => !before.includes(l)),
    removed: before.filter((l) => !after.includes(l)),
    seen: 'live',
    link: about.link || (was?.link ?? ''),
  };
  return [entry, ...rest].slice(0, max);
}

export class LabelLog {
  private key: string | null = null;
  /** What is to be written down yet, oldest first. */
  private due: { change: Labelled; about: About; at: number }[] = [];
  /** The log is being read or written. */
  private busy = false;

  /** `prefs`: whether changes are written down at all, and how many are kept. */
  constructor(
    private kept: Kept,
    private clock: Clock,
    private prefs: () => { logOn: boolean; logMax: number },
  ) {}

  /** Whose log it is. (What was changed before that was known goes in it too.) */
  use(account: string): void {
    this.key = logKey(account);
    this.save();
  }

  add(change: Labelled, about: About): void {
    if (!this.prefs().logOn) return;
    this.due.push({ change, about, at: this.clock.now() });
    this.save();
  }

  private save(): void {
    const { key, clock } = this;
    if (key === null || this.busy || !this.due.length) return;
    this.busy = true;
    const over = (): void => {
      this.busy = false;
      this.save();
    };
    this.kept.read(key, (v) => {
      const due = this.due.splice(0);
      if (v === undefined) return over();
      const log = (Array.isArray(v) ? v : []) as LabelChange[];
      this.kept.write(key, due.reduce<LabelChange[]>((l, d) => withChange(l, d.change, d.about, d.at, this.prefs().logMax, clock), log), over);
    });
  }
}
