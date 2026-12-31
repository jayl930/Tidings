/**
 * The toolbar over our list, on Gmail's page as it was seen live
 * (lib/fakepage): what stands in it, what a press on it does, and that Gmail
 * never takes it for its own.
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import type { GmailsAct } from '../engine/act/gmails';
import { barCss, PART } from '../engine/bar';
import { OUR_MENU } from '../engine/barMenu';
import { DIVIDE_ID, HOST_ID } from '../engine/column';
import { listButton, listLabels, refreshButton } from '../engine/dom';
import { menuItem } from '../fakepage/hands';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';
import { PICKER_ID } from './picker';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? '').replace('thread-f:', '');
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], more);
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => m(n - i));

function up(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(10_000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const host = (w: AppWorld): HTMLElement => doc(w).getElementById(HOST_ID)!;
const band = (w: AppWorld): HTMLElement => host(w).querySelector<HTMLElement>('.tidings-band')!;
const ours = (w: AppWorld): HTMLElement[] => [...host(w).querySelectorAll<HTMLElement>(`[${ROW}]`)];
const shown = (w: AppWorld): string => ours(w).map((r) => num(r.getAttribute(ROW))).join(' ');
const ticked = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('x7')).map((r) => num(r.getAttribute(ROW))).join(' ');
const cursor = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('btb')).map((r) => num(r.getAttribute(ROW))).join(' ');
/** The buttons of ours that are on show, left to right. (At the right stand two, each with an arrow beside it that opens a menu.) */
const parts = (w: AppWorld): string =>
  [...band(w).querySelectorAll(`[${PART}]`)].filter((b) => !b.closest('[hidden]') && b.getAttribute(PART) !== 'pager').map((b) => (b.matches(`[${PART}="aside"][aria-haspopup]`) ? 'arrow' : b.getAttribute(PART))).join(' ');
const button = (w: AppWorld, part: string): HTMLElement => band(w).querySelector<HTMLElement>(`[${PART}="${part}"]`)!;
const check = (w: AppWorld): HTMLElement => button(w, 'select').querySelector<HTMLElement>('[role="checkbox"]')!;
const arrow = (w: AppWorld): HTMLElement => button(w, 'select').lastElementChild as HTMLElement;
const says = (w: AppWorld): string | null => check(w).getAttribute('aria-checked');
const count = (w: AppWorld): string | null => {
  const place = band(w).querySelector<HTMLElement>('.ar5')!;
  return place.style.visibility === 'hidden' ? null : place.textContent!.trim();
};
/** The user presses the mouse on something and lets go of it. */
function click(w: AppWorld, el: Element): void {
  const win = doc(w).defaultView!;
  for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
}
/** The user presses a key. Returns whether Gmail heard anything of it. */
function key(w: AppWorld, k: string, on: Element = doc(w).body): boolean {
  const win = doc(w).defaultView!;
  let heard = false;
  const gmail = () => (heard = true);
  const types = ['keydown', 'keyup'];
  for (const type of types) doc(w).addEventListener(type, gmail);
  for (const type of types) on.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: /^[a-z]$/.test(k) ? 'Key' + k.toUpperCase() : k, bubbles: true, cancelable: true }) as unknown as Event);
  for (const type of types) doc(w).removeEventListener(type, gmail);
  return heard;
}
/** Gmail's script changed something there: whoever listens is told, as the browser tells it. */
function changed(w: AppWorld, at: Element): void {
  (w.gmail as unknown as { touch(el: Element): void }).touch(at);
  w.sched.advance(0);
}
const menu = (w: AppWorld): HTMLElement | null => doc(w).querySelector<HTMLElement>(`[${OUR_MENU}]`);
const entries = (w: AppWorld): string[] => [...(menu(w)?.querySelectorAll('[role="menuitem"], li') ?? [])].map((e) => e.textContent!);
const entry = (w: AppWorld, name: string): Element => [...menu(w)!.querySelectorAll('[role="menuitem"], li')].find((e) => e.textContent === name)!;
/** Gmail's own list, with a row of it ticked. */
const gmailTicked = (w: AppWorld): number => w.app.engine.homeView()!.querySelectorAll('tr.zA.x7').length;
/** What is asked of whoever does Gmail's own things, written down instead of done. */
function helper(w: AppWorld): [GmailsAct, string, string | null][] {
  const asked: [GmailsAct, string, string | null][] = [];
  w.app.engine.gmails.run = (act, ids, at) => void asked.push([act, ids.map(num).join(' '), (typeof at === 'function' ? at() : at)!.getAttribute(PART)]);
  return asked;
}

