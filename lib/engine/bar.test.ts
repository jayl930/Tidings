/**
 * The toolbar over our list in the room there is, and its menus where Gmail's
 * own is not the one we know. The rest is with the screen
 * (lib/screen/toolbar.test.ts); how it looks is for the browser
 * (e2e/v2-toolbar.mjs).
 *
 * No element has a size on this page, so the ones asked for are worked out
 * here from what the style sheet says: Gmail's own (e2e/lib/v2.mjs) and ours.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { listBar } from '../fakepage/toolbar';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { Bar, PART, type BarPart } from './bar';
import { OUR_MENU } from './barMenu';
import { HOST_ID } from './column';
import { listToolbar } from './dom';
import type { Env } from './env';

const ALL: BarPart[] = ['select', 'archive', 'spam', 'trash', 'read', 'snooze', 'tasks', 'move', 'labels', 'more', 'aside'];
const LEFT = 100;
/** How wide the count with its arrows is, and the two buttons beside it, each with its arrow. */
const [COUNT, ASIDE] = [153, 4 * 44];

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));

/** A toolbar in a band `width` px wide, with these buttons on show. `pushed`: what stands at the right is moved on by buttons that come too close, and does not lie over them. */
function narrow(width: number, parts: BarPart[], pushed = true) {
  const w = appWorld([], {});
  stops.push(() => w.dispose());
  const doc = w.gmail.doc;
  const view = doc.createElement('div');
  view.innerHTML = listBar();
  const band = doc.createElement('div');
  doc.body.append(band);
  let resized = (): void => {};
  const bar = new Bar({ doc, watch: () => () => {}, sizes: (_: unknown, fn: () => void) => ((resized = fn), () => {}) } as unknown as Env, band);
  let wide = width;
  let measured = 0;
  const { el } = bar;
  const shown = (e: Element): boolean => !e.closest('[hidden]');
  /** The left and the right edge of each button on show, by the rules. */
  const places = (): Map<Element, [number, number]> => {
    const tight = el.hasAttribute('data-tidings-tight');
    const [side, gap] = tight ? ['side', 'gap'].map((n) => parseFloat(el.style.getPropertyValue(`--tidings-bar-${n}`))) as [number, number] : [12, 20];
    const at = new Map<Element, [number, number]>();
    let x = LEFT + 24 + 12;
    [...el.querySelectorAll('.Cq .G-Ni')].forEach((g, i) => {
      if (!shown(g)) return;
      x -= i ? side : 12;
      for (const b of g.querySelectorAll(`[${PART}]`)) {
        if (!shown(b)) continue;
        const select = b.getAttribute(PART) === 'select';
        x += select ? 0 : side;
        at.set(b, [x, x + (select ? 40 : 20)]);
        x += (select ? 40 : 20) + side;
      }
      x += 8 + (g.classList.contains('G-aE') ? gap : 0);
    });
    return at;
  };
  const proto = doc.defaultView!.HTMLElement.prototype;
  const box = (e: Element): [number, number] => {
    if (e === band) return [LEFT, LEFT + wide];
    if (e.matches('.Cr')) {
      if (!shown(e)) return [0, 0];
      const own = (shown(e.querySelector('.ar5')!) ? COUNT : 0) + (shown(e.querySelector(`[${PART}="aside"]`)!) ? ASIDE : 0);
      const left = Math.max(LEFT + wide - 24 - own, pushed ? [...places().values()].at(-1)![1] + 20 : 0);
      return [left, left + own];
    }
    measured++;
    return places().get(e) ?? [0, 0];
  };
  proto.getBoundingClientRect = function (this: HTMLElement) {
    const [left, right] = box(this);
    return { left, right, width: right - left, top: 0, bottom: 20, height: 20 } as DOMRect;
  };
  for (const name of ['offsetWidth', 'clientWidth']) Object.defineProperty(proto, name, { configurable: true, get(this: HTMLElement) { return box(this)[1] - box(this)[0]; } });
  stops.unshift(() => ['getBoundingClientRect', 'offsetWidth', 'clientWidth'].forEach((name) => Reflect.deleteProperty(proto, name)));
  const draw = (now: BarPart[]): void => bar.draw({ parts: new Set(now), ticks: 'some', count: 3, busy: false });
  bar.after(view);
  resized();
  draw(parts);
  return {
    bar,
    draw,
    to: (px: number) => ((wide = px), resized()),
    names: () => [...places().keys()].map((b) => b.getAttribute(PART)).join(' '),
    /** The left edge of each icon from the band's own, and how far the last one with the space beside it stands from the band's right edge. */
    lefts: () => [...places().values()].map(([left]) => left - LEFT),
    spare: () => LEFT + wide - [...places().values()].at(-1)![1],
    /** What stands at the right. */
    right: () => ['.ar5', `.Cr [${PART}="aside"]`].map((sel) => shown(el.querySelector(sel)!)).join(),
    tight: () => (el.hasAttribute('data-tidings-tight') ? ['side', 'gap'].map((n) => el.style.getPropertyValue(`--tidings-bar-${n}`)).join(' ') : null),
    measured: () => measured,
  };
}

