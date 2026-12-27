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
import { GROWS } from '../engine/copy';
import { PALE } from '../engine/emailMotion';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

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
  if (proto) for (const name of ['animate', 'scrollTop', 'scrollHeight', 'clientHeight', 'getBoundingClientRect']) Reflect.deleteProperty(proto, name);
  world = proto = null;
});

/** How much of our list is in sight, in the scenes that give it a layout. */
const SIGHT = 400;
/** Our list has a layout from now on: a row of it is 40 high on one line and 80 on three, and it scrolls no further than its end. */
function layout(doc: Document, proto: HTMLElement): void {
  const host = doc.getElementById(HOST_ID)!;
  const scroller = (): HTMLElement => host.querySelector<HTMLElement>('.tf')!;
  const rows = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(`[${ROW}]`)];
  const high = (): number => (host.querySelector('.ae4.Zs') ? 80 : 40);
  const onShow = (): boolean => ['list', 'list-split', 'read-split'].includes(doc.documentElement.getAttribute(STAGE) ?? '');
  let at = 0;
  const top = (): number => Math.max(0, Math.min(at, rows().length * high() - SIGHT));
  const of = (name: string, value: (el: HTMLElement) => number, set?: (v: number) => void): void => {
    Object.defineProperty(proto, name, {
      configurable: true,
      get(this: HTMLElement) {
        return onShow() ? value(this) : 0;
      },
      set(this: HTMLElement, v: number) {
        if (this === scroller()) set?.(v);
      },
    });
  };
  of('scrollTop', (el) => (el === scroller() ? top() : 0), (v) => (at = v));
  of('clientHeight', (el) => (el === scroller() ? SIGHT : 0));
  of('scrollHeight', (el) => (el === scroller() ? Math.max(SIGHT, rows().length * high()) : 0));
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    const [from, height] = !onShow() ? [0, 0] : this === scroller() ? [100, SIGHT] : this.hasAttribute(ROW) ? [100 + rows().indexOf(this) * high() - top(), high()] : [0, 0];
    return { top: from, bottom: from + height, height, left: 0, right: 0, width: 0 } as DOMRect;
  };
}