describe("the toolbar over our list, a copy of Gmail's", () => {
  it('has the box, Refresh and More with nothing ticked, the count and the button for the split layout at the right', () => {
    const w = up(box(3));
    expect(parts(w)).toBe('select refresh more aside arrow aside arrow');
    expect([says(w), count(w)]).toEqual(['false', '1–3 of 3']);
    expect(barCss()).toContain('padding: 2px 24px 16px !important');
    w.dispose();
  });

  it("has both arrows beside the count off, in Gmail's own way: our list is on one page, on however many Gmail's is", () => {
    const w = up(box(5), { page: 2 });
    const off = (bar: Element): [string | null, boolean][] => [...bar.querySelectorAll('.ar5 .T-I')].map((b) => [b.getAttribute('aria-disabled'), b.classList.contains('T-I-JE')]);
    expect(off(w.app.engine.homeView()!)).toEqual([['true', true], [null, false]]);
    expect([count(w), off(band(w))]).toEqual(['1–5 of 5', [['true', true], ['true', true]]]);
    w.dispose();
  });

  it("says what Gmail's own says, and has nothing on it that Gmail or we look anything up by", () => {
    const w = up(box(3));
    const gmails = w.app.engine.homeView()!;
    for (const [part, theirs] of [['refresh', '[act="20"]'], ['archive', '[act="7"]'], ['labels', '.mw'], ['more', '.nf']] as const) {
      const [mine, own] = [button(w, part), gmails.querySelector(theirs)!];
      for (const name of ['class', 'role', 'tabindex', 'data-tooltip', 'aria-label', 'aria-haspopup']) expect(mine.getAttribute(name), `${part} ${name}`).toBe(own.getAttribute(name));
    }
    expect(band(w).querySelector('[id], [act], [gh], [jsaction], [role="main"]')).toBeNull();
    key(w, 'x');
    // What is looked for in Gmail's list is Gmail's, and Labels of ours is not in it.
    expect(refreshButton(gmails)!.closest(`#${HOST_ID}`)).toBeNull();
    expect([listButton(gmails, 'archive'), listLabels(gmails)]).toEqual([null, null]);
    w.dispose();
  });

  it('shows the buttons for ticked rows in the very step in which a row is ticked, and never asks Gmail for them', () => {
    const w = up([m(3, { unread: false }), m(2), m(1)]);
    key(w, 'x');
    expect([parts(w), says(w), ticked(w)]).toEqual(['select archive spam trash unread snooze tasks move labels other more aside arrow aside arrow', 'mixed', '3']);
    key(w, 'j');
    key(w, 'x');
    // One of them is unread: read is what can be made of them.
    expect([parts(w), says(w)]).toEqual(['select archive spam trash read snooze tasks move labels other more aside arrow aside arrow', 'mixed']);
    key(w, 'j');
    key(w, 'x');
    expect([says(w), ticked(w), gmailTicked(w)]).toEqual(['true', '3 2 1', 0]);
    for (let i = 0; i < 3; i++) (key(w, 'x'), key(w, 'k'));
    expect([parts(w), says(w), ticked(w)]).toEqual(['select refresh more aside arrow aside arrow', 'false', '']);
    w.dispose();
  });

  it("has the classes of Gmail's own box: with no row ticked, with some and with all of them", () => {
    const w = up(box(2));
    const theirs = w.app.engine.homeView()!;
    const flip = (n: number): void => [...theirs.querySelectorAll('tr.zA .oZ-jc')].slice(0, n).forEach((e) => click(w, e));
    const classes = (el: Element): string[] => [...el.classList].sort();
    for (const n of [0, 1, 2]) {
      flip(n);
      w.sched.advance(300);
      const gmails = classes(theirs.querySelector('[role="checkbox"]')!);
      flip(n);
      if (n) key(w, 'x');
      expect(classes(check(w)), `${n} ticked`).toEqual(gmails);
      if (n) key(w, 'j');
    }
    w.dispose();
  });

  it("has the icon of Gmail's own where that is a drawing in the page, without a name in it that Gmail could find it by", () => {
    const w = up([m(1, { unread: false })]);
    key(w, 'x');
    const svg = button(w, 'unread').querySelector('svg')!;
    expect([svg.getAttribute('viewBox'), svg.querySelector('path')?.getAttribute('d'), svg.hasAttribute('jsname')]).toEqual(['0 0 24 24', 'M3 6h12v12H3zM17 3h5v5h-5z', false]);
    w.dispose();
  });

  it("has an icon where Gmail has not drawn its own yet, and Gmail's as soon as it does, and whatever Gmail changes later", () => {
    const w = appWorld([m(1, { unread: false })], { quirks: { bySelf: 0 } });
    const page = w.gmail as unknown as { build(n: number): { el: HTMLElement } };
    const build = page.build.bind(page);
    let late: Element | null = null;
    page.build = (n) => {
      const v = build(n);
      late = v.el.querySelector('[act="2"] path');
      late!.remove();
      return v;
    };
    w.sched.advance(10_000);
    key(w, 'x');
    const icon = (): (string | null | undefined)[] => [button(w, 'unread').querySelector('.tidings-drawn') && 'ours', button(w, 'unread').querySelector('path')?.getAttribute('d')];
    const mine = button(w, 'unread');
    expect(icon()).toEqual(['ours', undefined]);
    const gmails = w.app.engine.homeView()!.querySelector('[act="2"]')!;
    gmails.querySelector('svg')!.append(late!);
    changed(w, gmails);
    expect([icon(), button(w, 'unread') === mine]).toEqual([[null, 'M3 6h12v12H3zM17 3h5v5h-5z'], true]);
    late!.setAttribute('d', 'M1 1h1v1z');
    gmails.setAttribute('data-tooltip', 'Another word');
    changed(w, gmails);
    expect([icon(), mine.getAttribute('data-tooltip')]).toEqual([[null, 'M1 1h1v1z'], 'Another word']);
    w.dispose();
  });

  it('shows a button Gmail has for ticked rows in this account, and none that Gmail keeps out of sight, at once', () => {
    const w = up(box(2));
    const gmails = w.app.engine.homeView()!;
    key(w, 'x');
    expect([parts(w), button(w, 'other').getAttribute('data-tooltip')]).toEqual(['select archive spam trash unread snooze tasks move labels other more aside arrow aside arrow'.replace('unread', 'read'), 'Automate']);
    for (const act of ['358', '95']) gmails.querySelector<HTMLElement>(`[act="${act}"]`)!.style.display = 'none';
    changed(w, gmails.querySelector('.G-atb')!);
    expect(parts(w)).toBe('select archive spam trash read snooze move labels more aside arrow aside arrow');
    w.dispose();
  });

  it("has the count although Gmail's own comes a moment after its rows, with nothing else", () => {
    const w = appWorld(box(3), { quirks: { bySelf: 0 } });
    const page = w.gmail as unknown as { build(n: number): { el: HTMLElement } };
    const build = page.build.bind(page);
    // (Gmail writes it as it brings its list up to date.)
    page.build = (n) => {
      const v = build(n);
      v.el.querySelector('span.Dj')!.replaceChildren();
      return v;
    };
    for (let i = 0; i < 1000 && !(doc(w).getElementById(HOST_ID) && parts(w)); i++) w.sched.advance(10);
    expect([parts(w), count(w)]).toEqual(['select refresh more aside arrow aside arrow', null]);
    w.sched.advance(10_000);
    expect([w.app.engine.homeView()!.querySelector('span.Dj')!.textContent, count(w)]).toEqual(['1–3 of 3', '1–3 of 3']);
    w.dispose();
  });

  it('has the count of a bundle on it, and none on Home', () => {
    const w = up([mail(t(3), ['Work']), mail(t(2), ['Work']), m(1)], { settings: { mode: 'all' } });
    w.app.core.show('label:Work');
    expect(count(w)).toBe('1–2 of 2');
    w.app.core.show('home');
    w.sched.advance(5000);
    expect([count(w), parts(w)]).toEqual([null, 'select refresh more aside arrow aside arrow']);
    w.dispose();
  });

  it('never shows "Delete forever", nor a button nobody could tell from another one', () => {
    const w = appWorld(box(1), { quirks: { bySelf: 0 } });
    const page = w.gmail as unknown as { build(n: number): { el: HTMLElement } };
    const build = page.build.bind(page);
    page.build = (n) => {
      const v = build(n);
      v.el.querySelector('[act="358"]')!.setAttribute('act', '17');
      v.el.querySelector('[act="95"]')!.removeAttribute('act');
      return v;
    };
    w.sched.advance(10_000);
    key(w, 'x');
    expect(parts(w)).toBe('select archive spam trash read snooze move labels more aside arrow aside arrow');
    w.dispose();
  });

  it('over the whole inbox keeps the count and the button for the split layout while an email is read beside it. In a bundle and on Home nothing is seen there', () => {
    const w = up([mail(t(3), ['Work'], { important: true }), mail(t(2), ['Work']), m(1)], { split: true, home: true, settings: { mode: 'all' } });
    const quiet = (): boolean => band(w).querySelector('.tidings-bar')!.hasAttribute('data-tidings-quiet');
    for (const [key1, is, at, says] of [['inbox', false, 'select refresh aside arrow aside arrow', '1–3 of 3'], ['label:Work', true, 'select refresh', '1–2 of 2'], ['home', true, 'select refresh', null]] as const) {
      w.app.core.show(key1);
      w.sched.advance(3000);
      expect(quiet(), key1).toBe(false);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect([doc(w).documentElement.getAttribute('data-tidings-stage'), quiet(), parts(w), count(w)], key1).toEqual(['read-split', is, at, says]);
      key(w, 'Escape');
      w.sched.advance(3000);
      expect([quiet(), parts(w)], key1).toEqual([false, 'select refresh more aside arrow aside arrow']);
    }
    w.dispose();
  });

  it('has the box and Refresh alone while an email is read beside the list, and all the buttons for ticked rows there too', () => {
    const w = up(box(3), { split: true });
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(doc(w).documentElement.getAttribute('data-tidings-stage')).toBe('read-split');
    // (This is the whole inbox: the button for the split layout stays there.)
    expect(parts(w)).toBe('select refresh aside arrow aside arrow');
    key(w, 'x');
    expect(parts(w)).toBe('select archive spam trash unread snooze tasks move labels other more aside arrow aside arrow');
    // The next email comes up beside the list once the ticked one is archived.
    click(w, button(w, 'archive'));
    expect([shown(w), parts(w), num(w.app.core.view.open)]).toEqual(['2 1', 'select refresh aside arrow aside arrow', '2']);
    w.dispose();
  });

  it("draws what Gmail has not drawn yet, in the words of the buttons on Gmail's rows, and copies Gmail's as soon as it is there", () => {
    const w = appWorld(box(3), { quirks: { bySelf: 0 } });
    const early: Element[] = [];
    // Gmail's toolbar comes with nothing but the groups for no ticks.
    const page = w.gmail as unknown as { build(n: number): { el: HTMLElement } };
    const build = page.build.bind(page);
    page.build = (n) => {
      const v = build(n);
      for (const g of v.el.querySelectorAll('.G-Ni')) if (g.querySelector('[act="7"], [act="1"], .mw')) (early.push(g), g.remove());
      return v;
    };
    w.sched.advance(10_000);
    key(w, 'x');
    expect(parts(w)).toBe('select archive trash read labels more aside arrow aside arrow');
    const words = (): (string | null)[] => ['archive', 'trash', 'read', 'labels'].map((p) => button(w, p).getAttribute('data-tooltip'));
    expect([words(), !!button(w, 'archive').querySelector('.tidings-drawn')]).toEqual([['Archive', 'Delete', 'Mark as read', null], true]);
    const last = w.app.engine.homeView()!.querySelector('[act="20"]')!.closest('.G-Ni')!;
    const were = ['select', 'refresh', 'more', 'aside'].map((p) => button(w, p));
    for (const g of early) last.before(g);
    key(w, 'j');
    // The ones that were copies stay the ones they are: a menu may hang on one.
    expect(['select', 'refresh', 'more', 'aside'].map((p, i) => button(w, p) === were[i])).toEqual([true, true, true, true]);
    expect([words(), band(w).querySelector('.tidings-drawn')]).toEqual([['Archive', 'Delete', 'Mark as read', 'Labels'], null]);
    expect(parts(w)).toBe('select archive spam trash read snooze tasks move labels other more aside arrow aside arrow');
    w.dispose();
  });

  it('comes in the place of its grey icons, which stand over the grey cards of Home until Gmail has its own', () => {
    const w = appWorld([m(3, { starred: true }), m(2, { important: true }), m(1)], { home: true, quirks: { bySelf: 0 } });
    // Gmail has its list before the toolbar over it.
    const page = w.gmail as unknown as { build(n: number): { el: HTMLElement } };
    const build = page.build.bind(page);
    let late: () => void = () => {};
    page.build = (n) => {
      const v = build(n);
      const bar = v.el.querySelector('.G-atb')!;
      bar.remove();
      late = () => v.el.prepend(bar);
      return v;
    };
    const grey = (sel: string): number => [...band(w).querySelectorAll('[aria-hidden]')].reduce((n, x) => n + (x.shadowRoot?.querySelectorAll(sel).length ?? 0), 0);
    for (let i = 0; i < 1000 && !(doc(w).getElementById(HOST_ID) && grey('.card')); i++) w.sched.advance(10);
    expect([grey('.card') > 0, grey('.tool'), parts(w)]).toEqual([true, 4, '']);
    late();
    w.app.core.regroup();
    expect([grey('.card') > 0, grey('.tool'), parts(w)]).toEqual([true, 0, 'select refresh more aside arrow aside arrow']);
    w.dispose();
  });

  it('is gone with everything else of ours when bundles are switched off', () => {
    const w = up(box(3));
    click(w, arrow(w));
    w.sched.advance(200);
    expect(menu(w)).not.toBeNull();
    w.app.stop();
    expect([doc(w).querySelector(`[${PART}]`), menu(w), doc(w).getElementById(DIVIDE_ID), doc(w).querySelectorAll('style[id^="tidings-bar"]').length]).toEqual([null, null, null, 0]);
    w.dispose();
  });
});

