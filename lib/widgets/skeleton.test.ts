/** Home before it is known what is on it, as it is drawn: which shapes, for how many rows, and how they go. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { FADE_MS, MOST_ROWS, Skeleton, type SkeletonState } from './skeleton';

/** A band to draw under. `moves`: the browser can move things, and what is moved is written down. `less`: the user asked for less motion. */
function made({ moves = true, less = false } = {}) {
  const win = new Window();
  const place = win.document.createElement('div') as unknown as HTMLElement;
  win.document.body.append(place as never);
  const runs: { frames: Keyframe[]; o: KeyframeAnimationOptions; onfinish: (() => void) | null }[] = [];
  const proto = win.HTMLElement.prototype as unknown as HTMLElement;
  const animate = (frames: unknown, o: unknown): Animation => {
    const run = { frames: frames as Keyframe[], o: o as KeyframeAnimationOptions, onfinish: null };
    runs.push(run);
    return run as unknown as Animation;
  };
  // (Every page of these scenes is made of the same elements.)
  Object.assign(proto, { animate: moves ? animate : undefined });
  Object.assign(win, { matchMedia: () => ({ matches: less }) });
  const it = new Skeleton(place);
  const draw = (s: Partial<SkeletonState>): void => it.render({ cards: null, fades: true, narrow: false, dark: false, ...s });
  const own = (): HTMLElement | null => place.firstElementChild as HTMLElement | null;
  const q = (s: string): HTMLElement[] => [...(own()?.shadowRoot?.querySelectorAll<HTMLElement>(s) ?? [])];
  return { it, place, draw, own, q, runs };
}
const TWO = [{ name: 'Starred', rows: 9 }, { name: 'Important', rows: 0 }];

describe('Home before it is known what is on it', () => {
  it('has a card for each one it had, with its name, how much was in it, and shapes for as many rows, up to a few', () => {
    const { draw, own, q } = made();
    draw({ cards: TWO });
    expect(own()!.getAttribute('aria-hidden')).toBe('true');
    expect(q('.name').map((n) => [n.firstChild!.textContent, n.querySelector('span')!.textContent])).toEqual([['Starred', '9'], ['Important', '0']]);
    // (One at the least: a card is never without a row.)
    expect(q('.card').map((c) => c.querySelectorAll('.row').length)).toEqual([MOST_ROWS, 1]);
    expect([...q('.row')[0]!.children].map((x) => x.className)).toEqual(['box', 'star', 'who', 'about', 'date']);
    // The subjects are not all as wide as each other.
    expect(new Set(q('.about').map((a) => a.style.getPropertyValue('--w'))).size).toBeGreaterThan(3);
  });

  it('stands as it is while it says the same, and follows the shape of the rows and the theme', () => {
    const { draw, own, q } = made();
    draw({ cards: TWO });
    const [was, row] = [own(), q('.row')[0]];
    draw({ cards: [...TWO] });
    expect([own() === was, q('.row')[0] === row, q('.cards')[0]!.className]).toEqual([true, true, 'cards']);
    draw({ cards: TWO, narrow: true, dark: true });
    expect([own() === was, q('.cards').map((c) => c.className), own()!.getAttribute('data-theme')]).toEqual([true, ['cards narrow'], 'dark']);
  });

  it('has the icons of the toolbar over the cards until the toolbar itself is there, each where it will stand', () => {
    const { draw, q } = made();
    draw({ cards: TWO, bar: true });
    expect([q('.tool').map((x) => x.style.left), q('.card').length]).toEqual([['24px', '44px', '84px', '124px'], 2]);
    draw({ cards: TWO, bar: false });
    expect([q('.tool').length, q('.card').length]).toEqual([0, 2]);
  });

  it('fades away over what comes in its place, and is gone then', () => {
    const { draw, own, runs } = made();
    draw({ cards: TWO });
    draw({});
    draw({});
    expect(runs.map((r) => [r.frames.map((f) => f.opacity), r.o.duration])).toEqual([[[1, 0], FADE_MS]]);
    expect(own()).not.toBeNull();
    runs[0]!.onfinish!();
    expect(own()).toBeNull();
    // There was nothing to wait for: nothing fades.
    draw({});
    expect([own(), runs.length]).toEqual([null, 1]);
  });

  it('is gone in one step where something else came on screen, also from the middle of its way out', () => {
    const { draw, own, runs } = made();
    draw({ cards: TWO });
    draw({ fades: false });
    expect([own(), runs.length]).toEqual([null, 0]);
    draw({ cards: TWO });
    draw({});
    draw({ fades: false });
    expect([own(), runs[0]!.onfinish]).toEqual([null, null]);
  });

  it('that has to be waited for again on its way out is there whole', () => {
    const { draw, own, q, runs } = made();
    draw({ cards: TWO });
    const was = own();
    draw({});
    draw({ cards: TWO });
    expect([own() === was, q('.card').length, runs[0]!.onfinish]).toEqual([false, 2, null]);
  });

  it.each([{ less: true }, { moves: false }])('is gone at once with no motion (%o)', (how) => {
    const { draw, own } = made(how);
    draw({ cards: TWO });
    draw({});
    expect(own()).toBeNull();
  });
});