describe('the toolbar in the room there is', () => {
  const NONE: BarPart[] = ['select', 'refresh', 'more', 'aside'];

  it('stands as Gmail has it where all of it fits, with what stands at the right', () => {
    const t = narrow(892, ALL);
    expect([t.names(), t.right(), t.tight()]).toEqual(['select archive spam trash read snooze tasks move labels more', 'true,true', null]);
    expect(t.lefts().slice(0, 3)).toEqual([24, 84, 128]);
    const n = narrow(520, NONE);
    expect([n.names(), n.right(), n.tight(), n.lefts()]).toEqual(['select refresh more', 'true,true', null, [24, 84, 124]]);
  });

  it('gives up what stands at the right first, the count before the buttons beside it, and moves nothing for it', () => {
    for (const pushed of [true, false]) {
      const t = narrow(pushed ? 370 : 360, NONE, pushed);
      expect([t.names(), t.right(), t.lefts(), t.tight()]).toEqual(['select refresh more', 'false,true', [24, 84, 124], null]);
      const one = narrow(490, ['select', 'archive', 'trash', 'read', 'labels', 'aside'], pushed);
      expect([one.names(), one.right(), one.lefts()]).toEqual(['select archive trash read labels', 'false,true', [24, 84, 128, 188, 248]]);
      const w = narrow(540, ALL, pushed);
      expect([w.names().split(' ').length, w.right(), w.lefts().slice(0, 3)]).toEqual([10, 'false,false', [24, 84, 128]]);
      // (In a list as narrow as one gets beside an email there is no room for the two buttons with their arrows: all four go.)
      expect(narrow(344, NONE, pushed).right()).toBe('false,false');
    }
  });

  it("has the count as soon as Gmail's own has its words, where nothing else is new", () => {
    const w = appWorld([], {});
    stops.push(() => w.dispose());
    const { doc } = w.gmail;
    const [view, band] = [doc.createElement('div'), doc.createElement('div')];
    view.innerHTML = listBar();
    doc.body.append(band);
    const count = view.querySelector('span.Dj')!;
    let changed = (): void => {};
    const bar = new Bar({ doc, watch: (_: unknown, fn: () => void) => ((changed = fn), () => {}), sizes: () => () => {} } as unknown as Env, band);
    bar.after(view);
    bar.draw({ parts: new Set(NONE), ticks: 'none', count: 3, busy: false });
    const place = band.querySelector<HTMLElement>('.ar5')!;
    expect(place.style.visibility).toBe('hidden');
    count.innerHTML = '<span><span class="ts">1</span>–<span class="ts">50</span></span> of <span class="ts">60</span>';
    changed();
    expect([place.style.visibility, count.textContent, place.textContent]).toEqual(['', '1–50 of 60', '1–3 of 3']);
  });

  it('first leaves out what we know nothing of, as the structure in use does', () => {
    const all: BarPart[] = [...ALL, 'other'];
    const t = narrow(892, all);
    const whole = t.names().split(' ');
    const gone: string[] = [];
    for (let px = 480; px > 300; px -= 10) {
      t.to(px);
      const has = t.names().split(' ');
      const now = whole.filter((x) => !has.includes(x)).sort().join(' ');
      if (now !== gone.at(-1)) gone.push(now);
    }
    expect(gone).toEqual(['', 'other', 'other tasks', 'other snooze tasks']);
  });

  it('then moves the buttons closer, then their groups, and only then leaves some out, those used least first', () => {
    const steps = [480, 420, 380, 360, 344, 300, 260, 220, 210].map((px) => {
      const t = narrow(px, ALL);
      // Nothing runs out of the list, the box stays in its place, and nothing lies on anything else.
      expect(t.spare(), `${px}`).toBeGreaterThanOrEqual(8);
      expect(t.lefts()[0], `${px}`).toBe(24);
      expect(t.lefts().every((x, i, all) => !i || x - all[i - 1]! >= 20), `${px}`).toBe(true);
      const [side, gap] = t.tight()!.split(' ').map(parseFloat) as [number, number];
      expect(side >= 4 && side <= 12 && gap >= 4 && gap <= 20 && (gap === 20 || side === 4), `${px}: ${side} ${gap}`).toBe(true);
      return t.names().split(' ').length;
    });
    expect(steps[0]).toBe(10);
    expect(steps).toEqual([...steps].sort((p, q) => q - p));
    const last = narrow(260, ALL);
    // (Tasks, Snooze, Report spam, Move to, Labels: in that order.)
    expect(['select archive trash read move labels more', 'select archive trash read labels more', 'select archive trash read more']).toContain(last.names());
    expect(narrow(210, ALL).names()).toBe('select archive trash read more');
  });

  it('does not measure again what it knows: ticks come and go without the page being laid out', () => {
    const t = narrow(380, ALL);
    t.draw(NONE);
    const [names, tight] = [t.names(), t.tight()];
    t.draw(ALL);
    const was = t.measured();
    for (let i = 0; i < 3; i++) (t.draw(NONE), t.draw(ALL));
    t.draw(NONE);
    expect([t.measured(), t.names(), t.tight()]).toEqual([was, names, tight]);
    // In a list of another width everything is there again.
    t.to(892);
    t.draw(ALL);
    expect([t.names().split(' ').length, t.right(), t.tight()]).toEqual([10, 'true,true', null]);
  });
});

