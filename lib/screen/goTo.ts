/**
 * Gmail's "go to" keys: a plain g, and within a second the letter of a
 * place. g i is the inbox, g s Starred, g t Sent, g d Drafts, g a All Mail,
 * g l a label. Both keys are Gmail's, wherever the keys are: were the
 * letter one of ours, g d would delete what is under the cursor and g l
 * open our label picker over Gmail's own box for it (live 2026-12-18, in
 * the structure in use).
 *
 * - Gmail waits for the letter (live: g, half a second, i went to the
 *   inbox). It is taken for g's for one second. After that it is what it is
 *   without a g.
 * - A letter that leads nowhere is nobody's: Gmail could take it for the
 *   key by itself, and g e would archive.
 * - Escape right after g takes it back, and does nothing else.
 * - Any other key that types nothing (an arrow, Enter) ends it as well, and
 *   does what it always does. Shift and the like by themselves do not.
 *
 * Which of these goes on to Gmail from where is the table's to say
 * (`goesOn` in keyTable.ts). Gmail takes them only where its keys are turned
 * on in its settings.
 */

/** A letter this soon after a plain g is about where to go. */
export const GO_MS = 1000;

/** The letters that lead somewhere: the inbox, Starred, Snoozed, Sent, Drafts, All Mail, a label, Tasks, Contacts. */
const PLACES = new Set(['i', 's', 'b', 't', 'd', 'a', 'l', 'k', 'c']);
/** They go down before the key they belong to. */
const ALONE = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

/** What a key is right after a g: a place of Gmail's, the inbox (which is ours too), a letter that leads nowhere, or Escape. */
export type AfterG = 'place' | 'inbox' | 'nowhere' | 'over';

export class GoTo {
  /** When the last key was a plain g: the moment it went down. */
  private at = -Infinity;

  /**
   * A key goes down at the moment `now`: what it is after a g. Null: no g
   * came right before it, or it has nothing to do with one. `plain`:
   * neither held with Ctrl and the like, nor typed into anything.
   */
  next(key: string, shift: boolean, plain: boolean, now: number): AfterG | null {
    if (ALONE.has(key)) return null;
    const soon = now - this.at < GO_MS;
    this.at = plain && !shift && key === 'g' ? now : -Infinity;
    if (!soon || !plain || key === 'g') return null;
    if (key === 'Escape') return 'over';
    if (key.length !== 1) return null;
    if (shift || !PLACES.has(key)) return 'nowhere';
    return key === 'i' ? 'inbox' : 'place';
  }
}
