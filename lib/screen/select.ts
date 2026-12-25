/**
 * Gmail's keys for ticking many rows at once: * and within a second a
 * letter. a is all of them, n none, r the read ones, u the unread ones, s
 * the starred ones, t those without a star. They are what the menu of the
 * box in the toolbar has, and tick the rows of our list (toolbar.ts).
 *
 * Any other key after the * is what it is by itself.
 */
import type { BarChoice } from '../engine/barMenu';
import { GO_MS } from './goTo';

export type RowsOf = Exclude<BarChoice, 'readAll'>;

const LETTERS: Record<string, RowsOf> = { a: 'all', n: 'none', r: 'read', u: 'unread', s: 'starred', t: 'unstarred' };

export class Select {
  /** When the last key was a *: the moment it went down. */
  private at = -Infinity;

  /** A key goes down at the moment `now`: which rows it is about after a *. Null: none came right before it, or it is no letter of these. */
  next(key: string, shift: boolean, plain: boolean, now: number): RowsOf | null {
    // (Shift goes down before the * does, and by itself is no key.)
    if (key === 'Shift') return null;
    const soon = now - this.at < GO_MS;
    this.at = plain && key === '*' ? now : -Infinity;
    return (soon && plain && !shift && LETTERS[key]) || null;
  }
}
