/**
 * What the label picker is about and what it does, without the page: its
 * conversations, the labels it offers, what stands in its box, the row the
 * keys are on, and what picking a label does. Its keys and its door are in
 * picker.ts, how it looks in lib/widgets/picker.ts. All of it behaves as
 * the picker of the structure in use (lib/keys/labelPicker.ts), without
 * what that one has to do about Gmail's own label menu.
 *
 * - Its conversations are fixed when it opens. How their labels stand is
 *   asked of the core each time, so a change shows the moment it is made,
 *   also one that came from somewhere else.
 * - The labels they had when it opened come first and stay there: a row
 *   never jumps to another place while the user works.
 * - The labels offered are Gmail's own list, asked for each time the
 *   picker opens. Until the answer is there it goes by the list as it was
 *   last read, and before it was ever read by the labels of the mail in the
 *   inbox and of the bundles. Only the answer can say that there is no
 *   label of some name.
 * - Picking a label takes it off when all the conversations have it, and
 *   puts it on all of them otherwise. Each is one command to the core.
 * - A change that would take a conversation out of the list on screen (the
 *   bundle's own label taken off, any label put on in "No label") waits
 *   until the picker closes. It shows in the picker, the core does not know
 *   of it yet, and picked once more it is as if nothing had been. So no row
 *   leaves behind the open picker, and closing makes these changes, last.
 */
import type { Core } from '../core/core';
import { INBOX, type Command, type Op, type ThreadId } from '../core/types';
import type { Then } from '../core/view';

/** A label on all of the conversations, on none, or on some of them. */
export type Check = 'on' | 'off' | 'some';

/** A label as Gmail has it. */
export interface LabelInfo {
  /** Its whole path (Projects/Atlas). */
  label: string;
  /** Its colour. Empty when it has none, or it is not known. */
  color: string;
}

/** What the picker asks of the engine. */
export interface LabelSource {
  /** Every label of the user's in Gmail's order, as last read. Null: never read. */
  labels(): readonly LabelInfo[] | null;
  /** Read them now, with nothing of it in sight. Always answered by `onLabels`. */
  readLabels(): void;
  /** Runs when that reading is over: also when the labels are as they were, or could not be read. */
  onLabels: (() => void) | null;
}

/** One label as the picker lists it. */
export interface PickerRow extends LabelInfo {
  check: Check;
  /** Gmail has yet to make the change. */
  pending: boolean;
  /** Gmail did not make it. */
  failed: boolean;
}

/** The labels a search shows: those with a part of their path that starts with it first, each group in the order of the list. */
export function matching<T extends { label: string }>(all: readonly T[], text: string): T[] {
  const s = text.toLowerCase();
  const starts = (l: T): number => {
    const path = l.label.toLowerCase();
    return path.startsWith(s) || path.split('/').some((part) => part.startsWith(s)) ? 0 : 1;
  };
  return all.filter((l) => l.label.toLowerCase().includes(s)).sort((a, b) => starts(a) - starts(b));
}

const over = (c: Command): boolean => c.state === 'done' || c.state === 'failed' || c.state === 'cancelled';

export class Picking {
  /** What stands in the box. */
  private typed = '';
  /** The row the keys are on. */
  private at = 0;
  /** The labels any of the conversations had when it opened. */
  private own: Set<string>;
  /** The labels there are, as they were known when it opened, and from the moment they were read: the list never shifts under the keys in between. */
  private all: LabelInfo[];
  /** The email it is about, when that was being read. */
  private reading: ThreadId | null;
  /** The reading of Gmail's labels is over that was asked for as it opened. */
  private read = false;
  /** Changes that wait until the picker closes: put on (true) or taken off. */
  private later = new Map<string, boolean>();
  /** The last command for each label. */
  private made = new Map<string, Command>();
  /** Enter was pressed on a name no label known so far has: it may be among those still being read. */
  private owed = false;

  /**
   * `ids`: its conversations. `then`: what follows when a change takes the
   * email being read out of the list (see Core.act), asked at that moment.
   */
  constructor(
    private core: Core,
    private source: LabelSource,
    readonly ids: readonly ThreadId[],
    private then: () => Then,
  ) {
    const open = core.view.open;
    this.reading = open !== null && ids.length === 1 && ids[0] === open ? open : null;
    this.own = new Set(ids.flatMap((id) => core.facts(id)?.labels ?? []));
    this.all = this.offered();
  }

  // ---- what it shows ----

  /** What it is about: the subject of the one conversation, or how many there are. */
  get about(): string {
    return this.ids.length > 1 ? `${this.ids.length} conversations` : (this.core.facts(this.ids[0]!)?.subject ?? '');
  }

  /** Who the one conversation is from. Nothing for an email that is open: it says so itself. */
  get from(): string {
    return this.ids.length > 1 || this.reading !== null ? '' : (this.core.facts(this.ids[0]!)?.senders[0] ?? '');
  }

  get text(): string {
    return this.typed;
  }

  get lit(): number {
    return this.at;
  }

  /** The reading of Gmail's labels that was asked for as it opened is over: a search that finds none can say so. */
  get whole(): boolean {
    return this.read;
  }

