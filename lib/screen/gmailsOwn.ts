/**
 * What the buttons of our toolbar ask of whoever does Gmail's own things for
 * mail named by its id: report it as spam, snooze it, mute it, move it, make
 * a task of it, and the rest of Gmail's menu More. That is the engine's work
 * (lib/engine/act/gmails.ts). `at`: the button of ours that was pressed: a
 * menu of Gmail's comes up under it.
 */
import type { ThreadId } from '../core/types';

export type GmailsAct = 'spam' | 'snooze' | 'mute' | 'move' | 'tasks' | 'more';

export interface GmailsOwn {
  run(act: GmailsAct, ids: readonly ThreadId[], at: HTMLElement): void;
}

/** Whoever has someone for that, or has not (yet). */
export interface HasGmails {
  gmails?: GmailsOwn | null;
}
