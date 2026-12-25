/**
 * What is in the inbox, noted down for the options page: it knows an
 * account by this, and which labels there are with their colours, to be
 * pinned or hidden (lib/options/store.ts). The structure in use keeps the
 * same note, under the same name and in the same shape (lib/persist.ts), and
 * starts with it: whoever goes back to it finds the panel as it was.
 *
 * It is written once the whole inbox was read, and again when it is another,
 * a moment after the last change: a run of changes is one write. It is kept
 * on this computer only.
 */
import type { Core } from '../core/core';
import { INBOX } from '../core/types';
import type { Env } from '../engine/env';
import type { Kept } from './item';

/** This long after the last change it is written. */
export const NOTE_MS = 1_000;

export const noteKey = (account: string): string => 'local:inbox:' + account;

export class InboxNote {
  private account: string | null = null;
  private timer: (() => void) | null = null;
  private stops: (() => void)[] = [];
  /** The rows as they were last written. */
  private said = '';

  constructor(
    private env: Pick<Env, 'after'>,
    private core: Core,
    private kept: Kept,
    private now: () => number,
  ) {
    this.stops.push(core.watch(() => this.soon()));
  }

  use(account: string): void {
    this.account = account;
    this.said = '';
    this.soon();
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.timer?.();
    this.timer = null;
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
    if (this.account === null || this.core.resorting) return;
    const rows = this.core.rows(INBOX).map((id) => {
      const { unread, important, senders, labels, labelColors, subject } = this.core.facts(id)!;
      return { id: '#' + id, unread, important: important === true, senders, labels, labelColors, subject };
    });
    const said = JSON.stringify(rows);
    if (said === this.said) return;
    this.said = said;
    this.kept.write(noteKey(this.account), { at: this.now(), rows }, () => {});
  }
}