describe("Gmail's own menu", () => {
  /** Our list is up, and Gmail's toolbar was changed by `odd` before ours was copied from it. */
  function up(odd: (view: HTMLElement) => void): AppWorld {
    const w = appWorld([3, 2, 1].map((n) => mail('thread-f:' + n)), { quirks: { bySelf: 0 } });
    stops.push(() => w.dispose());
    w.sched.advance(10_000);
    odd(w.app.engine.homeView()!);
    return w;
  }
  const click = (w: AppWorld, part: string): void => {
    const at = w.gmail.doc.querySelector(`#${HOST_ID} [${PART}="${part}"]`)!;
    const on = part === 'select' ? at.lastElementChild! : at;
    const win = w.gmail.doc.defaultView!;
    for (const type of ['mousedown', 'mouseup', 'click']) on.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
  };
  const entries = (w: AppWorld): string => [...w.gmail.doc.querySelectorAll(`[${OUR_MENU}] [role="menuitem"]`)].map((e) => e.textContent).join(', ');
  const ticked = (w: AppWorld): number => w.app.engine.homeView()!.querySelectorAll('tr.zA.x7').length;
  /** The entries of Gmail's menu, as it comes up, are these. */
  const menuSays = (w: AppWorld, items: string): void => {
    // (More's stands under body, the arrow's in the toolbar.)
    for (const home of [w.gmail.doc.body, listToolbar(w.app.engine.homeView()!)!.querySelector<HTMLElement>('.G-tF')!]) {
      const append = home.append.bind(home);
      home.append = (...nodes: (Node | string)[]) => {
        for (const n of nodes) if (typeof n !== 'string' && (n as Element).matches?.('.jQjAxd') && !(n as Element).hasAttribute(OUR_MENU)) (n as Element).innerHTML = items;
        append(...nodes);
      };
    }
  };
  const item = (words: string, more = ''): string => `<div class="J-N" role="menuitem"${more}>${words}</div>`;

  it('is copied, in whatever language it is, where its choices are known by their marks or by their order', () => {
    for (const marks of [true, false]) {
      const w = up(() => {});
      const what = ['all', 'none', 'read', 'unread', 'starred', 'unstarred'];
      menuSays(w, what.map((c, i) => item(`Wahl ${i + 1}`, marks ? ` selector="${c}"` : '')).join(''));
      click(w, 'select');
      w.sched.advance(600);
      expect(entries(w)).toBe('Wahl 1, Wahl 2, Wahl 3, Wahl 4, Wahl 5, Wahl 6');
    }
  });

  it("is found where Gmail has it, in its toolbar for the arrow and under body for More: ours is up as soon as Gmail's was, which nobody saw", () => {
    for (const [part, home] of [['select', '.G-tF'], ['more', 'body']] as const) {
      const w = up(() => {});
      const { doc } = w.gmail;
      const theirs = (): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>(`${home} > div.J-M.jQjAxd:not([${OUR_MENU}])`)];
      menuSays(w, ['all', 'none', 'read', 'unread', 'starred', 'unstarred'].slice(0, part === 'more' ? 1 : 6).map((c, i) => item(`Wahl ${i + 1}`, ` selector="${c}"`)).join(''));
      click(w, part);
      let seen = 0;
      let ms = 0;
      for (; ms < 400 && !entries(w); ms++) {
        w.sched.advance(1);
        for (const m of theirs()) if (m.style.display !== 'none' && doc.defaultView!.getComputedStyle(m).visibility !== 'hidden') seen++;
      }
      expect([entries(w).split(',')[0], ms < 60, seen, theirs().length, theirs()[0]?.style.display], part).toEqual(['Wahl 1', true, 0, 1, 'none']);
    }
  });

  it('that stays in its toolbar is not taken into ours', () => {
    const w = appWorld([], {});
    stops.push(() => w.dispose());
    const [view, band] = [w.gmail.doc.createElement('div'), w.gmail.doc.createElement('div')];
    view.innerHTML = listBar();
    view.querySelector('.G-tF')!.insertAdjacentHTML('beforeend', `<div class="J-M jQjAxd" role="menu">${item('Alle')}</div>`);
    const bar = new Bar({ doc: w.gmail.doc, watch: () => () => {}, sizes: () => () => {} } as unknown as Env, band);
    bar.after(view);
    expect([band.querySelectorAll('.J-M').length, band.querySelectorAll(`[${PART}="select"]`).length, view.querySelectorAll('.J-M').length]).toEqual([0, 1, 1]);
  });

  it('is opened at the toolbar that is on show: hidden ones stand in the page beside it, over a page of search results', () => {
    const w = up((view) => {
      const bar = view.querySelector<HTMLElement>('div.G-atb')!;
      // One is hidden itself, the other by what it stands in.
      for (const own of [true, false]) {
        const box = view.ownerDocument.createElement('div');
        const other = bar.cloneNode(true) as HTMLElement;
        other.querySelector('.T-Pm')!.setAttribute('data-hidden', '');
        box.append(other);
        (own ? other : box).style.display = 'none';
        bar.before(box);
      }
    });
    const view = w.app.engine.homeView()!;
    expect(view.querySelectorAll('div.G-atb').length).toBe(3);
    expect(listToolbar(view)!.querySelector('[data-hidden]')).toBeNull();
    let hidden = 0;
    for (const b of view.querySelectorAll('[data-hidden]')) b.addEventListener('mousedown', () => hidden++);
    menuSays(w, ['all', 'none', 'read', 'unread', 'starred', 'unstarred'].map((c, i) => item(`Wahl ${i + 1}`, ` selector="${c}"`)).join(''));
    click(w, 'select');
    w.sched.advance(600);
    expect([entries(w).split(',')[0], hidden]).toEqual(['Wahl 1', 0]);
  });

  it('is not copied where it is not the one we know: ours says it in English then, and Gmail is not asked again', () => {
    for (const [part, items, want] of [
      ['select', item('Alle') + item('Keine'), 'All, None, Read, Unread, Starred, Unstarred'],
      ['more', item('Alle als gelesen markieren') + item('Noch etwas'), 'Mark all as read, Select messages to see more actions'],
    ] as const) {
      const w = up(() => {});
      menuSays(w, items);
      click(w, part);
      w.sched.advance(600);
      expect(entries(w), part).toBe(want);
      click(w, part);
      click(w, part);
      expect([entries(w), w.gmail.doc.documentElement.hasAttribute('data-tidings-peek')], part).toEqual([want, false]);
    }
  });

  it('is left alone where Gmail takes the press on the arrow for one on the box: its rows are not ticked after it, and that is not tried again', () => {
    const w = up((view) => {
      const arrow = view.querySelector('.T-Pm')!.lastElementChild!;
      const own = (w: AppWorld): { flip(): void } => (w.gmail as unknown as { home: { bar: { flip(): void } } }).home.bar;
      for (const type of ['mousedown', 'mouseup']) {
        arrow.addEventListener(type, (e) => {
          e.stopPropagation();
          if (type === 'mouseup') own(w).flip();
        });
      }
    });
    let flips = 0;
    w.app.engine.homeView()!.querySelector('.T-Pm')!.addEventListener('mouseup', () => flips++, true);
    click(w, 'select');
    // At once: nothing is waited for.
    expect([entries(w), ticked(w), w.gmail.doc.documentElement.hasAttribute('data-tidings-peek')]).toEqual(['All, None, Read, Unread, Starred, Unstarred', 0, false]);
    w.sched.advance(600);
    click(w, 'select');
    click(w, 'select');
    // (Gmail got the press on its arrow and the one that took it back, and no more.)
    expect([entries(w).length > 0, ticked(w), flips]).toEqual([true, 0, 2]);
  });
});