describe('what a press on it does', () => {
  it('on the box: all rows of our list are ticked, and with any ticked none is', () => {
    const w = up(box(3));
    click(w, check(w));
    expect([ticked(w), says(w), gmailTicked(w)]).toEqual(['3 2 1', 'true', 0]);
    click(w, check(w));
    expect([ticked(w), says(w)]).toEqual(['', 'false']);
    key(w, 'x');
    click(w, check(w));
    expect([ticked(w), says(w)]).toEqual(['', 'false']);
    w.dispose();
  });

  it('with the keys in the panel: they are with the list from then on, as after any click in it', () => {
    const w = up(box(3));
    const { core } = w.app;
    core.zone('panel');
    click(w, check(w));
    expect([ticked(w), core.view.zone]).toEqual(['3 2 1', 'list']);
    core.zone('panel');
    click(w, button(w, 'read'));
    expect([ticked(w), core.view.zone]).toEqual(['', 'list']);
    w.dispose();
  });

  it('on Archive, Delete, Mark as read and as unread: the change is made to the ticked rows alone, and z takes it back', () => {
    for (const [part, is] of [
      ['archive', { inbox: false }],
      ['trash', { trash: true }],
      ['read', { unread: false }],
    ] as const) {
      const w = up(box(4));
      key(w, 'j');
      key(w, 'x');
      key(w, 'j');
      key(w, 'x');
      click(w, button(w, part));
      expect([ticked(w), parts(w), says(w)], part).toEqual(['', 'select refresh more aside arrow aside arrow', 'false']);
      expect(shown(w), part).toBe(part === 'read' ? '4 3 2 1' : '4 1');
      w.sched.advance(30_000);
      for (const n of [3, 2]) expect(w.gmail.box.get(t(n)), `${part} ${n}`).toMatchObject(is);
      for (const n of [4, 1]) expect(w.gmail.box.get(t(n)), `${part} ${n}`).toMatchObject({ inbox: true, unread: true });
      key(w, 'z');
      w.sched.advance(30_000);
      for (const n of [3, 2]) expect(w.gmail.box.get(t(n)), `${part} ${n} back`).toMatchObject({ inbox: true, unread: true });
      w.dispose();
    }
  });

  it('on Labels: our label picker is up for the ticked rows', () => {
    const w = up(box(3));
    key(w, 'x');
    click(w, button(w, 'labels'));
    expect(doc(w).getElementById(PICKER_ID)).not.toBeNull();
    w.dispose();
  });

  it('on Refresh: the inbox is read afresh, and the sign of it stands in the place of the icon', () => {
    const w = up(box(3));
    w.gmail.arrive(m(4));
    const { presses } = w.gmail;
    click(w, button(w, 'refresh'));
    expect(band(w).querySelector('[data-tidings-busy]')).not.toBeNull();
    w.sched.advance(5000);
    expect([shown(w), w.gmail.presses > presses, band(w).querySelector('[data-tidings-busy]')]).toEqual(['4 3 2 1', true, null]);
    w.dispose();
  });

  it("on the button for the split layout: Gmail's own is pressed, and our list follows", () => {
    const w = up(box(3), { prefs: { hideEmptyPane: false } });
    const stage = (): string | null => doc(w).documentElement.getAttribute('data-tidings-stage');
    click(w, button(w, 'aside'));
    w.sched.advance(3000);
    expect([w.gmail.split, stage()]).toEqual([true, 'list-split']);
    expect(parts(w)).toBe('select refresh more aside arrow aside arrow');
    click(w, button(w, 'aside'));
    w.sched.advance(3000);
    expect([w.gmail.split, stage()]).toEqual([false, 'list']);
    w.dispose();
  });

  describe("on an arrow at the right: a copy of Gmail's own menu", () => {
    const arrowAt = (w: AppWorld, i: number): HTMLElement => band(w).querySelectorAll<HTMLElement>(`[${PART}="aside"][aria-haspopup]`)[i]!;
    const marked = (w: AppWorld): string[] => [...menu(w)!.querySelectorAll('[aria-checked="true"]')].map((e) => e.textContent!);
    /** Gmail's own menus that are up, and those of them that can be seen. */
    const theirs = (w: AppWorld): HTMLElement[] => [...doc(w).querySelectorAll<HTMLElement>(`div.J-M[role="menu"]:not([${OUR_MENU}]), ul.d-Na-JG-M:not([${OUR_MENU}])`)].filter((m) => m.style.display !== 'none');
    const inSight = (w: AppWorld): number => theirs(w).filter((m) => doc(w).defaultView!.getComputedStyle(m).visibility !== 'hidden').length;
    /** So long passes, and Gmail's menu is not seen in any of it. */
    const unseen = (w: AppWorld, ms: number): void => {
      for (let i = 0; i < ms; i++) {
        w.sched.advance(1);
        expect(inSight(w)).toBe(0);
      }
    };
    const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute('data-tidings-stage');

    it('has the kinds of split, none of them marked, as in Gmail, and what is picked in ours is picked in it. Nobody sees it, the ticks stay, and nothing stays open', () => {
      const w = up(box(3), { prefs: { hideEmptyPane: false } });
      key(w, 'x');
      for (const [kind, at] of [['Vertical split', 'list-split'], ['Horizontal split', 'list'], ['No split', 'list']] as const) {
        click(w, arrowAt(w, 0));
        unseen(w, 60);
        expect([entries(w), marked(w), arrowAt(w, 0).getAttribute('aria-expanded'), theirs(w).length], kind).toEqual([['No split', 'Vertical split', 'Horizontal split'], [], 'true', 0]);
        click(w, entry(w, kind));
        expect([menu(w), arrowAt(w, 0).getAttribute('aria-expanded')], kind).toEqual([null, 'false']);
        unseen(w, 60);
        w.sched.advance(3000);
        expect([w.gmail.splitKind, stage(w), theirs(w).length, ticked(w), w.gmail.outOfSight], kind).toEqual([kind, at, 0, '3', []]);
      }
      expect(w.gmail.toolsUsed).toEqual([]);
      w.dispose();
    });

    it("where Gmail's says something else by now in the place of what was picked, that is not picked", () => {
      const w = up(box(3));
      click(w, arrowAt(w, 0));
      w.sched.advance(60);
      const theirKinds = [...doc(w).querySelectorAll(`div.G-atb div.aqJ div.J-M:not([${OUR_MENU}]) [role="menuitem"]`)];
      expect(theirKinds.map((e) => e.textContent)).toEqual(entries(w));
      theirKinds[1]!.firstElementChild!.textContent = 'Horizontal split';
      click(w, entry(w, 'Vertical split'));
      w.sched.advance(3000);
      expect([w.gmail.splitKind, menu(w), theirs(w).length]).toEqual(['No split', null, 0]);
      w.dispose();
    });

    it('of the input tools is that of the other arrow, and the button beside it is pressed by itself', () => {
      const w = up(box(3));
      click(w, arrowAt(w, 1));
      w.sched.advance(60);
      expect([entries(w), marked(w)]).toEqual([['English', 'Korean'], []]);
      click(w, entry(w, 'Korean'));
      w.sched.advance(60);
      expect(w.gmail.toolsUsed).toEqual(['Korean']);
      click(w, band(w).querySelectorAll(`[${PART}="aside"]:not([aria-haspopup])`)[1]!);
      expect([w.gmail.toolsUsed, w.gmail.splitKind, menu(w)]).toEqual([['Korean', 'English'], 'No split', null]);
      w.dispose();
    });

    it('closes by Esc, by a second press and by a press anywhere else, with nothing picked', () => {
      const w = up(box(3));
      for (const shut of [() => key(w, 'Escape'), () => click(w, arrowAt(w, 0)), () => click(w, band(w))]) {
        click(w, arrowAt(w, 0));
        w.sched.advance(60);
        expect(entries(w).length).toBe(3);
        shut();
        w.sched.advance(600);
        expect([menu(w), theirs(w).length, w.gmail.splitKind, arrowAt(w, 0).getAttribute('aria-expanded')]).toEqual([null, 0, 'No split', 'false']);
      }
      // Pressed again before it is there: it does not come.
      click(w, arrowAt(w, 0));
      click(w, arrowAt(w, 0));
      w.sched.advance(600);
      expect([menu(w), theirs(w).length, inSight(w)]).toEqual([null, 0, 0]);
      w.dispose();
    });

    it('goes by the keys: Enter opens it with its first entry lit, the arrows go on, and Enter picks', () => {
      const w = up(box(3), { prefs: { hideEmptyPane: false } });
      key(w, 'Enter', arrowAt(w, 0));
      w.sched.advance(60);
      expect(menu(w)!.querySelector('.J-N-JT')!.textContent).toBe('No split');
      expect(key(w, 'ArrowDown')).toBe(false);
      expect(key(w, 'Enter')).toBe(false);
      w.sched.advance(3000);
      expect([w.gmail.splitKind, num(w.app.core.view.open), cursor(w)]).toEqual(['Vertical split', '', '3']);
      w.dispose();
    });

    it("stands in Gmail's own toolbar, and is not taken into ours", () => {
      const w = up(box(3), { prefs: { hideEmptyPane: false } });
      expect(w.app.engine.homeView()!.querySelectorAll('.aqJ .J-M').length).toBe(1);
      for (const kind of ['Vertical split', 'No split']) {
        click(w, arrowAt(w, 0));
        unseen(w, 60);
        click(w, entry(w, kind));
        w.sched.advance(3000);
        expect([w.gmail.splitKind, theirs(w).length]).toEqual([kind, 0]);
      }
      expect(band(w).querySelector('.J-M')).toBeNull();
      w.dispose();
    });

    it('that is another one by the time something is picked: nothing is pressed', () => {
      const w = up(box(3));
      click(w, arrowAt(w, 0));
      w.sched.advance(60);
      for (const it of doc(w).querySelectorAll(`div.aqJ div.J-M:not([${OUR_MENU}]) .J-N-Jz`)) if (it.textContent === 'Vertical split') it.textContent = 'Something new';
      click(w, entry(w, 'Vertical split'));
      w.sched.advance(600);
      expect([w.gmail.splitKind, theirs(w).length, doc(w).documentElement.hasAttribute('data-tidings-peek')]).toEqual(['No split', 0, false]);
      w.dispose();
    });

    it('that does not come, or says nothing that can be read: none of ours does, and the button is as it was', () => {
      for (const comes of [false, true]) {
        const w = up(box(3));
        const at = w.app.engine.homeView()!.querySelector('.aqJ')!;
        const gmails = at.querySelector('.J-M')!;
        if (comes) gmails.querySelectorAll('.J-N').forEach((it) => it.removeAttribute('role'));
        else {
          gmails.remove();
          at.append = () => {};
        }
        click(w, arrowAt(w, 0));
        w.sched.advance(700);
        expect([arrowAt(w, 0).getAttribute('aria-expanded'), menu(w), theirs(w).length, doc(w).documentElement.hasAttribute('data-tidings-peek')]).toEqual(['false', null, 0, false]);
        w.dispose();
      }
    });

    it('with an email up beside the list: that closes first, for these are the buttons of the list. So it does for the button itself', () => {
      const w = up(box(3), { split: true });
      const read = (): void => {
        key(w, 'Enter');
        w.sched.advance(3000);
        expect([stage(w), w.app.core.view.open]).toEqual(['read-split', t(3)]);
      };
      read();
      click(w, arrowAt(w, 0));
      w.sched.advance(1500);
      expect([w.app.core.view.open, entries(w), marked(w), w.gmail.outOfSight]).toEqual([null, ['No split', 'Vertical split', 'Horizontal split'], [], []]);
      key(w, 'Escape');
      read();
      click(w, button(w, 'aside'));
      w.sched.advance(3000);
      expect([w.app.core.view.open, w.gmail.splitKind, stage(w), w.gmail.outOfSight]).toEqual([null, 'No split', 'list', []]);
      w.dispose();
    });
  });

  it("on what is Gmail's own to do: who does that is told the act, the mail and the button", () => {
    const w = up(box(3));
    key(w, 'x');
    const asked = helper(w);
    key(w, 'j');
    key(w, 'x');
    for (const part of ['spam', 'snooze', 'tasks', 'move', 'other', 'more']) click(w, button(w, part));
    expect(asked).toEqual(['spam', 'snooze', 'tasks', 'move', 'other', 'more'].map((part) => [part === 'other' ? 'other:358' : part, '3 2', part]));
    expect(ticked(w)).toBe('3 2');
    w.dispose();
  });

  it('v is a press on Move to, for the ticked rows and once however long it is held; with none ticked it does nothing, and Gmail does not get it', () => {
    const w = up(box(3));
    const asked = helper(w);
    let heard = 0;
    doc(w).addEventListener('keydown', () => heard++);
    key(w, 'v');
    expect([asked, heard]).toEqual([[], 0]);
    key(w, 'x');
    key(w, 'j');
    key(w, 'x');
    key(w, 'v');
    expect([asked, heard, ticked(w)]).toEqual([[['move', '3 2', 'move']], 0, '3 2']);
    // Pressed once more with its menu up it asks again, as Gmail's key does.
    key(w, 'v');
    expect(asked.length).toBe(2);
    w.dispose();
  });

  it('v with the key for "View all" turned off is Move to still: with none ticked nothing opens, and Gmail does not get it', () => {
    const w = up(box(3), { prefs: { keysOff: ['viewAll'] } });
    const asked = helper(w);
    let heard = 0;
    doc(w).addEventListener('keydown', () => heard++);
    key(w, 'v');
    expect([asked, heard]).toEqual([[], 0]);
    key(w, 'x');
    key(w, 'v');
    expect([asked, heard]).toEqual([[['move', '3', 'move']], 0]);
    w.dispose();
  });

  it("v and a label picked in Gmail's menu: Gmail moves the ticked rows there, and they leave our list", () => {
    const w = up([4, 3, 2, 1].map((n) => mail(t(n), ['A'])));
    w.gmail.moves = true;
    key(w, 'x');
    key(w, 'v');
    w.sched.advance(1500);
    w.gmail.byUser(() => click(w, menuItem(w.gmail, 'A')!));
    w.sched.advance(5000);
    expect([shown(w), w.gmail.box.get(t(4))!.inbox, w.gmail.outOfSight]).toEqual(['3 2 1', false, []]);
    w.dispose();
  });

  it("on the button a menu of Gmail's hangs on: Gmail closes it, and it is not opened again by the same press", () => {
    const w = up(box(3));
    key(w, 'x');
    // Gmail's menu: right under body, and closed as the mouse goes down anywhere else.
    const gmails = doc(w).createElement('div');
    gmails.className = 'J-M brx';
    gmails.setAttribute('role', 'menu');
    gmails.style.display = 'none';
    doc(w).body.append(gmails);
    doc(w).addEventListener('mousedown', () => void (gmails.style.display = 'none'));
    let asked = 0;
    w.app.engine.gmails.run = () => (asked++, void (gmails.style.display = ''));
    const press = (el: Element): [number, boolean] => (click(w, el), [asked, gmails.style.display === '']);
    expect([press(button(w, 'snooze')), press(button(w, 'snooze')), press(button(w, 'snooze'))]).toEqual([[1, true], [1, false], [2, true]]);
    // Another button, with that menu up: the press is for its own.
    expect(press(button(w, 'move'))).toEqual([3, true]);
    // That one was closed long ago, and a menu of Gmail's from somewhere else is up: no press is lost for it.
    expect([press(doc(w).body), press(doc(w).body)]).toEqual([[3, false], [3, false]]);
    gmails.style.display = '';
    expect(press(button(w, 'move'))).toEqual([4, true]);
    w.dispose();
  });

  it("on what is Gmail's own to do: Gmail does it to the ticked rows, they leave our list, and z brings them back", () => {
    for (const [part, item, says] of [['spam', null, 'spam'], ['snooze', 'Tomorrow', 'snoozed'], ['move', 'A', 'moved'], ['more', 'Mute', 'muted']] as const) {
      const w = up([4, 3, 2, 1].map((n) => mail(t(n), ['A'])));
      w.gmail.moves = true;
      key(w, 'x');
      key(w, 'j');
      key(w, 'x');
      click(w, button(w, part));
      if (item) {
        w.sched.advance(1500);
        expect([ticked(w), shown(w)], says).toEqual(['4 3', '4 3 2 1']);
        w.gmail.byUser(() => click(w, menuItem(w.gmail, item)!));
      }
      w.sched.advance(5000);
      expect([shown(w), ticked(w), parts(w), [4, 3, 2].map((n) => w.gmail.box.get(t(n))!.inbox)], says).toEqual(['2 1', '', 'select refresh more aside arrow aside arrow', [false, false, true]]);
      expect([w.gmail.outOfSight, gmailTicked(w)], says).toEqual([[], 0]);
      key(w, 'z');
      w.sched.advance(15_000);
      expect([shown(w), [4, 3].map((n) => w.gmail.box.get(t(n))!.inbox)], says).toEqual(['4 3 2 1', [true, true]]);
      w.dispose();
    }
  });

  describe("More, with the mouse, for ticked rows: Gmail's menu has its keys, though the focus is on Gmail's button and not in it", () => {
    const more = (w: AppWorld): HTMLElement | null => [...doc(w).querySelectorAll<HTMLElement>('body > .fake-more')].find((el) => el.style.display !== 'none') ?? null;
    const lit = (w: AppWorld): string | null | undefined => more(w)?.querySelector('.J-N-JT')?.textContent;
    /** Where the focus is, as the user's next key goes there. */
    const press = (w: AppWorld, k: string): void => void w.gmail.byUser(() => key(w, k, doc(w).activeElement ?? doc(w).body));
    const opened = (): AppWorld => {
      const w = up(box(4));
      key(w, 'x');
      key(w, 'j');
      click(w, button(w, 'more'));
      w.sched.advance(1000);
      expect([!!more(w), doc(w).activeElement]).toEqual([true, w.app.engine.homeView()!.querySelector('.G-atb .nf')]);
      return w;
    };

    it.each([
      ['Escape', (w: AppWorld) => press(w, 'Escape')],
      ['its button again', (w: AppWorld) => click(w, button(w, 'more'))],
      ['the mouse beside it', (w: AppWorld) => click(w, band(w))],
    ])('%s closes it: the keys are our list\'s at once, and Enter presses no button nobody sees', (_, closes) => {
      const w = opened();
      closes(w);
      w.sched.advance(1);
      expect([more(w), doc(w).activeElement === doc(w).body, ticked(w), cursor(w)]).toEqual([null, true, '4', '3']);
      press(w, 'j');
      expect(cursor(w)).toBe('2');
      press(w, 'Enter');
      w.sched.advance(4000);
      expect([more(w), num(w.app.core.view.open), w.gmail.outOfSight]).toEqual([null, '2', []]);
      w.dispose();
    });

    it('the arrows go through it and Enter picks: our cursor stays, the ticked mail is muted, and z brings it back', () => {
      const w = opened();
      const from = lit(w);
      press(w, 'ArrowDown');
      press(w, 'ArrowDown');
      expect([from, lit(w), cursor(w)]).toEqual(['Mark as important', 'Mute', '3']);
      press(w, 'Enter');
      w.sched.advance(4000);
      expect([more(w), shown(w), ticked(w), num(w.app.core.view.open), doc(w).activeElement === doc(w).body, gmailTicked(w)]).toEqual([null, '3 2 1', '', '', true, 0]);
      key(w, 'z');
      w.sched.advance(15_000);
      expect(shown(w)).toBe('4 3 2 1');
      w.dispose();
    });
  });

  it('does nothing to mail nobody has seen: right after the last row of a bundle went', () => {
    const w = up([mail(t(3), ['Work']), mail(t(2), ['News']), mail(t(1), ['News'])], { settings: { mode: 'all' } });
    doc(w).defaultView!.HTMLElement.prototype.animate = (() => ({ startTime: null, cancel() {} })) as unknown as HTMLElement['animate'];
    w.app.core.show('label:Work');
    key(w, 'x');
    click(w, button(w, 'archive'));
    if (w.app.core.view.key === 'label:News') click(w, check(w));
    const was = ticked(w);
    w.sched.advance(3000);
    click(w, check(w));
    expect([w.app.core.view.key, was, ticked(w)]).toEqual(['label:News', '', '2 1']);
    Reflect.deleteProperty(doc(w).defaultView!.HTMLElement.prototype, 'animate');
    w.dispose();
  });
});

