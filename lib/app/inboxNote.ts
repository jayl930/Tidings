/**
 * What is in the inbox, noted down for the options page: it knows an
 * account by this, and which labels there are with their colours, to be
 * pinned or hidden (lib/options/store.ts). Browsers of today hold it, written
 * by any version, so its name and its shape stay as they are
 * (inboxNote.test.ts).
 *
 * All of Gmail's labels are in it too, as the label picker last read them
 * (`labels`; Gmail is never asked for them only for this). No note has them
 * until a picker was open. Other tabs write the note as well: what is kept of
 * them stays, unless this tab has read them since it last wrote.
 *
 * A tab starts with it as well: until this tab has read the inbox the panel
 * lists it as it was (lib/core/lastInbox.ts, which says what that may be used
 * for and what not). A note that is not as it is written here is as none, and
 * so is one without a single conversation: that nothing is left is only said
 * once it is known.
 *
 * It is written once the whole inbox was read, and again when it is another,
 * a moment after the last change: a run of changes is one write. Of an inbox
 * that is too long to be read to its end it has the newest part. It is kept
 * on this computer only.
 */
import type { Core } from '../core/core';
import { INBOX } from '../core/types';
import type { Env } from '../engine/env';
import { MOST_READ } from '../engine/inbox';
import type { Noted } from '../core/lastInbox';
import { fields, type Kept } from './item';

/** This long after the last change it is written. */
export const NOTE_MS = 1_000;

/** The panel lists nothing for so long at most, ms, while the browser's storage is asked for the note and the settings. It takes some hundredths of a second. */
export const DUE_MS = 1_000;

/** So long at most it counts as not known whether there is a note, ms: Gmail's page may never say whose mail it is, and until it does nobody can look. */
export const SOUGHT_MS = 5_000;

export const noteKey = (account: string): string => 'local:inbox:' + account;

const textsOf = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null);

/** A kept value as the inbox it was made of. Null: it is no such note. */
export function asNoted(value: unknown): Noted[] | null {
  const { rows } = fields(value);
  if (!Array.isArray(rows) || !rows.length) return null;
  const all = rows.map(fields).map(({ id, unread, labels, labelColors, senders, subject }): Noted | null => {
    const texts = textsOf(labels);
    if (typeof id !== 'string' || typeof unread !== 'boolean' || !texts) return null;
    const colors = Object.entries(fields(labelColors)).filter((c): c is [string, string] => typeof c[1] === 'string');
    return { id: id.replace(/^#/, ''), unread, labels: texts, labelColors: Object.fromEntries(colors), senders: textsOf(senders) ?? [], subject: typeof subject === 'string' ? subject : '' };
  });
  return all.includes(null) ? null : (all as Noted[]);
}

/** The labels of Gmail's that were noted with it. Null: none were. */
export const notedLabels = (value: unknown): string[] | null => textsOf(fields(value).labels);

export class InboxNote {
  private account: string | null = null;
  private timer: (() => void) | null = null;
  private stops: (() => void)[] = [];
  /** The note as it was found, until the panel has it. */
  private last: Noted[] | null = null;
  /** The browser's storage was asked for it, and the panel has yet to hear what came of that. */
  due = false;
  /** Whether there is a note is known, or was waited for long enough. (A tab on another view of Gmail's has no rows to go by: it would say that the inbox was never opened.) */
  sought = false;
  private over = false;
  /** The rows as they were last written. */
  private said = '';
  /** Gmail's labels as they were last read in this tab, and whether they are still to be written. */
  private names: { all: string[]; due: boolean } | null = null;
  /** What the rows of the note are made of, as it stood when a write was last due for it: the mail, by the number of its changes (Mail.rev), and whether the inbox was read through. */
  private from: readonly [number, boolean] | null = null;

  constructor(
    private env: Pick<Env, 'after'>,
    private core: Core,
    private kept: Kept,
    private now: () => number,
    /** Which labels are bundles is known: the user's own settings were read. */
    private ready: () => boolean = () => true,
  ) {
    this.stops.push(core.watch(() => this.changed()), env.after(SOUGHT_MS, () => this.given()));
  }

  use(account: string): void {
    this.account = account;
    this.said = '';
    this.soon();
    this.due = true;
    this.stops.push(this.env.after(DUE_MS, () => this.given()));
    this.kept.read(noteKey(account), (value) => {
      if (this.account !== account || this.over) return;
      this.last = asNoted(value) ?? [];
      this.tell();
    });
  }

  /** It took too long: the panel lists what it can without it. (Should it still come, it counts.) */
  private given(): void {
    if (!this.due && this.sought) return;
    this.due = false;
    this.sought = true;
    this.core.update(() => {});
  }

  /** The panel starts with it, once it is known by which settings. */
  tell(): void {
    if (!this.last || !this.ready()) return;
    const rows = this.last;
    this.last = null;
    this.due = false;
    this.sought = true;
    this.core.remember(rows);
  }

  /** The label picker has read all of Gmail's labels. */
  labelsRead(all: string[]): void {
    if (this.names && this.names.all.join('\n') === all.join('\n')) return;
    this.names = { all, due: true };
    this.said = '';
    this.soon();
  }

  stop(): void {
    this.over = true;
    for (const s of this.stops.splice(0)) s();
    this.timer?.();
    this.timer = null;
  }

  /**
   * The core is another. A write is due where the mail is, or was read through since: most changes are neither (the
   * cursor moves, a row is ticked, a screen is gone to), and the note is what it was. (Each of them put the write off
   * by NOTE_MS and had the whole inbox written out to be compared, with nobody to read it: 0.75ms with 500
   * conversations, a second after each run of keys, 2027-01-02.)
   */
  private changed(): void {
    const now = [this.core.mail.rev, this.core.readThrough] as const;
    if (this.from?.[0] === now[0] && this.from[1] === now[1]) return;
    this.from = now;
    this.soon();
  }

  private soon(): void {
    this.timer?.();
    this.timer = this.env.after(NOTE_MS, () => {
      this.timer = null;
      this.write();
    });
  }

  private write(): void {
    // (Until the inbox was read there is nothing to say of it, and what was noted before stands.)
    if (this.account === null || !this.core.readThrough) return;
    const rows = this.core.rows(INBOX).slice(0, MOST_READ).map((id) => {
      const { unread, important, senders, labels, labelColors, subject } = this.core.facts(id)!;
      return { id: '#' + id, unread, important: important === true, senders, labels, labelColors, subject };
    });
    const said = JSON.stringify(rows);
    if (said === this.said) return;
    this.said = said;
    const key = noteKey(this.account);
    const write = (labels: string[] | null): void => this.kept.write(key, { at: this.now(), rows, ...(labels && { labels }) }, () => {});
    const { names } = this;
    if (names?.due) {
      names.due = false;
      return write(names.all);
    }
    // (Too late once there are other rows or labels to write, or were.)
    this.kept.read(key, (value) => value !== undefined && !this.over && said === this.said && names === this.names && write(notedLabels(value)));
  }
}
