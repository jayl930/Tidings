/** The panel folded and unfolded: by hand, by an email beside the list, and by both. */
import { describe, expect, it } from 'vitest';
import { Fold, type FoldLook } from './fold';

/** A panel, how it is kept, and everything that was said to be kept. */
function made(look: Partial<FoldLook> = {}): { fold: Fold; look: FoldLook; kept: boolean[] } {
  const now: FoldLook = { collapsed: false, autoCollapse: true, ...look };
  const kept: boolean[] = [];
  const fold = new Fold(
    () => now,
    (collapsed) => {
      kept.push(collapsed);
      now.collapsed = collapsed;
    },
  );
  return { fold, look: now, kept };
}
const stands = (fold: Fold, beside: boolean): string => (fold.stand(beside).rail ? 'rail' : 'wide');

describe('the fold of the panel', () => {
  it('by hand is kept, with an email beside the list or without one', () => {
    const { fold, kept } = made();
    expect(stands(fold, false)).toBe('wide');
    fold.toggle();
    expect([stands(fold, false), stands(fold, true), kept]).toEqual(['rail', 'rail', [true]]);
    expect(stands(fold, false)).toBe('rail');
    fold.toggle();
    expect([stands(fold, false), kept]).toEqual(['wide', [true, false]]);
  });

  it('is there by itself while an email stands beside the list, and not for someone who turned that off', () => {
    const { fold } = made();
    expect([stands(fold, false), stands(fold, true), stands(fold, false)]).toEqual(['wide', 'rail', 'wide']);
    const off = made({ autoCollapse: false }).fold;
    expect([stands(off, false), stands(off, true)]).toEqual(['wide', 'wide']);
  });

  it('is undone by hand beside an email for as long as one stands there: nothing of that is kept', () => {
    const { fold, kept } = made();
    fold.stand(true);
    fold.toggle();
    expect([stands(fold, true), stands(fold, true)]).toEqual(['wide', 'wide']);
    // Folded again the same way, and unfolded once more.
    fold.toggle();
    expect(stands(fold, true)).toBe('rail');
    fold.toggle();
    expect(stands(fold, true)).toBe('wide');
    // The email is closed; the next one folds the panel again.
    expect([stands(fold, false), stands(fold, true)]).toEqual(['wide', 'rail']);
    expect(kept).toEqual([]);
  });

  it('is undone by hand once, whichever of the two folded it', () => {
    const { fold, kept } = made({ collapsed: true });
    expect(stands(fold, true)).toBe('rail');
    fold.toggle();
    expect([stands(fold, true), kept]).toEqual(['wide', [false]]);
    expect(stands(fold, false)).toBe('wide');
  });

  it('is undone by `unfold`, and stays undone', () => {
    const { fold, kept } = made({ collapsed: true });
    fold.stand(false);
    fold.unfold();
    fold.unfold();
    expect([stands(fold, false), kept]).toEqual(['wide', [false]]);
    fold.stand(true);
    fold.unfold();
    expect([stands(fold, true), kept]).toEqual(['wide', [false]]);
  });
});