describe('its menus', () => {
  it("come up as Gmail's own, copied out of sight the first time, and tick the rows of one kind", () => {
    const w = up([m(4), m(3, { unread: false }), m(2, { starred: true }), m(1, { unread: false, starred: true })]);
    const root = doc(w).documentElement;
    click(w, arrow(w));
    // Gmail's own is on its way: nobody sees it.
    expect([menu(w), root.hasAttribute('data-tidings-peek'), arrow(w).parentElement!.classList.contains('T-I-Zf-aw2')]).toEqual([null, true, true]);
    w.sched.advance(100);
    expect([entries(w), root.hasAttribute('data-tidings-peek'), gmailTicked(w)]).toEqual([['All', 'None', 'Read', 'Unread', 'Starred', 'Unstarred'], false, 0]);
    // It is closed again, as Gmail sees it too, and only ours is up.
    expect(w.app.engine.homeView()!.querySelector('.T-Pm')!.getAttribute('aria-expanded')).toBe('false');
    expect([...doc(w).querySelectorAll<HTMLElement>('body > [role="menu"]')].filter((x) => x.style.display !== 'none')).toEqual([menu(w)]);
    for (const [name, rows] of [['Read', '3 1'], ['Unread', '4 2'], ['Starred', '2 1'], ['Unstarred', '4 3'], ['All', '4 3 2 1'], ['None', '']] as const) {
      if (!menu(w)) click(w, arrow(w));
      click(w, entry(w, name));
      expect([ticked(w), menu(w)], name).toEqual([rows, null]);
    }
    expect(gmailTicked(w)).toBe(0);
    expect(w.gmail.outOfSight).toEqual([]);
    w.dispose();
  });

  it("speaks English where Gmail's cannot be had, and never presses Gmail's arrow over ticked rows", () => {
    const w = up(box(3));
    click(w, w.app.engine.homeView()!.querySelector('tr.zA .oZ-jc')!);
    w.sched.advance(500);
    click(w, arrow(w));
    expect([entries(w).join(' '), doc(w).documentElement.hasAttribute('data-tidings-peek'), gmailTicked(w)]).toEqual(['All None Read Unread Starred Unstarred', false, 1]);
    w.dispose();
  });

  it('of More with nothing ticked: all of the list on show is marked as read, and z takes it back', () => {
    const w = up([mail(t(4), ['Work']), mail(t(3), ['Work'], { unread: false }), mail(t(2), ['Work']), m(1)], { settings: { mode: 'all' } });
    w.app.core.show('label:Work');
    click(w, button(w, 'more'));
    w.sched.advance(100);
    expect(entries(w)).toEqual(['Mark all as read', 'Select messages to see more actions']);
    // The hint can not be chosen.
    click(w, entry(w, 'Select messages to see more actions'));
    expect(entries(w).length).toBe(2);
    click(w, entry(w, 'Mark all as read'));
    expect(menu(w)).toBeNull();
    w.sched.advance(30_000);
    const unread = (): string => [4, 3, 2, 1].filter((n) => w.gmail.box.get(t(n))!.unread).join(' ');
    expect(unread()).toBe('1');
    key(w, 'z');
    w.sched.advance(30_000);
    expect(unread()).toBe('4 2 1');
    w.dispose();
  });

  it('close by a press anywhere else, by Esc, by their own button, and when the list becomes another one', () => {
    const w = up([mail(t(2), ['Work']), m(1)], { settings: { mode: 'all' } });
    const open = (): boolean => (click(w, arrow(w)), w.sched.advance(100), !!menu(w));
    expect(open()).toBe(true);
    expect([key(w, 'Escape'), !!menu(w), cursor(w)]).toEqual([false, false, '2']);
    expect(open()).toBe(true);
    click(w, doc(w).body);
    expect(menu(w)).toBeNull();
    expect(open()).toBe(true);
    click(w, arrow(w));
    expect([!!menu(w), button(w, 'select').getAttribute('aria-expanded')]).toEqual([false, 'false']);
    expect(open()).toBe(true);
    w.gmail.visit('sent');
    w.sched.advance(3000);
    expect(menu(w)).toBeNull();
    w.dispose();
  });

  it("close where the browser's own Back leads from our list to a view of Gmail's, with no press anywhere on the page", () => {
    const w = up([m(2), m(1)]);
    w.gmail.visit('sent');
    w.sched.advance(3000);
    w.gmail.visit('inbox');
    w.sched.advance(3000);
    click(w, arrow(w));
    w.sched.advance(100);
    expect(!!menu(w)).toBe(true);
    w.gmail.browserBack();
    w.sched.advance(3000);
    expect([w.gmail.address, menu(w)]).toEqual(['sent', null]);
    w.dispose();
  });

  it('are worked by the keys as well, and no key gets past them', () => {
    const w = up([m(3, { unread: false }), m(2), m(1)]);
    click(w, arrow(w));
    w.sched.advance(100);
    const lit = (): string => [...menu(w)!.querySelectorAll('.J-N-JT')].map((e) => e.textContent).join(' ');
    expect(key(w, 'ArrowDown') || key(w, 'ArrowDown') || key(w, 'ArrowDown')).toBe(false);
    expect([lit(), cursor(w)]).toEqual(['Read', '3']);
    expect([key(w, 'e'), key(w, 'x')]).toEqual([false, false]);
    expect([key(w, 'Enter'), ticked(w), menu(w), num(w.app.core.view.open)]).toEqual([false, '3', null, '']);
    w.dispose();
  });
});