/** The app at rest beside Gmail's split layout, in a browser that can animate: what it is asked for is kept. `n`: how much mail there is. */
function start(o: AppWorldOptions = {}, less = false, n = 6) {
  const w = (world = appWorld(box(n), { split: true, ...o, quirks: { bySelf: 0 } }));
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
  w.sched.advance(10_000);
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
    /** Our list has a layout from now on, and the height of its rows is known. */
    laidOut() {
      layout(doc, proto!);
      key('j');
      key('k');
    },
    /** How far from its place each row of ours starts, top to bottom, by its conversation, where it is on its way. */
    rows: (): string => runs.filter((r) => r.on && r.el.hasAttribute(ROW)).map((r) => `${r.el.getAttribute(ROW)!.slice(9)}: ${parseInt(String(r.from.transform).slice(11))}`).join(', '),
    /** A key, and the clock runs until the rows have set off. */
    setOff(k: string) {
      key(k);
      for (let i = 0; i < 300 && !this.rows(); i++) w.sched.advance(10);
    },
    /** The numbers they glide by, each once. */
    rowsBy: (): string[] => [...new Set(runs.filter((r) => r.on && r.el.hasAttribute(ROW)).map((r) => `${say(r.to)}, ${r.how.duration} after ${r.how.delay}, ${r.how.easing}`))],
    grows: (): boolean => !!at(HOST_ID).querySelector(`.${GROWS}`),
    scroller: (): HTMLElement => at(HOST_ID).querySelector<HTMLElement>('.tf')!,
    /** What of the page itself is on its way: what, from where to where, for how long. */
    moves: (): string[] => runs.filter((r) => r.on && !r.el.closest(`[${ROW}]`)).map((r) => `${of(r.el)}: ${say(r.from)} > ${say(r.to)}, ${r.how.duration} after ${r.how.delay ?? 0}, ${r.how.easing}, ${r.how.fill}`),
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

  it('from email to email the page stays where it is: a step by a key moves the emails and the cursor, a click on a row has the email of before go pale where it is', async () => {
    const s = start();
    s.go('Enter');
    await s.over();
    s.go('j');
    // (Those: reading.test.ts. The email itself is what stands in the part that scrolls, and has no name here.)
    expect([s.stage(), s.moves().filter((m) => !/^(buttons|something else): /.test(m))]).toEqual(['read-split rail', []]);
    await s.over();
    s.runs.length = 0;
    s.doc.querySelectorAll<HTMLElement>(`[${ROW}]`)[3]!.click();
    s.w.sched.advance(3000);
    expect([s.stage(), s.w.gmail.opened, s.runs.map((r) => [r.from.opacity, r.from.translate, r.to.opacity, r.to.translate])]).toEqual(['read-split rail', s.w.app.core.rows()[3], Array(2).fill([1, '0 0px', PALE, '0 0px'])]);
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

  it.each([
    ['', 4, 0],
    [" (one of a further page, which is up for a second before our list can be)", 2, 2],
  ])('nothing moves in a tab opened on an email, where our list comes beside one that is up: it is being looked at%s', (_, n, rows) => {
    const s = start({ at: 'inbox/' + gmailLongId('thread-f:' + n), page: rows });
    expect([s.stage(), s.moves(), s.left()]).toEqual(['read-split rail', [], []]);
    // Closed, the page glides back as after any other.
    s.go('Escape');
    expect([s.stage(), s.moves()]).toEqual(['list wide', page(-200)]);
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

  it('a key that goes from row to row brings the cursor back into sight, also where there is no further row that way', () => {
    const s = start({}, true, 14);
    s.laidOut();
    for (const [k, scrolled] of [['k', 160], ['ArrowUp', 160], ['k', 0], ['j', 160]] as const) {
      s.scroller().scrollTop = scrolled;
      s.key(k);
      expect([k, s.scroller().scrollTop]).toEqual([k, 0]);
    }
    for (let i = 0; i < 13; i++) s.key('j');
    s.scroller().scrollTop = 0;
    s.key('j');
    expect(s.scroller().scrollTop).toBe(160);
  });

  it('l with the keys in the panel brings the row it is about into sight, wherever our list was scrolled to', () => {
    const s = start({}, false, 14);
    s.laidOut();
    for (const k of ['j', 'j', 'ArrowLeft']) s.key(k);
    s.scroller().scrollTop = 160;
    s.key('l');
    expect([!!s.doc.getElementById('tidings-picker'), s.scroller().scrollTop]).toEqual([true, 80]);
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

describe('the rows of our list, which take another shape in the same step', () => {
  it('glide from where they stood to where they stand; the one that is opened stays put', () => {
    const s = start({}, false, 20);
    s.laidOut();
    for (const k of ['j', 'j', 'j']) s.key(k);
    s.setOff('Enter');
    // Conversation 17 is the fourth row: 120 down on one line, and still there on three. Each row below it was 40 nearer.
    expect(s.scroller().scrollTop).toBe(120);
    // (All that stood in sight, or near it, are seen going: the lower ones out of the picture.)
    expect(s.rows()).toBe('20: 120, 19: 80, 18: 40, 16: -40, 15: -80, 14: -120, 13: -160, 12: -200, 11: -240, 10: -280, 9: -320, 8: -360, 7: -400, 6: -440, 5: -480');
    expect(s.rowsBy()).toEqual(['translateY(0px), 200 after 0, cubic-bezier(.2,0,0,1)']);
    // With the page, not one after the other.
    expect(s.moves().slice(0, 4)).toEqual(page(200));
  });

  it('getting higher they have a colour of their own behind them, for as long as they glide', () => {
    const s = start({}, false, 20);
    s.laidOut();
    expect(s.grows()).toBe(false);
    s.setOff('Enter');
    expect([s.stage(), s.grows()]).toEqual(['read-split rail', true]);
    s.w.sched.advance(300);
    expect([s.rows(), s.grows()]).toEqual(['', false]);
  });

  it('and back when it is closed; a list that fits gets no scroll bar for what reaches below its end meanwhile', () => {
    const s = start({}, false, 6);
    s.laidOut();
    s.go('Enter');
    s.w.sched.advance(1000);
    expect([s.rows(), s.scroller().style.overflowY]).toEqual(['', 'auto']);
    s.key('Escape');
    expect(s.rows()).toBe('5: 40, 4: 80, 3: 120, 2: 160, 1: 200');
    expect([s.grows(), s.scroller().style.overflowY]).toEqual([false, 'hidden']);
    s.w.sched.advance(1000);
    expect([s.rows(), s.scroller().style.overflowY]).toEqual(['', 'auto']);
  });

  it('a longer one keeps its scroll bar', () => {
    const s = start({}, false, 20);
    s.laidOut();
    s.go('Enter');
    s.w.sched.advance(1000);
    s.key('Escape');
    expect([s.rows() !== '', s.scroller().style.overflowY]).toEqual([true, 'auto']);
  });

  it('closed while they still glide, they turn round where they show', () => {
    const s = start({}, false, 6);
    s.laidOut();
    s.setOff('Enter');
    expect(s.rows()).toBe('5: -40, 4: -80, 3: -120, 2: -160, 1: -200');
    // (The first frame is painted, and this much later they have made most of the way.)
    s.w.sched.advance(80);
    const before = s.rows();
    s.key('Escape');
    const after = s.rows().split(', ').map((x) => Number(x.split(': ')[1]));
    expect([before, after.every((by, i) => by > 0 && by < (i + 1) * 40)]).toEqual(['5: -40, 4: -80, 3: -120, 2: -160, 1: -200', true]);
  });

  it('glide with the panel folded by hand too, where nothing else moves', () => {
    const s = start({ prefs: { collapsed: true } }, false, 6);
    s.laidOut();
    s.setOff('Enter');
    expect([s.rows(), s.moves()]).toEqual(['5: -40, 4: -80, 3: -120, 2: -160, 1: -200', []]);
  });

  it.each([
    ['the panel is not to fold for an email', { prefs: { autoCollapse: false } }, false],
    ['the user wants less motion', {}, true],
  ] as const)('just stand where they belong: %s', (_, o, less) => {
    const s = start(o as AppWorldOptions, less, 6);
    s.laidOut();
    s.setOff('Enter');
    expect([s.stage().split(' ')[0], s.rows(), s.grows()]).toEqual(['read-split', '', false]);
    s.key('Escape');
    expect([s.stage().split(' ')[0], s.rows()]).toEqual(['list', '']);
  });
});
