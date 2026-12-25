/**
 * The page glides over when an email folds the panel of bundles, and back
 * when it is closed (lib/engine/glide.ts), on the whole of the new
 * structure: what the browser is asked to move, by how far and for how
 * long, and that nothing of it stays on the page. (How it looks, frame by
 * frame beside the structure in use: e2e/v2-fold.mjs.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { DIVIDE_ID, GLIDE, HOST_ID, middleOf, PANE_ID, PANEL, PANEL_ID, STAGE } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail('thread-f:' + (n - i), []));

/** Something the browser was asked to move. */
interface Run {
  el: HTMLElement;
  from: Keyframe;
  to: Keyframe;
  how: KeyframeAnimationOptions;
  on: boolean;
  /** How far it has come on its curve, 0 to 1. Null: it is over. */
  progress: number | null;
  /** It is over. */
  end(): void;
}

let world: AppWorld | null = null;
let proto: HTMLElement | null = null;
afterEach(() => {
  world?.dispose();
  // (Every page of these scenes is made of the same elements.)
  if (proto) Reflect.deleteProperty(proto, 'animate');
  world = proto = null;
});

/** The app at rest beside Gmail's split layout, in a browser that can animate: what it is asked for is kept. */
function start(o: AppWorldOptions = {}, less = false) {
  const w = (world = appWorld(box(6), { split: true, ...o, quirks: { bySelf: 0 } }));
  w.sched.advance(10_000);
  const doc = w.gmail.doc;
  const root = doc.documentElement;
  const win = doc.defaultView! as unknown as { HTMLElement: typeof HTMLElement; matchMedia: (q: string) => { matches: boolean } };
  if (less) win.matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
  const runs: Run[] = [];
  proto = win.HTMLElement.prototype;
  proto.animate = function (this: HTMLElement, frames: Keyframe[], how: KeyframeAnimationOptions): Animation {
    let over!: () => void;
    let not!: (why: Error) => void;
    const finished = new Promise<void>((yes, no) => ([over, not] = [yes, no]));
    const run = { el: this, from: frames[0]!, to: frames[1]!, how, on: true, progress: 0 as number | null, end: () => {} };
    const anim = {
      startTime: null,
      finished,
      onfinish: null as (() => void) | null,
      effect: { getComputedTiming: () => ({ progress: run.progress }) },
      cancel: () => {
        run.on = false;
        not(new Error('cancelled'));
      },
    };
    run.end = () => {
      run.progress = null;
      anim.onfinish?.();
      over();
    };
    finished.catch(() => {});
    runs.push(run);
    return anim as unknown as Animation;
  } as typeof proto.animate;
  const at = (id: string): HTMLElement => doc.getElementById(id)!;
  const column = doc.querySelector<HTMLElement>('div.nH.bkK')!;
  const parts: [string, HTMLElement][] = [
    ['list', at(HOST_ID)],
    ['divider', at(DIVIDE_ID)],
    ['pane', at(PANE_ID)],
    ['column', column],
    ['email', column.querySelector<HTMLElement>('div.Tm')!],
    ['buttons', column.querySelector<HTMLElement>('div.aeH')!],
  ];
  const key = (k: string): void => {
    doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: k, bubbles: true, cancelable: true }) as unknown as Event);
  };
  const of = (el: HTMLElement): string => parts.find(([, x]) => x === el)?.[0] ?? 'something else';
  const say = (k: Keyframe): string => ['transform', 'translate', 'opacity'].filter((n) => k[n] !== undefined).map((n) => String(k[n])).join(' ');
  return {
    w,
    doc,
    runs,
    column,
    panel: at(PANEL_ID),
    key,
    /** An email is opened, or closed, and Gmail is done with it. */
    go(k: string) {
      key(k);
      w.sched.advance(3000);
    },
    stage: (): string => `${root.getAttribute(STAGE)} ${root.getAttribute(PANEL)}`,
    /** What is on its way: what, from where to where, for how long. */
    moves: (): string[] => runs.filter((r) => r.on).map((r) => `${of(r.el)}: ${say(r.from)} > ${say(r.to)}, ${r.how.duration} after ${r.how.delay ?? 0}, ${r.how.easing}, ${r.how.fill}`),
    /** All of it has come to its end, and whoever waits for that has heard of it. */
    async over() {
      for (const r of runs) r.end();
      await new Promise((done) => setTimeout(done, 0));
    },
    /** What was put on the page for it. */
    left: (): string[] =>
      [...doc.querySelectorAll<HTMLElement>('*')].flatMap((el) => ['z-index', 'box-shadow', 'overflow-x'].flatMap((n) => (el.style?.getPropertyPriority(n) ? [`${n}: ${el.style.getPropertyValue(n)}`] : []))),
  };
}

const CURVE = 'cubic-bezier(.2,0,0,1), backwards';
const page = (by: number): string[] => ['list', 'divider', 'pane', 'column'].map((x) => `${x}: translateX(${by}px) > none, 200 after 0, ${CURVE}`);