describe('the mouse and the keyboard on it', () => {
  it("a press takes no focus from the list, and the button looks as Gmail's do under the mouse and held down", () => {
    const w = up(box(3));
    const win = doc(w).defaultView!;
    const box1 = doc(w).createElement('button');
    doc(w).body.append(box1);
    box1.focus();
    const b = button(w, 'more');
    const has = (): boolean[] => ['T-I-JW', 'T-I-Zf-aw2', 'T-I-JO'].map((c) => b.classList.contains(c));
    const send = (type: string, on: Element = b): void => void on.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
    send('mouseover');
    expect(has()).toEqual([true, false, false]);
    send('mousedown');
    expect([has(), doc(w).activeElement === box1]).toEqual([[true, true, false], true]);
    send('mouseup', doc(w).body);
    expect(has()).toEqual([true, false, false]);
    send('mouseover', button(w, 'refresh'));
    expect(has()).toEqual([false, false, false]);
    w.dispose();
  });

  it('reached by Tab, Enter and the space bar press it, and any other key is the list\'s, which then has Enter again', () => {
    const w = up(box(3));
    key(w, 'x');
    button(w, 'archive').focus();
    expect([button(w, 'archive').classList.contains('T-I-JO'), key(w, 'Enter', button(w, 'archive'))]).toEqual([true, false]);
    expect([shown(w), num(w.app.core.view.open)]).toEqual(['2 1', '']);
    button(w, 'select').focus();
    expect([key(w, ' ', button(w, 'select')), ticked(w)]).toEqual([false, '2 1']);
    // The arrow down opens no menu: it moves the cursor, and the button lets go of the focus.
    button(w, 'select').focus();
    expect([key(w, 'ArrowDown', button(w, 'select')), menu(w), cursor(w), doc(w).activeElement === button(w, 'select')]).toEqual([false, null, '1', false]);
    w.dispose();
  });
});
