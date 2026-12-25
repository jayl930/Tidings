/**
 * The word to the user that a change could not be made. A key changes our
 * list at once and Gmail is told behind it; when Gmail does not carry the
 * change out after all, the row comes back, and this says why: in the
 * place of Gmail's own notice, looking like it (lib/engine/notice.ts).
 *
 * - The newest wins, as with Gmail's own notices: a later failure takes
 *   the place of the one before, with the whole time to itself.
 * - It gives way to a notice Gmail shows after it: the user has gone on
 *   to something else.
 * - It goes at once when the user closes it.
 * - Otherwise it goes by itself after as long as Gmail's own stays. It
 *   does not go because the user moves on to another bundle or an email.
 *
 * This is the one place that takes the failures out of the core. No clock
 * of its own: time is handed to it.
 */
import { CATEGORIES } from '../core/ops';
import type { Command } from '../core/types';

/** How long the notice stays when nothing else happens: as long as Gmail's own, which was measured at 9975 to 9987 ms (live 2026-12-24). */
export const NOTICE_MS = 10_000;
/** How many of the last notices are remembered. */
export const KEPT_NOTICES = 50;

/** Where the core's failures come from. */
export interface FailureSource {
  /** The commands given up since this was last asked. */
  failures(): Command[];
}

/** Where the notice is shown: the engine. */
export interface NoticePlace {
  /** Our notice says this, in place of whatever it said. */
  showNotice(words: string): void;
  /** Our notice goes. */
  hideNotice(): void;
  /** Runs when a notice of Gmail's own comes on show. */
  onNotice: (() => void) | null;
  /** Runs when something the user asked Gmail itself for could not be done (lib/engine/act/gmails.ts). */
  onWords?: ((words: string) => void) | null;
}

/** A failure the user was told of, and in which words. */
export interface Told {
  command: Command;
  words: string;
}

/** What the user is told about a command that was given up. */
export function wordsFor(c: Pick<Command, 'op' | 'ids' | 'undoes'>): string {
  // (Whatever z was to take back: the change is the opposite one, which the user never asked for in so many words.)
  if (c.undoes !== undefined) return "Couldn't undo.";
  const n = c.ids.length;
  if (c.op.type === 'archive' || c.op.type === 'trash') {
    const verb = c.op.type === 'archive' ? 'archive' : 'delete';
    return n === 1 ? `Couldn't ${verb} the conversation.` : `Couldn't ${verb} ${n} conversations.`;
  }
  if (c.op.type === 'read') {
    const as = c.op.on ? 'read' : 'unread';
    return n === 1 ? `Couldn't mark as ${as}.` : `Couldn't mark ${n} conversations as ${as}.`;
  }
  if (c.op.type === 'star') {
    const verb = c.op.on ? 'star' : 'unstar';
    return n === 1 ? `Couldn't ${verb} the conversation.` : `Couldn't ${verb} ${n} conversations.`;
  }
  if (c.op.type === 'label') {
    const { label, on } = c.op;
    const them = n === 1 ? 'the conversation' : `${n} conversations`;
    if (CATEGORIES.has(label)) return `Couldn't move ${them} to ${label}.`;
    return on ? `Couldn't add the label ${label} to ${them}.` : `Couldn't take the label ${label} off ${them}.`;
  }
  return "Couldn't make the change.";
}

export class Notice {
  /** The last failures the user was told of, oldest first. */
  readonly told: Told[] = [];
  /** The wait until the notice on show goes by itself. */
  private wait: (() => void) | null = null;

  /** `after`: `fn` runs `ms` from now, and the call it returns takes that back. */
  constructor(
    private core: FailureSource,
    private place: NoticePlace,
    private after: (ms: number, fn: () => void) => () => void,
  ) {
    place.onNotice = () => this.hide();
    place.onWords = (words) => this.show(words);
  }

  /** Something changed in the core: what was given up is said, the newest where there are several. */
  take(): void {
    for (const command of this.core.failures()) {
      const words = wordsFor(command);
      this.told.push({ command, words });
      if (this.told.length > KEPT_NOTICES) this.told.shift();
      this.show(words);
    }
  }

  private show(words: string): void {
    this.wait?.();
    this.place.showNotice(words);
    this.wait = this.after(NOTICE_MS, () => this.hide());
  }

  private hide(): void {
    if (!this.wait) return;
    this.wait();
    this.wait = null;
    this.place.hideNotice();
  }

  /** The user closed it: its button was pressed. */
  close(): void {
    this.hide();
  }

  /** Nothing of ours stays in Gmail's notice area. */
  stop(): void {
    this.place.onNotice = this.place.onWords = null;
    this.hide();
  }
}