  /** The labels in the order they are shown. Null: not one is known yet. */
  rows(): PickerRow[] | null {
    const { all, own } = this;
    if (!all.length && !this.read) return null;
    const stands = this.standing();
    const found = this.typed ? matching(all, this.typed) : [...all.filter((l) => own.has(l.label)), ...all.filter((l) => !own.has(l.label))];
    return found.map((l) => {
      const waits = this.later.get(l.label);
      const c = waits === undefined ? this.made.get(l.label) : undefined;
      return { ...l, check: waits === undefined ? stands(l.label) : waits ? 'on' : 'off', pending: !!c && !over(c), failed: c?.state === 'failed' };
    });
  }

  /** How many of the rows are the conversations' own, which come first. Null while something is searched for: then it is one list. */
  get first(): number | null {
    return this.typed ? null : this.all.filter((l) => this.own.has(l.label)).length;
  }

  /** The labels there are, each once, with the colours known. */
  private offered(): LabelInfo[] {
    const colors = new Map<string, string>();
    const here = new Set<string>();
    for (const id of this.core.rows(INBOX)) {
      const f = this.core.facts(id)!;
      for (const l of f.labels) here.add(l);
      for (const [l, c] of Object.entries(f.labelColors)) if (c && !colors.has(l)) colors.set(l, c);
    }
    for (const b of this.core.bundles()) {
      if (!b.label) continue;
      here.add(b.label);
      if (b.color) colors.set(b.label, b.color);
    }
    const listed = this.source.labels();
    const names = new Set(listed ? listed.map((l) => l.label) : [...here].sort((a, b) => a.localeCompare(b)));
    // Gmail's list may have been read before one of theirs was made.
    for (const l of this.own) names.add(l);
    for (const l of listed ?? []) if (l.color) colors.set(l.label, l.color);
    return [...names].map((label) => ({ label, color: colors.get(label) ?? '' }));
  }

  /** How each label stands on the conversations, as the core has them now. */
  private standing(): (label: string) => Check {
    const held = this.ids.map((id) => new Set(this.core.facts(id)?.labels));
    return (label) => {
      const n = held.filter((labels) => labels.has(label)).length;
      return n === 0 ? 'off' : n === held.length ? 'on' : 'some';
    };
  }

  // ---- what the user does ----

  /** The box says something else: the keys are on the first label that fits. */
  type(text: string): void {
    this.typed = text;
    this.at = 0;
  }

  /** The keys go `by` rows down (up when negative), and stop at the ends. */
  move(by: number): void {
    this.at = this.within(this.at + by);
  }

  /** The keys are on this label's row (the pointer moved over it). */
  point(label: string): void {
    const i = this.rows()?.findIndex((r) => r.label === label) ?? -1;
    if (i >= 0) this.at = i;
  }

  private within(i: number): number {
    return Math.max(0, Math.min((this.rows()?.length ?? 0) - 1, i));
  }

  /**
   * Enter: the label the keys are on is picked. False: there is none. While
   * Gmail's labels are still being read, one that was typed is picked as
   * soon as they are there.
   */
  enter(): boolean {
    const row = this.rows()?.[this.at];
    if (row) this.pick(row.label);
    else this.owed = !this.read && this.typed !== '';
    return !!row;
  }

  /** The label goes off when all of the conversations have it, and on all of them otherwise. */
  pick(label: string): void {
    const waits = this.later.get(label);
    const on = waits === undefined ? this.standing()(label) !== 'on' : !waits;
    // (What waited and is picked once more is as if it had not been picked: there is nothing to change then.)
    this.later.delete(label);
    const op: Op = { type: 'label', label, on };
    if (this.core.takesOut(this.ids, op)) {
      this.later.set(label, on);
      return;
    }
    const c = this.core.actOn(this.ids, op, this.then());
    if (c) this.made.set(label, c);
  }

  // ---- what happens meanwhile ----

  /**
   * Gmail's labels were read. The keys stay on the label they are on, unless
   * nothing was typed or moved yet. True: a label the user had entered
   * already was among them, and is picked.
   */
  labelsRead(): boolean {
    const label = this.typed || this.at ? this.rows()?.[this.at]?.label : undefined;
    this.read = true;
    this.all = this.offered();
    this.at = this.within(this.at);
    if (label !== undefined) this.point(label);
    const entered = this.owed;
    this.owed = false;
    return entered && this.typed !== '' && this.enter();
  }

  /** It has nothing left to be about: none of its conversations is in the list on screen, or its email is not being read any more. */
  get over(): boolean {
    if (this.reading !== null) return this.core.view.open !== this.reading;
    const rows = this.core.rows();
    return !this.ids.some((id) => rows.includes(id));
  }

  /** A label was entered that may be among those still being read: closed now, it is picked when they are there (`labelsRead`). */
  get waits(): boolean {
    return this.owed;
  }

  /** The picker closes: what waited for that is done now, in the order it was picked. */
  finish(): void {
    const waiting = [...this.later];
    this.later.clear();
    for (const [label, on] of waiting) this.core.actOn(this.ids, { type: 'label', label, on }, this.then());
  }
}
