/** The edge of the panel dragged: what is shown on the way, and what is kept of it. */
import { describe, expect, it } from 'vitest';
import { MAX_WIDTH, MIN_WIDTH } from './stored';
import { Width } from './width';

/** A width that is kept, what was done with it, first to last, and frames that come when the test says so. */
function made(width = 264): { width: Width; did: string[]; frame(): void } {
  const did: string[] = [];
  let due: (() => void) | null = null;
  const frame = (fn: (at: number) => void): (() => void) => {
    expect(due).toBeNull();
    due = () => fn(0);
    return () => void (due = null);
  };
  return {
    width: new Width({ frame }, () => width, (w) => did.push(w === null ? 'as kept' : 'shows ' + w), (w) => did.push('keeps ' + (width = w))),
    did,
    frame() {
      const fn = due;
      due = null;
      fn?.();
    },
  };
}

describe('the width of the panel, dragged', () => {
  it('follows the mouse once a frame, by where it stands then, and is kept once: when the mouse lets go', () => {
    const { width, did, frame } = made();
    width.drag(3);
    width.drag(10.4);
    expect(did).toEqual([]);
    frame();
    frame();
    width.drag(20);
    frame();
    // The last step had no frame of its own any more.
    width.drag(31);
    width.drag(null);
    frame();
    expect(did).toEqual(['shows 274', 'shows 284', 'keeps 295', 'as kept']);
    // The next drag starts from there.
    width.drag(-5);
    frame();
    expect(did.at(-1)).toBe('shows 290');
  });

  it('stops at the least and at the most a panel has, and comes back from there with the mouse', () => {
    const { width, did, frame } = made();
    for (const by of [-1000, -50, 1000, 100]) {
      width.drag(by);
      frame();
    }
    width.drag(-1000);
    width.drag(null);
    expect(did).toEqual([`shows ${MIN_WIDTH}`, 'shows 214', `shows ${MAX_WIDTH}`, 'shows 364', `keeps ${MIN_WIDTH}`, 'as kept']);
  });

  it('is not kept when it comes out as it was, nor when nothing was dragged', () => {
    const { width, did, frame } = made();
    width.drag(9);
    frame();
    width.drag(0);
    width.drag(null);
    width.drag(null);
    expect(did).toEqual(['shows 273', 'as kept']);
  });

  it('does nothing more once it is stopped', () => {
    const { width, did, frame } = made();
    width.drag(9);
    width.stop();
    frame();
    expect(did).toEqual([]);
  });
});