describe('an email folds the panel', () => {
  it('all beside the panel glides over from where it stood, and the email comes in a little after', async () => {
    const s = start();
    expect([s.stage(), s.moves()]).toEqual(['list wide', []]);
    s.go('Enter');
    // The page is laid out for the rail at once, and no width glides: the email is laid out once.
    expect([s.stage(), s.doc.documentElement.hasAttribute(GLIDE)]).toEqual(['read-split rail', false]);
    const email = (x: string): string => `${x}: 16px 0 0 > 0 0 1, 200 after 60, ${CURVE}`;
    expect(s.moves()).toEqual([...page(200), email('email'), email('buttons')]);
    // The panel's colour goes on over all the way the list has to go.
    expect(s.panel.style.getPropertyValue('box-shadow').match(/-?\d+px 0 0 0/g)).toEqual(['48px 0 0 0', '96px 0 0 0', '144px 0 0 0', '192px 0 0 0', '200px 0 0 0']);
    expect(s.panel.style.getPropertyValue('z-index')).toBe('');
    // The list stands: the colour goes, for the email is still on its way and it would lie over the rows.
    s.runs[0]!.end();
    expect(s.panel.style.getPropertyValue('box-shadow')).toBe('');
    await s.over();
    expect([s.moves(), s.left()]).toEqual([[], []]);
  });

  it('as far as the panel is wide', () => {
    const s = start({ prefs: { width: 300 } });
    s.go('Enter');
    expect(s.moves().slice(0, 4)).toEqual(page(236));
    expect(s.panel.style.getPropertyValue('box-shadow').match(/\d+px 0 0 0/g)?.pop()).toBe('236px 0 0 0');
  });

  it('closed again: the list comes out from under the panel, which has its width at once', async () => {
    const s = start();
    s.go('Enter');
    await s.over();
    s.go('Escape');
    expect([s.stage(), s.moves()]).toEqual(['list wide', page(-200)]);
    expect([s.panel.style.getPropertyValue('z-index'), s.panel.style.getPropertyValue('box-shadow')]).toEqual(['1', '']);
    await s.over();
    expect([s.moves(), s.left()]).toEqual([[], []]);
  });

  it('closed while it still glides: it turns round where it shows', () => {
    const s = start();
    s.go('Enter');
    // Three quarters of the way are behind it: the list shows 50px right of its place.
    for (const r of s.runs) r.progress = 0.75;
    s.go('Escape');
    expect([s.stage(), s.moves()]).toEqual(['list wide', page(-150)]);
    // And back again from there.
    for (const r of s.runs) r.progress = 0.5;
    s.go('Enter');
    expect(s.moves().slice(0, 4)).toEqual(page(125));
    expect(s.left().map((x) => x.split(':')[0])).toEqual(['box-shadow']);
  });

  it('nothing moves from email to email, nor where the panel does not fold by itself', async () => {
    const s = start();
    s.go('Enter');
    await s.over();
    s.go('j');
    expect([s.stage(), s.moves()]).toEqual(['read-split rail', []]);
  });

  it.each([
    ['folded by hand before', { prefs: { collapsed: true } }, 'read-split rail', false],
    ['it is not to fold for an email', { prefs: { autoCollapse: false } }, 'read-split wide', false],
    ['the user wants less motion', {}, 'read-split rail', true],
    ['Gmail shows emails in place of the list', { split: false }, 'read wide', false],
  ] as const)('nothing moves: %s', (_, o, stage, less) => {
    const s = start(o as AppWorldOptions, less);
    s.go('Enter');
    expect([s.stage(), s.moves(), s.left()]).toEqual([stage, [], []]);
    s.go('Escape');
    expect([s.moves(), s.left()]).toEqual([[], []]);
  });

  it('what is around the email gets no scroll bar while the email stands out to the right', async () => {
    const s = start();
    const scrolls = s.column.querySelector<HTMLElement>('div.Tm')!;
    scrolls.style.overflowX = 'auto';
    s.go('Enter');
    expect(s.left().sort()).toEqual([expect.stringMatching('^box-shadow'), 'overflow-x: hidden']);
    await s.over();
    expect([scrolls.style.overflowX, s.left()]).toEqual(['auto', []]);
  });

  it('nothing of it stays when the app is stopped in the middle of it', () => {
    const s = start();
    s.go('Enter');
    s.w.app.stop();
    expect([s.moves(), s.left()]).toEqual([[], []]);
  });

  it('the label picker stands over the page where it will be, not where it shows on its way', () => {
    const s = start();
    s.go('Enter');
    const sized = (el: HTMLElement, left: number, width: number): void => {
      // (A box is measured with the glide in it.)
      const by = (): number => parseFloat(/matrix\(1, 0, 0, 1, (-?\d+)/.exec(el.style.transform)?.[1] ?? '0');
      el.getBoundingClientRect = () => ({ left: left + by(), right: left + by() + width, width, top: 60, bottom: 700, height: 640 }) as DOMRect;
    };
    sized(s.doc.getElementById(HOST_ID)!, 132, 427);
    sized(s.column, 562, 657);
    const rests = middleOf(s.doc);
    expect([rests!.left, rests!.width]).toEqual([132, 1087]);
    for (const el of [s.doc.getElementById(HOST_ID)!, s.column]) el.style.transform = 'matrix(1, 0, 0, 1, 120, 0)';
    expect(middleOf(s.doc)).toEqual(rests);
  });
});
