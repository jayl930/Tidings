/**
 * Gmail's theme, on the whole app: everything of ours is in Gmail's colours,
 * and follows when the user picks another theme with the tab open.
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, PANEL_ID, STAGE, THEME } from '../engine/column';
import { LOOK_AGAIN_MS } from '../engine/theme';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { PICKER_ID } from './picker';
import { SAYS_MS } from './stage';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), i % 2 ? ['Work'] : []));
/** What Gmail's style sheets say of the card its lists stand on, in a dark theme and in a light one. */
const DARK = 'div.aeF { background-color: rgb(32, 33, 36); }';
const LIGHT = 'div.aeF { background-color: rgb(255, 255, 255); }';
const FRAME = 16;

function up(mails: readonly Facts[], o: AppWorldOptions = {}, css = LIGHT): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.gmail.theme(css);
  w.sched.advance(10_000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const el = (w: AppWorld, id: string): HTMLElement => doc(w).getElementById(id)!;
const card = (w: AppWorld): string => doc(w).documentElement.style.getPropertyValue('--tidings-card');
/** The theme as each part of ours has it: the page's word (the rows, the cards, the divider go by it), the panel, the header. */
const themes = (w: AppWorld): string => [doc(w).documentElement.getAttribute(THEME) ?? 'light', el(w, PANEL_ID).getAttribute('data-theme'), el(w, HOST_ID).querySelector('.tidings-head')!.getAttribute('data-theme')].join(' ');

describe("Gmail's theme changed with the tab open", () => {
  it('is on everything of ours in the next frame, and off it again in a light one', () => {
    const w = up(box(4));
    expect([themes(w), card(w)]).toEqual(['light light light', 'rgb(255, 255, 255)']);
    w.gmail.theme(DARK);
    w.sched.advance(FRAME);
    expect([themes(w), card(w)]).toEqual(['dark dark dark', 'rgb(32, 33, 36)']);
    w.gmail.theme(LIGHT);
    w.sched.advance(FRAME);
    expect([themes(w), card(w)]).toEqual(['light light light', 'rgb(255, 255, 255)']);
    w.dispose();
  });

  it("is there before the frame that shows Gmail in it, and what Gmail changes more in that frame a frame later", () => {
    const w = up(box(4));
    w.gmail.theme(DARK);
    w.sched.advance(0);
    expect([themes(w), card(w)]).toEqual(['dark dark dark', 'rgb(32, 33, 36)']);
    // (A tab that loads gets one style sheet after the other: they are not all looked at.)
    w.gmail.theme(LIGHT);
    w.sched.advance(0);
    expect(themes(w)).toBe('dark dark dark');
    w.sched.advance(FRAME);
    expect([themes(w), card(w)]).toEqual(['light light light', 'rgb(255, 255, 255)']);
    w.dispose();
  });

  it("another light theme changes the colour of our card too, and nothing is drawn anew for it", () => {
    const w = up(box(4));
    w.gmail.theme('div.aeF { background-color: rgb(250, 240, 230); }');
    w.sched.advance(FRAME);
    expect([themes(w), card(w)]).toEqual(['light light light', 'rgb(250, 240, 230)']);
    w.dispose();
  });

  it('is on the label picker that is open meanwhile', () => {
    const w = up(box(4));
    doc(w).body.dispatchEvent(new (doc(w).defaultView as unknown as typeof globalThis).KeyboardEvent('keydown', { key: 'l', code: 'KeyL', bubbles: true, cancelable: true }));
    w.sched.advance(0);
    expect(el(w, PICKER_ID).getAttribute('data-theme')).toBe('light');
    w.gmail.theme(DARK);
    w.sched.advance(FRAME);
    expect(el(w, PICKER_ID).getAttribute('data-theme')).toBe('dark');
    w.dispose();
  });

  it('is followed by the place of our list with the colours Gmail has names for, and only with those it does not have there anyway', () => {
    const w = up(box(4));
    const win = doc(w).defaultView!;
    /** Gmail's own names for colours, as a browser lists them with everything else about an element: here in Gmail's column, there in the row around it. (This page's window does not list them.) */
    const names = { column: {} as Record<string, string>, row: {} as Record<string, string> };
    const real = win.getComputedStyle.bind(win);
    win.getComputedStyle = ((at: Element) => {
      const own = at.closest('div.bkK') ? { ...names.row, ...names.column } : names.row;
      const is = real(at);
      const list = ['color', ...Object.keys(own)];
      return { ...list, length: list.length, color: is.color, backgroundColor: is.backgroundColor, getPropertyValue: (name: string) => own[name] ?? '' };
    }) as unknown as typeof win.getComputedStyle;
    const host = el(w, HOST_ID).style;
    const has = (): string[] => ['--gm3-row', '--gm3-line'].map((name) => host.getPropertyValue(name));
    names.column = { '--gm3-row': '#131314', '--gm3-line': '#444746' };
    w.gmail.theme(DARK);
    w.sched.advance(FRAME);
    expect(has()).toEqual(['#131314', '#444746']);
    // One of them is said for the whole page by now: our list has it without us.
    names.row = { '--gm3-row': '#131314' };
    names.column = { '--gm3-line': '#555' };
    w.gmail.theme(DARK);
    w.sched.advance(FRAME);
    expect(has()).toEqual(['', '#555']);
    names.column = {};
    w.gmail.theme(LIGHT);
    w.sched.advance(FRAME);
    expect(has()).toEqual(['', '']);
    w.dispose();
  });

  it('is told by a class on the body too, and by a style sheet that comes in a moment later', () => {
    const w = up(box(4));
    const sheet = (): Element => doc(w).querySelector('style.theme')!;
    // (What the class stands for is in Gmail's style sheets. Here they say it before, and nobody is told.)
    sheet().textContent = DARK;
    w.sched.advance(FRAME);
    expect(themes(w)).toBe('light light light');
    (w.gmail as unknown as { set(at: Element, name: string, value: string): void }).set(doc(w).body, 'class', 'night');
    w.sched.advance(FRAME);
    expect(themes(w)).toBe('dark dark dark');
    // One that a style sheet brings in itself: nobody is told when it comes.
    w.gmail.theme(DARK);
    w.sched.advance(FRAME);
    sheet().textContent = LIGHT;
    w.sched.advance(FRAME);
    expect(themes(w)).toBe('dark dark dark');
    w.sched.advance(LOOK_AGAIN_MS[0]!);
    expect(themes(w)).toBe('light light light');
    w.dispose();
  });

  it('is told by a linked style sheet as soon as that is in, however long it takes, and not by one of ours', () => {
    const w = up(box(4));
    const link = (id: string): HTMLElement => {
      const el = doc(w).createElement('link');
      el.id = id;
      doc(w).head.append(el);
      (w.gmail as unknown as { touch(el: Node): void }).touch(doc(w).head);
      return el;
    };
    const load = (el: Element): void => void el.dispatchEvent(new (doc(w).defaultView as unknown as typeof globalThis).Event('load'));
    const [gmails, ours] = [link('gmails'), link('tidings-ours')];
    w.sched.advance(LOOK_AGAIN_MS[1]! * 2);
    doc(w).querySelector('style.theme')!.textContent = DARK;
    load(ours);
    expect(themes(w)).toBe('light light light');
    load(gmails);
    expect(themes(w)).toBe('dark dark dark');
    w.dispose();
  });

  it('is not looked for when only our own style sheets changed', () => {
    const w = up(box(4));
    let looks = 0;
    const win = doc(w).defaultView!;
    const real = win.getComputedStyle.bind(win);
    win.getComputedStyle = ((e: Element) => (looks++, real(e))) as typeof win.getComputedStyle;
    const ours = doc(w).createElement('style');
    ours.id = 'tidings-look-chip';
    doc(w).head.append(ours);
    (w.gmail as unknown as { touch(el: Node): void }).touch(doc(w).head);
    w.sched.advance(LOOK_AGAIN_MS[1]! + 100);
    expect(looks).toBe(0);
    w.gmail.theme(LIGHT);
    w.sched.advance(FRAME);
    expect(looks).toBeGreaterThan(0);
    w.dispose();
  });

  it('is not asked for as an email comes up, with which Gmail puts an empty style element in its page; as the theme changes it is', () => {
    const w = up(box(4));
    const win = doc(w).defaultView!;
    const real = win.getComputedStyle.bind(win);
    let asked = 0;
    win.getComputedStyle = ((...a: Parameters<typeof real>) => ((asked += Number(a[0].matches('div.aeF'))), real(...a))) as typeof win.getComputedStyle;
    const sheets = new Set<Element>();
    for (const n of [4, 3, 2]) {
      w.app.core.open(t(n));
      w.sched.advance(LOOK_AGAIN_MS[1]! + 1000);
      expect(w.gmail.opened).toBe(t(n));
      sheets.add(doc(w).querySelector('style.email')!);
    }
    expect([sheets.size, asked]).toEqual([3, 0]);
    // The same element says something later: that may be a theme.
    doc(w).querySelector('style.email')!.textContent = DARK;
    (w.gmail as unknown as { touch(el: Node): void }).touch(doc(w).head);
    w.sched.advance(FRAME);
    expect(asked).toBeGreaterThan(0);
    expect(themes(w)).toBe('dark dark dark');
    w.dispose();
  });

  it('is asked for again at the next look where the list does not say yet what it stands on', () => {
    const w = up(box(4), {}, '');
    expect(themes(w)).toBe('light light light');
    // (By a class that comes on something inside the page, say: nobody is told of it.)
    doc(w).querySelector('style.theme')!.textContent = DARK;
    w.app.core.move(1);
    w.sched.advance(FRAME);
    expect([themes(w), card(w)]).toEqual(['dark dark dark', 'rgb(32, 33, 36)']);
    w.dispose();
  });

  it('is not asked for at every key for good where the list never says what it stands on', () => {
    const w = up(box(4), {}, '');
    w.sched.advance(SAYS_MS);
    w.app.core.move(1);
    w.sched.advance(FRAME);
    const win = doc(w).defaultView!;
    const real = win.getComputedStyle.bind(win);
    let asked = 0;
    win.getComputedStyle = ((...a: Parameters<typeof real>) => ((asked += Number(a[0].matches('div.aeF, div.aeF *'))), real(...a))) as typeof win.getComputedStyle;
    w.app.core.move(1);
    w.sched.advance(FRAME);
    expect(asked).toBe(0);
    w.dispose();
  });

  it('a tab opened on an email has it before the inbox was ever there', () => {
    // (Bundles are switched on there: a tab that starts with them has its list first.)
    const w = up(box(3), { at: 'inbox/' + gmailLongId(t(3)), byHand: true }, DARK);
    // (Whatever Gmail has on show stands on that card.)
    expect(!!w.app.engine.homeView()).toBe(false);
    expect([doc(w).documentElement.getAttribute(STAGE), themes(w)]).toEqual(['native', 'dark dark dark']);
    w.dispose();
  });

  it('nothing of it is followed any more once the app is stopped', () => {
    const w = up(box(3));
    w.gmail.theme(DARK);
    w.app.stop();
    w.sched.advance(LOOK_AGAIN_MS[1]! + 100);
    expect([doc(w).documentElement.hasAttribute(THEME), card(w), doc(w).documentElement.getAttribute('style') ?? '']).toEqual([false, '', '']);
    w.gmail.theme(LIGHT);
    w.gmail.theme(DARK);
    w.sched.advance(LOOK_AGAIN_MS[1]! + 100);
    expect(doc(w).documentElement.hasAttribute(THEME)).toBe(false);
    w.gmail.dispose();
  });
});
