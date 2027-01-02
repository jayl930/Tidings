/**
 * The screen on Gmail's page as it was seen live (lib/fakepage), with
 * everything behind it: what is on show, what our own list says, what the keys
 * do, and what never reaches Gmail.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { FRESHEN_EVERY_MS, FRESHEN_GAP_MS } from '../app/app';
import { ACCOUNT_WAIT_MS } from '../app/whose';
import { PREFS_KEY, settingsKey } from '../app/stored';
import type { Command, Facts, ThreadId } from '../core/types';
import { DIVIDE_ID, GLIDE, GLIDE_MS, HOST_ID, PANE_ID, PANEL, PANEL_ID, STAGE, THEME } from '../engine/column';
import { GLIDES, NEAR, ROW_HIGH, ROW_INNER, SIZED } from '../engine/copy';
import { chipCss, lookCss } from '../engine/look';
import { FIRST } from '../engine/places';
import { ACCOUNT, appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';
import { PICKER_ID } from './picker';
import { WINDOW_MS } from './replyKeys';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], more);
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => m(n - i));
const num = (id: string | null): string => (id ?? '').replace('thread-f:', '');

/** A Home the inbox says all of: Gmail is never sent to a search for it. */
const NO_SEARCH = [{ id: 'important', name: 'Important', query: 'is:important in:inbox' }];

/** The app on a page whose inbox has been read, at rest, with nothing reaching Gmail's list by itself. `keys`: Gmail's own are turned on, which our screen finds out as it starts (lib/engine/shortcuts.ts). */
function up(mails: readonly Facts[], o: AppWorldOptions = {}, keys = false): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.gmail.keys = keys;
  w.sched.advance(10_000);
  return w;
}

const doc = (w: AppWorld): Document => w.gmail.doc;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
/** Gmail brings up an email that neither its address names nor anyone asked for. */
function byItself(w: AppWorld, n: number): void {
  (w.gmail as unknown as { read(id: ThreadId, short: boolean): void }).read(t(n), false);
  // (Whoever watches the page hears of it before anyone could look.)
  w.sched.advance(0);
}
/** The words that say what is on show while the clock runs for `ms`, each once for as long as it stands. */
function stages(w: AppWorld, ms: number, step = 10): string[] {
  const seen: string[] = [];
  for (let t = 0; t <= ms; t += step) {
    const now = stage(w) ?? 'none';
    if (seen[seen.length - 1] !== now) seen.push(now);
    w.sched.advance(step);
  }
  return seen;
}
/** How our list and what stands beside it share the width, as the page's style sheet is told. */
const shares = (w: AppWorld): string => ['--tidings-list-grow', '--tidings-pane-grow'].map((name) => doc(w).documentElement.style.getPropertyValue(name)).join(' : ');
/** Our rows are drawn narrow, on three lines. */
const narrow = (w: AppWorld): boolean => !!host(w).querySelector('.ae4.Zs');
const host = (w: AppWorld): HTMLElement => doc(w).getElementById(HOST_ID)!;
const ours = (w: AppWorld): HTMLElement[] => [...host(w).querySelectorAll<HTMLElement>(`[${ROW}]`)];
/** The conversations of our list, top to bottom, by their numbers. */
const shown = (w: AppWorld): string => ours(w).map((r) => num(r.getAttribute(ROW))).join(' ');
/** The row of ours the cursor is on. */
const cursorAt = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('btb')).map((r) => num(r.getAttribute(ROW))).join(' ');
const column = (w: AppWorld): HTMLElement => doc(w).querySelector<HTMLElement>('div.nH.bkK')!;

/**
 * The rows of ours that are drawn by our own word, whatever the browser makes of where they stand: the first
 * and the last of them, by their conversations.
 */
const near = (w: AppWorld): string => {
  const rows = ours(w);
  const at = rows.map((r, i) => (r.hasAttribute(NEAR) ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return 'none';
  const n = (i: number): string => num(rows[i]!.getAttribute(ROW));
  return at.every((v, i) => v === at[0]! + i) ? `${n(at[0]!)} to ${n(at[at.length - 1]!)}` : `not next to each other: ${at.map(n).join(' ')}`;
};
/** How the rows out of sight are counted: by how high a row is (what is in it), or not at all, every row being drawn. */
const counted = (w: AppWorld): string => host(w).querySelector<HTMLElement>(`.${SIZED}`)?.style.getPropertyValue(ROW_INNER) ?? 'every row drawn';

/**
 * The whole inbox stands in cards from now on, as Home will: the first has the conversations down to number `low[0]`,
 * the next those down to `low[1]`, and so on. (The core does not cut anything yet.) The list is told so with the
 * next change there is, or, by `cut`, at once.
 */
function cutNext(w: AppWorld, ...low: number[]): void {
  const core = w.app.core;
  core.groups = (key = core.view.key) =>
    key === 'inbox'
      ? low.map((n, i) => ({ id: `s${i + 1}`, name: `Section ${i + 1}`, ids: core.rows(key).filter((id) => Number(num(id)) >= n && Number(num(id)) < (low[i - 1] ?? Infinity)) }))
      : null;
}
function cut(w: AppWorld, ...low: number[]): void {
  cutNext(w, ...low);
  w.app.core.regroup();
}
/** The cards of our list that show, top to bottom, each by its heading. A leaving one in brackets. */
const cards = (w: AppWorld): string =>
  [...host(w).querySelectorAll<HTMLElement>('.tidings-card')]
    .filter((c) => c.style.display !== 'none')
    .map((c) => [...c.querySelectorAll('[role="heading"] > *')].map((x) => x.textContent).join(': '))
    .join(', ');

/** How high the part of our list in sight is, in a scene that gives the page a layout. */
const SIGHT = 400;
/**
 * The page has no layout in these scenes. This gives our list one, for
 * the scenes about where a row stands: the part of our list in sight is
 * SIGHT high, a row of ours is 40 high on one line and 80 when narrow, the
 * list cannot be scrolled past its end, and nothing has a box or can be
 * scrolled while our list is not on show: then the browser keeps where
 * the list was scrolled to (all as tried in Chromium, 2026-12-24). The
 * first row of a card has the room above it that the style sheet gives it.
 */
function layout(w: AppWorld): { at(n: number): number | null; scrolled(): number; dense(px: number): void } {
  /** So much less high than that. */
  let less = 0;
  const proto = doc(w).defaultView!.HTMLElement.prototype as unknown as HTMLElement;
  const onShow = (): boolean => ['list', 'list-split', 'read-split'].includes(stage(w) ?? '');
  const scroller = (): HTMLElement | null => host(w)?.querySelector<HTMLElement>('.tf') ?? null;
  const high = (): number => (narrow(w) ? 80 : 40) - less;
  const kept = new WeakMap<Element, number>();
  const room = (r: HTMLElement): number => ({ top: 44, next: 68 })[r.getAttribute(FIRST) ?? ''] ?? 0;
  /** How far down our list a row of it stands. The one after the last: how long the list is. */
  const down = (i: number): number => ours(w).slice(0, i + 1).reduce((sum, r) => sum + room(r), 0) + i * high() + (i === ours(w).length && ours(w).some(room) ? 24 : 0);
  const within = (v: number): number => Math.max(0, Math.min(v, down(ours(w).length) - SIGHT));
  Object.defineProperty(proto, 'scrollTop', {
    configurable: true,
    get(this: HTMLElement) {
      return onShow() && this === scroller() ? within(kept.get(this) ?? 0) : 0;
    },
    set(this: HTMLElement, v: number) {
      if (onShow() && this === scroller()) kept.set(this, within(v));
    },
  });
  Object.defineProperty(proto, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return onShow() && this === scroller() ? SIGHT : 0;
    },
  });
  const box = (top: number, height: number): DOMRect => ({ top, bottom: top + height, height }) as DOMRect;
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    if (!onShow()) return box(0, 0);
    if (this === scroller()) return box(100, SIGHT);
    if (!this.hasAttribute(ROW)) return box(0, 0);
    return box(100 + down(ours(w).indexOf(this)) - scroller()!.scrollTop, high());
  };
  return {
    /** How far down in the part of our list in sight the row of a conversation stands. Null: our list is not on show. */
    at(n) {
      const row = ours(w).find((r) => r.getAttribute(ROW) === t(n));
      return row && onShow() ? row.getBoundingClientRect().top - 100 : null;
    },
    scrolled: () => scroller()?.scrollTop ?? 0,
    /** Gmail's rows are `px` less high from now on, narrow or not: another density. */
    dense(px) {
      less = px;
      w.gmail.resized();
    },
  };
}

/**
 * Motions of the page can be taken back without a word from here on, as in
 * a browser: the stand-in for one here leaves an error behind for each that
 * nobody saw to. Returns what gives it its own back (every page of these
 * scenes is made of the same elements).
 */
function quietly(w: AppWorld): () => void {
  const proto = doc(w).defaultView!.HTMLElement.prototype as unknown as HTMLElement;
  proto.animate = (() => ({ startTime: null, cancel() {} })) as unknown as HTMLElement['animate'];
  return () => void Reflect.deleteProperty(proto, 'animate');
}

/**
 * The user presses a key and lets go of it, with nothing in particular
 * under the cursor. Returns whether Gmail got to hear any of it: the key
 * going down, what it types, or its going up.
 */
function key(w: AppWorld, k: string, more: { code?: string; ctrlKey?: boolean; shiftKey?: boolean; on?: Element; held?: number } = {}): boolean {
  const win = doc(w).defaultView!;
  const code = more.code ?? (k.length === 1 && /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : k);
  // (Held down, the key goes down again and again before it goes up.)
  const types = ['keydown', 'keypress', ...Array.from({ length: more.held ?? 0 }, () => ['keydown', 'keypress']).flat(), 'keyup'];
  const heard: string[] = [];
  const gmail = (e: Event) => heard.push(e.type);
  for (const type of new Set(types)) doc(w).body.addEventListener(type, gmail);
  types.forEach((type, i) => {
    const init = { key: k, code, ctrlKey: !!more.ctrlKey, shiftKey: !!more.shiftKey, repeat: i > 1 && type !== 'keyup', bubbles: true, cancelable: true };
    (more.on ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, init) as unknown as Event);
  });
  for (const type of new Set(types)) doc(w).body.removeEventListener(type, gmail);
  // All of a key is taken, or none of it.
  expect([0, types.length], `${k}: Gmail heard ${heard.join(', ')}`).toContain(heard.length);
  return heard.length > 0;
}

function click(w: AppWorld, el: Element): void {
  const win = doc(w).defaultView!;
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }) as unknown as Event);
}

/** The user clicks "Inbox" in Gmail's own menu: the whole inbox has no entry in our panel. */
const toInbox = (w: AppWorld): void => click(w, doc(w).querySelector('.aeN a[href$="#inbox"]')!);

/** How the panel of bundles stands: wide, rail, or none when it is not there. */
/** The clock runs, looked at every moment, until it is so. */
function until(w: AppWorld, is: () => boolean): void {
  for (let ms = 0; !is(); ms++) {
    if (ms > 20_000) throw new Error('it never came to that');
    w.sched.advance(1);
  }
}
const side = (w: AppWorld): string => doc(w).documentElement.getAttribute(PANEL) ?? 'none';
const panelRoot = (w: AppWorld): ShadowRoot => doc(w).getElementById(PANEL_ID)!.shadowRoot!;
const bundleRows = (w: AppWorld): HTMLElement[] => [...panelRoot(w).querySelectorAll<HTMLElement>('.bun')];
const bundleRow = (w: AppWorld, key: string): HTMLElement => bundleRows(w).find((r) => r.getAttribute('data-key') === key)!;
/**
 * The panel top to bottom: each bundle by its name and what its row says
 * is in it, the one on screen in brackets, a line between groups as '-'.
 * (On the rail, where the rows have no words: by the name alone.)
 */
const panel = (w: AppWorld): string =>
  [...panelRoot(w).querySelectorAll('.list > :not(.words)')]
    .map((el) => {
      if (el.className === 'sep') return '-';
      const key = el.getAttribute('data-key')!;
      const name = key === 'home' ? 'Home' : key === 'nolabel' ? 'None' : key.replace(/^label:/, '');
      const count = el.querySelector('.c');
      const said = count ? `${name}:${count.textContent}` : name;
      return el.classList.contains('on') ? `[${said}]` : said;
    })
    .join(' ');
/** The keys are with the panel, as it shows it. */
const panelHasKeys = (w: AppWorld): boolean => panelRoot(w).querySelector('aside')!.classList.contains('focused');
/** The bundles that carry the keys' mark: the one on screen, when the keys are with the panel. */
const keysOn = (w: AppWorld): string[] => bundleRows(w).filter((r) => r.classList.contains('cur')).map((r) => r.getAttribute('data-key')!);
/** What the header above our list says: the bundle's name, and what is new in it. */
const header = (w: AppWorld): string => {
  const root = host(w).querySelector('.tidings-head')!.shadowRoot!;
  return [root.querySelector('h1')?.textContent ?? '', root.querySelector('.bh-new')?.textContent ?? ''].filter(Boolean).join(', ');
};

describe("Gmail's reader beside our list", () => {
  it('is laid out in the step in which it comes up there, and left as Gmail has it anywhere else', () => {
    for (const split of [true, false]) {
      const w = up(box(3), { split });
      // (The page has no layout: everything is given some width, so that there is something to measure.)
      const proto = doc(w).defaultView!.HTMLElement.prototype as unknown as HTMLElement;
      proto.getBoundingClientRect = () => ({ left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 }) as DOMRect;
      const placed = (): boolean => doc(w).querySelector<HTMLElement>('div.nH.bkK > div.nH')!.style.getPropertyValue('--tidings-inset') !== '';
      expect(placed()).toBe(false);
      key(w, 'Enter');
      let first: boolean | null = null;
      for (let i = 0; i < 500 && first === null; i++) {
        w.sched.advance(10);
        if (stage(w)!.startsWith('read')) first = placed();
      }
      expect([stage(w), first]).toEqual(split ? ['read-split', true] : ['read', false]);
      key(w, 'u');
      expect([stage(w)!.startsWith('read'), placed()]).toEqual([false, false]);
      // (The scenes that follow have no layout again.)
      Reflect.deleteProperty(proto, 'getBoundingClientRect');
    }
  });
});

/** The pages of a test are let go of only once the event loop has gone round: tests that wait for nothing would pile them up, gigabytes of them. */
afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('our own list', () => {
  it('stands in front of Gmail\'s column once Gmail\'s first page is there, and Gmail\'s column gives way', () => {
    const w = appWorld(box(3), { quirks: { bySelf: 0 } });
    // Gmail is still loading: nothing of ours yet, and Gmail's column is kept out of sight.
    expect(stage(w)).toBe('boot');
    w.sched.advance(10_000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('3 2 1');
    expect(host(w).nextElementSibling?.id).toBe(DIVIDE_ID);
    expect(doc(w).getElementById(DIVIDE_ID)!.nextElementSibling?.id).toBe(PANE_ID);
    expect(doc(w).getElementById(PANE_ID)!.nextElementSibling).toBe(column(w));
    // Gmail still has exactly one main view, and it is not ours.
    expect(doc(w).querySelectorAll('[role="main"]').length).toBe(1);
    expect(host(w).querySelector('[role="main"]')).toBeNull();
    w.dispose();
  });

  it('has the whole inbox, also what Gmail has on its further pages', () => {
    const w = up(box(7), { page: 3 });
    expect(shown(w)).toBe('7 6 5 4 3 2 1');
    // Gmail itself is back on its first page, with three rows on it.
    expect(w.gmail.onShow).toBe('home');
    expect(column(w).querySelectorAll('[role="main"] tr.zA').length).toBe(3);
    // The cursor goes on past what Gmail has on show, and that email opens.
    for (let i = 0; i < 4; i++) key(w, 'j');
    expect(cursorAt(w)).toBe('3');
    key(w, 'Enter');
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(3));
    expect(stage(w)).toBe('read');
    w.dispose();
  });

  it('is made of copies of Gmail\'s rows that say the same and carry nothing Gmail could find them by', () => {
    const f = m(2, { unread: false, starred: true, attachment: true, labels: ['Work'], labelColors: { Work: '#16a765' }, senders: ['Ann Lee'], subject: 'Lunch & plans' });
    const w = up([m(3), f, m(1)]);
    const row = ours(w)[1]!;
    const gmails = w.gmail.rowEl(t(2))!;
    expect(row).not.toBe(gmails);
    expect(row.textContent).toBe(gmails.textContent);
    expect(row.className.replace(/\s*btb/, '')).toBe(gmails.className);
    expect(row.querySelector('.at')?.getAttribute('style')).toBe(gmails.querySelector('.at')?.getAttribute('style'));
    for (const el of [row, ...row.querySelectorAll('*')]) {
      for (const name of el.getAttributeNames()) expect(name === ROW || !/^(id|js.*|data-.*|tabindex|draggable|href)$/.test(name) || name === 'data-tooltip', `${el.tagName} ${name}`).toBe(true);
    }
    // Gmail's own rows are as they were.
    expect(gmails.querySelector('[data-thread-id]')).not.toBeNull();
    expect(gmails.isConnected).toBe(true);
    w.dispose();
  });

  it('has the style sheet for the look of its rows on the page, once', () => {
    const w = up(box(3));
    const sheets = doc(w).querySelectorAll('style#tidings-look');
    expect(sheets.length).toBe(1);
    expect(sheets[0]!.textContent).toBe(lookCss());
    w.gmail.arrive(m(4));
    w.sched.advance(5000);
    w.wake();
    expect(doc(w).querySelectorAll('style#tidings-look').length).toBe(1);
    w.dispose();
  });

  it('stands in a frame with the classes Gmail\'s list stands in, and nothing else of Gmail\'s view', () => {
    const w = up(box(3));
    const body = ours(w)[0]!.parentElement!;
    const chain: string[] = [];
    for (let el: HTMLElement | null = body.parentElement; el && el !== host(w); el = el.parentElement) chain.unshift(el.className);
    expect(chain).toEqual(['bGI nH oy8Mbf S4 T1fcme', 'Nr UI vy S2', 'Nu tf aZ6', 'ae4', 'Cp', 'rows', 'F cf zt']);
    expect(host(w).querySelector('[act]')).toBeNull();
    expect(host(w).lastElementChild!.querySelector('.Dj, .G-atb')).toBeNull();
    w.dispose();
  });

  it('follows Gmail: new mail comes in at the top, mail that left goes, and a row Gmail drew anew is copied anew', () => {
    const w = up(box(3));
    const before = ours(w);
    w.gmail.arrive(m(4));
    w.gmail.elsewhere(t(2), { type: 'archive' });
    w.gmail.elsewhere(t(1), { type: 'read', on: true });
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(shown(w)).toBe('4 3 1');
    const after = ours(w);
    // The row that did not change is the same element; the one that says something else was made anew.
    expect(after[1]).toBe(before[0]);
    expect(after[2]).not.toBe(before[2]);
    expect(after[2]!.classList.contains('yO')).toBe(true);
    w.dispose();
  });

  it('puts a conversation that got a reply at the top, where Gmail has it', () => {
    const w = up(box(4));
    key(w, 'j');
    expect(cursorAt(w)).toBe('3');
    w.gmail.bump(t(1));
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(shown(w)).toBe('1 4 3 2');
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('copies a row anew when Gmail only words it another way, with nothing in it the core goes by', () => {
    const w = up(box(3));
    const before = ours(w);
    w.gmail.reword(t(2), 'Now at five');
    w.sched.advance(100);
    const after = ours(w);
    expect(after[1]).not.toBe(before[1]);
    expect(after[1]!.textContent).toContain('Now at five');
    expect(after[1]!.textContent).toBe(w.gmail.rowEl(t(2))!.textContent);
    expect([after[0], after[2]]).toEqual([before[0], before[2]]);
    w.dispose();
  });

  it('keeps the cursor on its row when mail comes in above it, and moves it to the next row when its own leaves', () => {
    const w = up(box(4));
    key(w, 'j');
    expect(cursorAt(w)).toBe('3');
    w.gmail.arrive(m(5));
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(shown(w)).toBe('5 4 3 2 1');
    expect(cursorAt(w)).toBe('3');
    w.gmail.elsewhere(t(3), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(cursorAt(w)).toBe('2');
    w.dispose();
  });

  it('shows an email that was opened as read at once, whatever Gmail\'s own row still says', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    key(w, 'u');
    // Our list is back at once, and its row is read; Gmail has not drawn its own row yet.
    expect(stage(w)).toBe('list');
    expect(ours(w)[0]!.className.replace(/\s*btb/, '')).toBe('zA yO');
    expect(ours(w)[0]!.querySelector('.bog > span')!.classList.contains('bqe')).toBe(false);
    expect(ours(w)[0]!.querySelector('.yW [email]')!.className).toBe('yP');
    // The others are as they were.
    expect(ours(w)[1]!.className).toBe('zA zE');
    w.sched.advance(5000);
    expect(ours(w)[0]!.className.replace(/\s*btb/, '')).toBe('zA yO');
    w.dispose();
  });
});

describe('what is on show', () => {
  it('is our list until Gmail\'s reader shows the very email asked for, then Gmail\'s column, and our list again the moment it is closed', () => {
    const w = up(box(3));
    key(w, 'j');
    key(w, 'Enter');
    expect(w.app.core.view.open).toBe(t(2));
    // Asked for, not up yet.
    expect(stage(w)).toBe('list');
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    expect(stage(w)).toBe('read');
    key(w, 'Escape');
    expect(stage(w)).toBe('list');
    // Gmail is still on the email at that moment: its column is out of the way all the same.
    expect(w.gmail.opened).toBe(t(2));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBeNull();
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('keeps the email that was up on show until the next one is, from one email to the next, as Gmail itself does', () => {
    for (const split of [false, true]) {
      const w = up(box(4), { split });
      const read = split ? 'read-split' : 'read';
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w)).toBe(read);
      key(w, 'j');
      // (Not within a moment: Gmail is not asked for an email the user only passes by, see reading.test.ts.)
      w.sched.advance(200);
      expect([stage(w), num(w.gmail.opened)]).toEqual([read, '4']);
      key(w, 'j');
      expect(w.app.core.view.open).toBe(t(2));
      const seen = new Set<string>();
      for (let ms = 0; ms < 4000; ms += 10) {
        expect(stage(w)).toBe(read);
        seen.add(num(w.gmail.opened));
        w.sched.advance(10);
      }
      // Gmail was sent on from the one in between, which was still on its way: it never came up, and is not read by that.
      expect([[...seen].join(' '), w.gmail.box.get(t(3))!.unread]).toEqual(['4 2', true]);
      w.dispose();
    }
  });

  it('never has an email on show that the user did not go to: when Gmail comes up with another one, our list stands in front of it', () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    // On the way to the next one Gmail comes up with yet another email by itself, whatever its address says. (One the
    // user sends the tab to is the user's own word: start.test.ts.)
    w.gmail.quirks.refused = 1;
    key(w, 'j');
    w.sched.advance(20);
    byItself(w, 1);
    let other = 0;
    for (let ms = 0; ms < 5000; ms += 10) {
      if (w.gmail.opened === t(1)) {
        other++;
        expect(stage(w)).toBe('list');
      }
      w.sched.advance(10);
    }
    expect(other).toBeGreaterThan(100);
    // The email asked for never came: the reading is over, and Gmail is back on its list.
    w.sched.advance(60_000);
    expect(w.app.core.view.open).toBeNull();
    expect(w.gmail.opened).toBeNull();
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('does not take an email for one the user went to because it was read some time before', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'Escape');
    w.sched.advance(3000);
    w.gmail.quirks.refused = 1;
    key(w, 'j');
    key(w, 'Enter');
    expect(w.app.core.view.open).toBe(t(2));
    w.sched.advance(20);
    // On the way there Gmail comes up with the email that was read before, by itself.
    byItself(w, 3);
    let other = 0;
    for (let ms = 0; ms < 5000; ms += 10) {
      if (w.gmail.opened === t(3)) {
        other++;
        expect(stage(w)).toBe('list');
      }
      w.sched.advance(10);
    }
    expect(other).toBeGreaterThan(100);
    w.dispose();
  });

  it('is our list from the moment an email is closed, also when it is asked for again before Gmail has left it', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'Escape');
    key(w, 'Enter');
    expect(w.app.core.view.open).toBe(t(3));
    // Gmail still has it up, on its way back to its list: shown now, it would be gone again in a moment.
    expect(w.gmail.opened).toBe(t(3));
    let gone = false;
    for (let ms = 0; ms < 4000 && !gone; ms += 10) {
      expect(stage(w)).toBe('list');
      w.sched.advance(10);
      gone = w.gmail.opened === null;
    }
    expect(gone).toBe(true);
    expect(stage(w)).toBe('list');
    w.sched.advance(4000);
    expect(w.gmail.opened).toBe(t(3));
    expect(stage(w)).toBe('read');
    w.dispose();
  });

  it("is our list again the moment the user leaves an email by Gmail's own Back, before Gmail's list is in", () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    w.gmail.visit('inbox');
    w.sched.advance(1);
    expect(w.gmail.opened).toBe(t(3));
    expect(w.app.core.view.open).toBeNull();
    expect(stage(w)).toBe('list');
    // The keys are the list's again: the next row is gone to, not opened.
    expect(key(w, 'j')).toBe(false);
    expect(cursorAt(w)).toBe('2');
    for (let ms = 0; ms < 3000; ms += 10) {
      expect(stage(w)).toBe('list');
      w.sched.advance(10);
    }
    expect(w.app.core.view.open).toBeNull();
    expect(w.gmail.opened).toBeNull();
    w.dispose();
  });

  it('stays our list when the email does not come up', () => {
    const w = up(box(3), { quirks: { refused: 1 } });
    key(w, 'Enter');
    w.sched.advance(60_000);
    expect(stage(w)).toBe('list');
    expect(w.app.core.view.open).toBeNull();
    w.dispose();
  });

  it('is Gmail\'s own while Gmail shows something that is not its inbox, and ours again when it is back', () => {
    const w = up(box(3));
    w.gmail.visit('sent');
    // On its way there Gmail still has its list of the inbox on show: ours stays in front of it.
    w.sched.advance(1);
    expect(w.gmail.onShow).toBe('home');
    expect(stage(w)).toBe('list');
    for (let ms = 0; w.gmail.onShow === 'home'; ms += 5) {
      expect(stage(w)).toBe('list');
      w.sched.advance(5);
    }
    // The moment Gmail has Sent on show, Gmail's column is.
    expect(w.gmail.onShow).toBe('other');
    expect(stage(w)).toBe('native');
    w.sched.advance(5000);
    expect(stage(w)).toBe('native');
    // Back: our list at once, Gmail's own still on its way.
    w.gmail.visit('inbox');
    w.sched.advance(1);
    expect(w.gmail.onShow).toBe('other');
    expect(stage(w)).toBe('list');
    w.sched.advance(5000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('3 2 1');
    w.dispose();
  });

  it('is Gmail\'s own with the email still in it when the user goes somewhere else from an email', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    w.gmail.visit('settings/general');
    for (let ms = 0; ms < 1000; ms += 5) {
      // Never our list in between: the email, then the settings.
      expect(stage(w)).not.toBe('list');
      w.sched.advance(5);
    }
    expect(stage(w)).toBe('native');
    expect(w.app.core.view.open).toBeNull();
    w.dispose();
  });

  it('is Gmail\'s own from the start when the tab is opened on something else', () => {
    const w = appWorld(box(3), { at: 'settings/general', quirks: { bySelf: 0 } });
    expect(stage(w)).toBe('native');
    w.sched.advance(60_000);
    expect(stage(w)).toBe('native');
    w.gmail.visit('inbox');
    w.sched.advance(10_000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('3 2 1');
    w.dispose();
  });

  it('is Gmail\'s own while Gmail\'s page is not as the engine knows it', () => {
    const w = up(box(3));
    // Gmail puts its Refresh away (rows of its own list are ticked): nothing fresh can be had.
    const group = column(w).querySelector('[act="20"]')!.closest<HTMLElement>('.G-Ni')!;
    group.style.display = 'none';
    w.app.runner.refresh();
    w.sched.advance(2000);
    expect(w.app.engine.broken).toBe(true);
    expect(stage(w)).toBe('native');
    group.style.display = '';
    w.gmail.catchUp();
    w.sched.advance(5000);
    expect(w.app.engine.broken).toBe(false);
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('is Gmail\'s own empty list while the inbox has not a single row, and ours when mail comes', () => {
    const w = up([]);
    expect(stage(w)).toBe('native');
    w.gmail.arrive(m(1));
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('1');
    // Emptied again: Gmail's own, with what Gmail says of an empty inbox.
    w.gmail.elsewhere(t(1), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(stage(w)).toBe('native');
    expect(column(w).querySelector('[role="main"] td.TC')).not.toBeNull();
    w.dispose();
  });

  it('with Gmail set to its split layout: our list has the whole width until an email is up, then stands beside it with the share of the width Gmail gives its own list', () => {
    const w = up(box(3), { split: true });
    expect(stage(w)).toBe('list');
    // Alone, the rows are on one line, whatever Gmail's own split list is marked as.
    expect(w.app.engine.homeView()!.querySelector('.ae4.Zs')).not.toBeNull();
    expect(narrow(w)).toBe(false);
    // The frame of our list is the split one, with nothing of Gmail's pane or divider in it.
    expect(host(w).querySelector('.Nr.Nm .Nu.tf .ae4 table.F.zt')).not.toBeNull();
    expect(host(w).querySelector('.S3, .Nt')).toBeNull();
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read-split');
    expect(shares(w)).toBe('39.4107 : 60.5893');
    expect(narrow(w)).toBe(true);
    // With the list beside the email the arrows go on to the next one.
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    // The email that was up stays beside the list until the next one is.
    expect(stage(w)).toBe('read-split');
    expect(w.gmail.opened).toBe(t(3));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    expect(stage(w)).toBe('read-split');
    key(w, 'ArrowLeft');
    expect(stage(w)).toBe('list');
    expect(narrow(w)).toBe(false);
    w.dispose();
  });

  it('with the empty pane kept (the setting for it turned off): our list at its share of the width with an empty pane beside it, as Gmail has it', () => {
    const w = up(box(3), { split: true, prefs: { hideEmptyPane: false } });
    expect(stage(w)).toBe('list-split');
    expect(shares(w)).toBe('39.4107 : 60.5893');
    expect(narrow(w)).toBe(true);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read-split');
    expect(narrow(w)).toBe(true);
    key(w, 'u');
    expect(stage(w)).toBe('list-split');
    w.dispose();
  });

  it('follows that setting when it is changed while the tab is open, on the options page or in another tab', () => {
    const w = up(box(3), { split: true });
    expect(stage(w)).toBe('list');
    w.kept.setPrefs({ hideEmptyPane: false });
    w.sched.advance(10);
    expect(stage(w)).toBe('list-split');
    expect(narrow(w)).toBe(true);
    w.kept.setPrefs({ hideEmptyPane: true });
    w.sched.advance(10);
    expect(stage(w)).toBe('list');
    expect(narrow(w)).toBe(false);
    // Without the split layout there is no pane to hide or keep.
    const plain = up(box(3), { prefs: { hideEmptyPane: false } });
    expect(stage(plain)).toBe('list');
    plain.dispose();
    w.dispose();
  });

  it("follows the divider of Gmail's split layout when the user moves it", () => {
    const w = up(box(3), { split: true, prefs: { hideEmptyPane: false } });
    expect(shares(w)).toBe('39.4107 : 60.5893');
    w.gmail.moveDivider(46.65, 53.35);
    w.sched.advance(10);
    expect(shares(w)).toBe('46.65 : 53.35');
    w.dispose();
  });

  it('shows nothing of ours until the layout the user set is known: never one layout first and then the other', () => {
    const w = appWorld(box(3), { split: true, prefs: { hideEmptyPane: false }, keptDelay: 4000, quirks: { bySelf: 0 } });
    w.sched.advance(3900);
    // Gmail's inbox is there and read, and how the user laid the screen out is not known yet.
    expect(w.app.engine.homeView()).not.toBeNull();
    expect(w.app.core.rows().length).toBe(3);
    expect(stage(w)).toBe('boot');
    expect(stages(w, 3000)).toEqual(['boot', 'list-split']);
    w.dispose();
  });

  it('is our list in a tab opened with no address at all, where Gmail shows its inbox, with nothing of Gmail\'s own on show on the way', () => {
    for (const home of [NO_SEARCH, undefined]) {
      const w = appWorld(box(3), { at: '', quirks: { bySelf: 0 }, ...(home && { settings: { home } }) });
      expect(stages(w, 10_000)).toEqual(['boot', 'list']);
      expect(shown(w)).toBe('3 2 1');
      // Gmail writes no address by itself, and nothing here writes one for it. (What is on Home may take a search of
      // Gmail's: it was sent there behind our list over the step the tab was opened on, and back the same way. So its
      // address is the inbox's from then on, and the browser's Back leads out of the page, as it did before.)
      const first = home ? '' : 'inbox';
      expect([w.gmail.address, w.gmail.history.map((h) => h.hash)]).toEqual([first, [first]]);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w)).toBe('read');
      expect(w.gmail.opened).toBe(t(3));
      // The browser's Back from the email comes back to the list.
      expect(w.gmail.backLeadsToList()).toBe(true);
      key(w, 'u');
      w.sched.advance(3000);
      expect(stage(w)).toBe('list');
      // (The email's step is behind it: the browser's Forward brings it up again.)
      expect([w.gmail.step, w.gmail.history.map((h) => h.hash)]).toEqual([0, [first, 'inbox']]);
      w.dispose();
    }
  });

  it("follows Gmail when its layout is changed to the split one while the tab is open", () => {
    const w = up(box(3), { prefs: { hideEmptyPane: false } });
    expect(stage(w)).toBe('list');
    const first = ours(w);
    // Gmail's list is given the split layout's classes and its shares of the width (the scene plays Gmail here).
    const home = w.app.engine.homeView()!;
    home.querySelector('.Nr')!.className = 'Nr UI Nm vy';
    home.querySelector<HTMLElement>('.Nu.tf')!.style.flexGrow = '45';
    const pane = doc(w).createElement('div');
    pane.className = 'Nu S3 aZ6';
    pane.style.flexGrow = '55';
    home.querySelector('.Nr')!.append(pane);
    w.wake();
    expect(stage(w)).toBe('list-split');
    expect(host(w).querySelectorAll(':scope > .bGI').length).toBe(1);
    expect(host(w).querySelector('.Nr.Nm table.F.zt')).not.toBeNull();
    expect(shares(w)).toBe('45 : 55');
    // The same rows of ours, in the new frame.
    expect(ours(w)).toEqual(first);
    w.dispose();
  });

  it('keeps the row the user is on where it stands when the rows change their shape: an email comes up beside the list, and is closed again', () => {
    const w = up(box(30), { split: true });
    const g = layout(w);
    const done = quietly(w);
    for (let i = 0; i < 14; i++) key(w, 'j');
    expect(cursorAt(w)).toBe('16');
    // The list has gone with the cursor, no further than it takes.
    expect(g.at(16)).toBe(SIGHT - 40);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read-split');
    expect(narrow(w)).toBe(true);
    // Every row above it is twice as high now, and so is the row: it stands where it stood, moved up just as far
    // as it takes to have the whole of it in sight.
    expect(g.at(16)).toBe(SIGHT - 80);
    expect(g.scrolled()).toBe(14 * 80 - (SIGHT - 80));
    key(w, 'ArrowLeft');
    expect(stage(w)).toBe('list');
    // And back it stands as it did before the email.
    expect(g.at(16)).toBe(SIGHT - 40);
    expect(g.scrolled()).toBe(14 * 40 - (SIGHT - 40));
    w.dispose();
    done();
  });

  it('goes no further than it takes, and at once, for a row the cursor comes to without a step: z brings back one that is out of sight', () => {
    const w = up(box(30));
    const g = layout(w);
    const done = quietly(w);
    for (let i = 0; i < 5; i++) key(w, 'j');
    key(w, 'e');
    for (let i = 0; i < 15; i++) key(w, 'j');
    w.sched.advance(300);
    expect([cursorAt(w), g.scrolled() > 5 * 40]).toEqual(['9', true]);
    key(w, 'z');
    expect([cursorAt(w), g.at(25), g.scrolled()]).toEqual(['25', 0, 5 * 40]);
    w.dispose();
    done();
  });

  it('keeps the row of the email that is up in sight when z brings mail back over it, and leaves our list where the user has scrolled it to', () => {
    for (const away of [false, true]) {
      const w = up(box(30), { split: true });
      const g = layout(w);
      const done = quietly(w);
      for (let i = 0; i < 14; i++) key(w, 'j');
      w.sched.advance(300);
      key(w, 'e');
      key(w, 'e');
      w.sched.advance(3000);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect([stage(w), cursorAt(w), g.at(14)]).toEqual(['read-split', '14', SIGHT - 80]);
      const list = host(w).querySelector<HTMLElement>('.tf')!;
      if (away) list.scrollTop = 0;
      for (const back of [15, 16]) {
        key(w, 'z');
        expect(ours(w).some((r) => r.getAttribute('data-tidings-row') === t(back))).toBe(true);
        expect([cursorAt(w), away ? g.scrolled() : g.at(14)]).toEqual(['14', away ? 0 : SIGHT - 80]);
      }
      w.dispose();
      done();
    }
  });

  it('leaves the rows out of sight undrawn once it knows how high a row is, and draws the ones in sight by its own word, in the step that brings them there', () => {
    const w = up(box(40));
    // Nothing to go by while the page has no layout: every row is drawn.
    expect([counted(w), near(w)]).toEqual(['every row drawn', 'none']);
    const g = layout(w);
    // (How often the styles of a row are asked for: once, for the height of a row.)
    const win = doc(w).defaultView!;
    const real = win.getComputedStyle.bind(win);
    let asked = 0;
    win.getComputedStyle = ((...a: Parameters<typeof real>) => ((asked += Number(a[0].matches(`#${HOST_ID} *`))), real(...a))) as typeof win.getComputedStyle;
    key(w, 'j');
    expect([counted(w), asked]).toEqual(['40px', 1]);
    // Ten rows stand in sight, from the top: they are drawn, and three below them.
    expect(near(w)).toBe('40 to 28');
    for (let i = 0; i < 13; i++) key(w, 'j');
    expect([cursorAt(w), g.scrolled()]).toEqual(['26', 200]);
    expect(near(w)).toBe('38 to 23');
    // The height of a row is read once, not at every key: a read lays out the whole list.
    expect(asked).toBe(1);
    w.dispose();
  });

  it('draws the rows of another bundle in the step that shows it: rows that stood far down the inbox stand at the top now', () => {
    // 40 conversations, the six oldest under a label.
    const w = up(Array.from({ length: 40 }, (_, i) => mail(t(40 - i), i >= 34 ? ['Old'] : [])));
    layout(w);
    key(w, 'j');
    expect(near(w)).toBe('40 to 28');
    click(w, bundleRow(w, 'label:Old'));
    expect(shown(w)).toBe('6 5 4 3 2 1');
    expect(near(w)).toBe('6 to 1');
    // And back in the whole inbox, from its top.
    toInbox(w);
    expect(near(w)).toBe('40 to 28');
    w.dispose();
  });

  it('draws the rows that come into sight when rows leave, in the same step, with the cursor where it was', () => {
    const w = up(box(40));
    const g = layout(w);
    for (let i = 0; i < 26; i++) key(w, 'j');
    w.sched.advance(300);
    expect([cursorAt(w), g.scrolled()]).toEqual(['14', 680]);
    expect(near(w)).toBe('26 to 11');
    // Twelve conversations in sight and below are archived in another tab.
    for (let n = 19; n > 6; n--) if (n !== 14) w.gmail.elsewhere(t(n), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect([ours(w).length, cursorAt(w)]).toEqual([28, '14']);
    // (Rows that leave in sight make room where they stood.)
    expect([g.scrolled(), near(w)]).toEqual([680, '26 to 1']);
    w.dispose();
  });

  it('has nothing laid out to say what stands in sight where no row changes its place, and says it of a row Gmail drew anew', () => {
    const w = up(box(40));
    layout(w);
    key(w, 'j');
    w.sched.advance(2000);
    const proto = doc(w).defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    const read = proto.getBoundingClientRect;
    /** How often a row is asked where it stands. */
    let asked = 0;
    proto.getBoundingClientRect = function (this: HTMLElement) {
      if (this.hasAttribute(ROW)) asked++;
      return read.call(this);
    };
    const row = (): HTMLElement => ours(w).find((r) => r.getAttribute(ROW) === t(39))!;
    const was = row();
    key(w, 's');
    expect([row() === was, asked]).toEqual([true, 0]);
    // Gmail's own row has the star now, and ours is another copy of it.
    w.sched.advance(2000);
    expect([row() === was, near(w)]).toEqual([false, '40 to 28']);
    // From then on it is as before.
    asked = 0;
    key(w, 'x');
    expect(asked).toBe(0);
    proto.getBoundingClientRect = read;
    w.dispose();
  });

  it('a step of the cursor goes over the rows once to say which stand in sight', () => {
    const w = up(box(40));
    layout(w);
    key(w, 'j');
    w.sched.advance(2000);
    const proto = doc(w).defaultView!.Element.prototype as unknown as Element;
    const set = proto.toggleAttribute;
    let said = 0;
    proto.toggleAttribute = function (this: Element, name: string, on?: boolean) {
      if (name === NEAR) said++;
      return set.call(this, name, on);
    };
    key(w, 'j');
    proto.toggleAttribute = set;
    expect([said, near(w)]).toEqual([40, '40 to 28']);
    w.dispose();
  });

  it('rows that leave above what is in sight, or come in there, move nothing in sight', () => {
    const w = up(box(40));
    const g = layout(w);
    for (let i = 0; i < 36; i++) key(w, 'j');
    w.sched.advance(300);
    // (Scrolled further than the shorter list can be: the browser takes that back for a moment.)
    expect(g.scrolled()).toBe(1080);
    const at = g.at(8);
    for (let n = 40; n > 28; n--) w.gmail.elsewhere(t(n), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect([ours(w).length, g.scrolled(), g.at(8), near(w)]).toEqual([28, 1080 - 480, at, '16 to 1']);
    w.gmail.arrive(mail(t(41)));
    w.gmail.arrive(mail(t(42)));
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect([ours(w).length, g.scrolled(), g.at(8), near(w)]).toEqual([30, 680, at, '16 to 1']);
    w.dispose();
  });

  it('a step past the last row in sight, or the first, moves the list by that row and no more, and at once', () => {
    const w = up(box(40));
    const g = layout(w);
    for (let i = 0; i < 9; i++) key(w, 'j');
    expect([cursorAt(w), g.scrolled()]).toEqual(['31', 0]);
    for (const by of [40, 80, 120]) {
      key(w, 'j');
      expect([g.scrolled(), g.at(Number(cursorAt(w)))]).toEqual([by, SIGHT - 40]);
    }
    // Back up it stays, until the cursor is at its upper edge.
    for (let i = 0; i < 9; i++) key(w, 'k');
    expect([g.scrolled(), g.at(Number(cursorAt(w)))]).toEqual([120, 0]);
    key(w, 'k');
    expect([g.scrolled(), g.at(Number(cursorAt(w)))]).toEqual([80, 0]);
    // And nothing is still on its way.
    w.sched.advance(1000);
    expect(g.scrolled()).toBe(80);
    w.dispose();
  });

  it('counts the rows by their new height when they change their shape, and draws the ones that stand in sight then', () => {
    const w = up(box(30), { split: true });
    const g = layout(w);
    const done = quietly(w);
    for (let i = 0; i < 14; i++) key(w, 'j');
    w.sched.advance(300);
    expect([counted(w), near(w)]).toEqual(['40px', '28 to 13']);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([stage(w), g.scrolled()]).toEqual(['read-split', 800]);
    expect([counted(w), near(w)]).toEqual(['80px', '23 to 13']);
    key(w, 'ArrowLeft');
    expect([stage(w), g.scrolled()]).toEqual(['list', 200]);
    expect([counted(w), near(w)]).toEqual(['40px', '28 to 13']);
    w.dispose();
    done();
  });

  it('has the email the user went on to in sight when our list comes back: nothing could be scrolled while it was not on show', () => {
    const w = up(box(30));
    const g = layout(w);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    expect(g.at(30)).toBeNull();
    for (let i = 0; i < 12; i++) {
      key(w, 'j');
      w.sched.advance(3000);
    }
    expect(num(w.app.core.view.open)).toBe('18');
    key(w, 'u');
    expect(stage(w)).toBe('list');
    expect(cursorAt(w)).toBe('18');
    expect(g.at(18)).toBe(SIGHT - 40);
    // A row that is in sight when the list comes back is left where it is.
    key(w, 'k');
    key(w, 'k');
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'u');
    expect(g.at(20)).toBe(SIGHT - 40 - 80);
    w.dispose();
  });

  it('leaves the rows in their shape while our list is not on show: back from elsewhere in Gmail the list is where it was', () => {
    const w = up(box(30), { split: true, prefs: { hideEmptyPane: false } });
    const g = layout(w);
    for (let i = 0; i < 8; i++) key(w, 'j');
    w.sched.advance(300);
    expect(g.at(22)).toBe(SIGHT - 80);
    const scrolled = g.scrolled();
    w.gmail.visit('sent');
    w.sched.advance(5000);
    expect(stage(w)).toBe('native');
    expect(narrow(w)).toBe(true);
    w.gmail.visit('inbox');
    w.sched.advance(5000);
    expect(stage(w)).toBe('list-split');
    expect(g.scrolled()).toBe(scrolled);
    expect(g.at(22)).toBe(SIGHT - 80);
    w.dispose();
  });

  it("is back in Gmail's row, rows and all, after Gmail built that row anew without it", () => {
    const w = up(box(3));
    const row = column(w).parentElement!;
    const fresh = doc(w).createElement('div');
    fresh.className = row.className;
    fresh.append(row.querySelector('.aeN')!, column(w));
    row.replaceWith(fresh);
    expect(doc(w).getElementById(HOST_ID)).toBeNull();
    // Seen to when the tab is looked at again, at the latest.
    w.wake();
    expect(host(w).nextElementSibling?.id).toBe(DIVIDE_ID);
    expect(doc(w).getElementById(PANE_ID)!.nextElementSibling).toBe(column(w));
    expect(shown(w)).toBe('3 2 1');
    expect(stage(w)).toBe('list');
    // The panel and the header with it, as they were drawn.
    expect(host(w).previousElementSibling?.id).toBe(PANEL_ID);
    expect(panel(w)).toBe('Home: - None:3');
    expect(header(w)).toBe('Inbox, 3 new');
    w.dispose();
  });

  it('goes on being drawn after whoever heard a word of the engine failed on it', () => {
    const w = up(box(3));
    let fails = true;
    const stop = w.app.core.watch(() => {
      if (fails) throw new Error('a listener failed');
    });
    // New mail comes in: the engine says so, and the one who hears it fails on it.
    w.gmail.arrive(m(4));
    w.gmail.catchUp();
    expect(() => w.sched.advance(1000)).toThrow('a listener failed');
    fails = false;
    stop();
    w.sched.advance(10_000);
    expect(shown(w)).toBe('4 3 2 1');
    key(w, 'j');
    expect(cursorAt(w)).toBe('2');
    w.dispose();
  });

  it('leaves nothing of ours on the page when it is stopped', () => {
    const w = up(box(3));
    // (At rest: Gmail is back from its search for what is on Home.)
    expect(w.gmail.history).toEqual([{ hash: 'inbox', ours: false }]);
    w.app.stop();
    expect(stage(w)).toBeNull();
    expect(doc(w).getElementById(HOST_ID)).toBeNull();
    expect(doc(w).getElementById(DIVIDE_ID)).toBeNull();
    expect(doc(w).getElementById(PANE_ID)).toBeNull();
    expect(doc(w).getElementById(PANEL_ID)).toBeNull();
    expect(side(w)).toBe('none');
    expect(doc(w).querySelector('style#tidings-stage')).toBeNull();
    expect(doc(w).querySelectorAll('style[id^="tidings-"]').length).toBe(0);
    expect(doc(w).documentElement.hasAttribute(THEME)).toBe(false);
    expect(doc(w).querySelectorAll(`[${ROW}]`).length).toBe(0);
    expect(doc(w).documentElement.getAttribute('style') ?? '').toBe('');
    // The settings are not followed any more.
    expect(w.kept.followed).toBe(0);
    w.kept.setPrefs({ hideEmptyPane: false });
    // No key is taken any more, and nothing more is asked of Gmail, whatever happens.
    expect(key(w, 'j')).toBe(true);
    const presses = w.gmail.presses;
    w.gmail.arrive(m(4));
    w.gmail.retitle('Inbox (4) - Gmail');
    w.wake();
    w.sched.advance(FRESHEN_EVERY_MS * 3);
    expect(w.gmail.presses).toBe(presses);
    expect(w.gmail.address).toBe('inbox');
    expect(stage(w)).toBeNull();
    w.gmail.dispose();
  });

  it('leaves nothing of ours there either when it is stopped while Gmail is at a search for Home behind our list, at whatever moment of it', () => {
    const at = { search: 0, back: 0 };
    for (let ms = 0; ms <= 6000; ms += 200) {
      const w = appWorld(box(3), { quirks: { bySelf: 0 } });
      w.sched.advance(ms);
      if (w.gmail.address.startsWith('search/')) at.search++;
      // (Its search box is seen to for a while longer.)
      else if (doc(w).documentElement.outerHTML.includes('--tidings-search')) at.back++;
      w.app.stop();
      expect(/.{0,40}tidings.{0,40}/.exec(doc(w).documentElement.outerHTML)?.[0], `${ms}ms`).toBeUndefined();
      // Gmail is not left there.
      w.sched.advance(5000);
      expect([w.gmail.address, w.gmail.onShow, w.gmail.search.input.value], `${ms}ms`).toEqual(['inbox', 'home', '']);
      expect(/.{0,40}tidings.{0,40}/.exec(doc(w).documentElement.outerHTML)?.[0], `${ms}ms`).toBeUndefined();
      w.gmail.dispose();
    }
    expect([at.search > 2, at.back > 2]).toEqual([true, true]);
  });
});

describe('the panel of bundles', () => {
  const lm = (n: number, labels: string[], more: Partial<Facts> = {}): Facts => mail(t(n), labels, more);
  /** Newest first. Work: 6, 4, 1 (6 unread). News: 5, 2 (read). No label: 3 (unread). */
  const MAILS = [lm(6, ['Work']), lm(5, ['News'], { unread: false }), lm(4, ['Work'], { unread: false }), lm(3, []), lm(2, ['News'], { unread: false }), lm(1, ['Work'], { unread: false })];
  const WORK = 'label:Work';
  const NEWS = 'label:News';

  it('stands at the left of our list, with Home first and every bundle of the inbox, and the header says what is on screen', () => {
    const w = up(MAILS);
    expect(side(w)).toBe('wide');
    expect(host(w).previousElementSibling?.id).toBe(PANEL_ID);
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    expect(header(w)).toBe('Inbox, 2 new');
    // As wide as the user set it (the default here).
    expect(doc(w).documentElement.style.getPropertyValue('--tidings-panel-w')).toBe('264px');
    // The keys are with the list.
    expect(panelHasKeys(w)).toBe(false);
    w.dispose();
  });

  it('is not there before our list first shows, nor before the layout the user set is known', () => {
    const w = appWorld(MAILS, { keptDelay: 4000, quirks: { bySelf: 0 } });
    expect(side(w)).toBe('none');
    w.sched.advance(3900);
    // Gmail's inbox is read, and how wide the user has the panel is not known yet.
    expect(w.app.core.rows().length).toBe(6);
    expect([stage(w), side(w)]).toEqual(['boot', 'none']);
    w.sched.advance(200);
    expect([stage(w), side(w)]).toEqual(['list', 'wide']);
    w.dispose();
    // Beside a view of Gmail's own it waits for the layout too: it never stands at a width that is not the user's.
    const sent = appWorld(MAILS, { at: 'sent', keptDelay: 4000, quirks: { bySelf: 0 } });
    sent.sched.advance(3900);
    expect([stage(sent), side(sent)]).toEqual(['native', 'none']);
    sent.sched.advance(200);
    expect([stage(sent), side(sent)]).toEqual(['native', 'wide']);
    sent.dispose();
  });

  it('brings the bundle that is clicked on screen, with the keys in its list', () => {
    const w = up(MAILS);
    click(w, bundleRow(w, WORK).querySelector('.name')!);
    expect(panel(w)).toBe('Home: - [Work:3] News:2 None:1');
    expect(shown(w)).toBe('6 4 1');
    expect(cursorAt(w)).toBe('6');
    expect(header(w)).toBe('Work, 1 new');
    expect(panelHasKeys(w)).toBe(false);
    key(w, 'j');
    expect(cursorAt(w)).toBe('4');
    // With the keys in the panel too: a click leaves them with the list of the bundle it brought.
    key(w, 'ArrowLeft');
    expect([panelHasKeys(w), keysOn(w)]).toEqual([true, [WORK]]);
    click(w, bundleRow(w, NEWS));
    expect(panel(w)).toBe('Home: - Work:3 [News:2] None:1');
    expect([panelHasKeys(w), keysOn(w)]).toEqual([false, []]);
    key(w, 'j');
    expect(cursorAt(w)).toBe('2');
    // Back to the whole inbox by Gmail's own entry for it: the cursor is on its first row.
    toInbox(w);
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    expect(shown(w)).toBe('6 5 4 3 2 1');
    expect(cursorAt(w)).toBe('6');
    w.dispose();
  });

  it('takes the keys with the left arrow: down and up, j and k, Home and End change the bundle on screen, and Gmail hears none of it', () => {
    const w = up(MAILS);
    expect(cursorAt(w)).toBe('6');
    expect(key(w, 'ArrowLeft')).toBe(false);
    expect(panelHasKeys(w)).toBe(true);
    // The mark is where the keys are: on the bundle, and on no row of the list.
    expect(cursorAt(w)).toBe('');
    // The whole inbox has no entry in the panel: none is marked, and the first step lands on the first one.
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    expect(keysOn(w)).toEqual([]);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(panel(w)).toBe('[Home:] - Work:3 News:2 None:1');
    expect(bundleRow(w, 'home').className).toBe('bun home on cur');
    expect(keysOn(w)).toEqual(['home']);
    expect([shown(w), header(w)]).toEqual(['', 'Home']);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(panel(w)).toBe('Home: - [Work:3] News:2 None:1');
    expect(keysOn(w)).toEqual([WORK]);
    expect(shown(w)).toBe('6 4 1');
    expect(cursorAt(w)).toBe('');
    expect(header(w)).toBe('Work, 1 new');
    expect(key(w, 'j')).toBe(false);
    expect(panel(w)).toBe('Home: - Work:3 [News:2] None:1');
    expect(shown(w)).toBe('5 2');
    expect(header(w)).toBe('News');
    expect(key(w, 'k')).toBe(false);
    expect(key(w, 'ArrowUp')).toBe(false);
    expect(panel(w)).toBe('[Home:] - Work:3 News:2 None:1');
    // At the ends nothing moves.
    key(w, 'ArrowUp');
    expect(panel(w)).toBe('[Home:] - Work:3 News:2 None:1');
    expect(key(w, 'End')).toBe(false);
    expect(panel(w)).toBe('Home: - Work:3 News:2 [None:1]');
    expect(shown(w)).toBe('3');
    key(w, 'ArrowDown');
    expect(panel(w)).toBe('Home: - Work:3 News:2 [None:1]');
    expect(key(w, 'Home')).toBe(false);
    expect(panel(w)).toBe('[Home:] - Work:3 News:2 None:1');
    expect(panelHasKeys(w)).toBe(true);
    // Nothing was opened, and Gmail was asked nothing.
    expect(w.app.core.view.open).toBeNull();
    expect(w.gmail.opened).toBeNull();
    w.dispose();
  });

  it('hands the keys back to the list with the right arrow, Enter or Esc: there they move the cursor again', () => {
    for (const back of ['ArrowRight', 'Enter', 'Escape']) {
      const w = up(MAILS);
      key(w, 'ArrowLeft');
      key(w, 'ArrowDown');
      key(w, 'ArrowDown');
      expect(key(w, back), back).toBe(false);
      expect(panelHasKeys(w), back).toBe(false);
      expect(panel(w), back).toBe('Home: - [Work:3] News:2 None:1');
      // Nothing was opened by it.
      expect(w.app.core.view.open, back).toBeNull();
      expect(cursorAt(w), back).toBe('6');
      key(w, 'ArrowDown');
      expect(cursorAt(w), back).toBe('4');
      expect(panel(w), back).toBe('Home: - [Work:3] News:2 None:1');
      w.dispose();
    }
  });

  it("with the keys in the panel, the keys Gmail's list would act on stop there, and the few that have nothing to do with a list go on", () => {
    const w = up(MAILS);
    key(w, 'ArrowLeft');
    for (const k of ['e', 'x', '#', 'o', 'ArrowLeft', 'Delete', 's']) expect(key(w, k), k).toBe(false);
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    expect(panelHasKeys(w)).toBe(true);
    // (Each by itself: what is typed right behind c or / is for the box that is to come, replyKeys.ts.)
    for (const k of ['/', 'c']) expect(key(w, k), k).toBe(true), w.sched.advance(WINDOW_MS);
    // Keys held with Ctrl are the browser's, as in the list.
    expect(key(w, 'j', { ctrlKey: true })).toBe(true);
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    // A click on a row of the list takes the keys back to the list.
    click(w, ours(w)[1]!.querySelector('.bog')!);
    expect(panelHasKeys(w)).toBe(false);
    w.dispose();
  });

  it('closes the email that is up when a bundle is clicked, as the keys would: the tab gets no step more for it', () => {
    // (No step comes of it where Gmail was at a search for Home before.)
    for (const home of [NO_SEARCH, undefined]) {
      const w = up(MAILS, home && { settings: { home } });
      expect([w.gmail.step, w.gmail.history.map((h) => h.hash)]).toEqual([0, ['inbox']]);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect([stage(w), w.gmail.step, w.gmail.history.length]).toEqual(['read', 1, 2]);
      click(w, bundleRow(w, NEWS));
      // Our list is back at once, with that bundle.
      expect(stage(w)).toBe('list');
      expect(panel(w)).toBe('Home: - Work:3 [News:2] None:1');
      expect(shown(w)).toBe('5 2');
      w.sched.advance(5000);
      // Gmail was taken back to its list the way it is when an email is closed: the email's step is the bundle's now.
      expect([w.gmail.opened, w.gmail.address, w.gmail.step, w.gmail.history.map((h) => h.hash)]).toEqual([null, 'inbox', 1, ['inbox', 'inbox']]);
      expect(stage(w)).toBe('list');
      expect(shown(w)).toBe('5 2');
      w.dispose();
    }
  });

  it('with an email up the left arrow closes it first, and only then goes to the panel', () => {
    const w = up(MAILS);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    // Beside the email alone the panel stays as it is, the inbox still marked.
    expect(side(w)).toBe('wide');
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    key(w, 'ArrowLeft');
    expect(stage(w)).toBe('list');
    expect(panelHasKeys(w)).toBe(false);
    w.sched.advance(3000);
    key(w, 'ArrowLeft');
    expect(panelHasKeys(w)).toBe(true);
    w.dispose();
  });

  it('folds to its rail while an email is read beside the list, and is wide again the moment it is closed', () => {
    const w = up(MAILS, { split: true });
    click(w, bundleRow(w, WORK));
    expect([stage(w), side(w)]).toEqual(['list', 'wide']);
    key(w, 'Enter');
    // Until the email is up nothing moves.
    expect([stage(w), side(w)]).toEqual(['list', 'wide']);
    w.sched.advance(3000);
    expect([stage(w), side(w)]).toEqual(['read-split', 'rail']);
    // On the rail: a mark per bundle, the one on screen marked.
    expect(panel(w)).toBe('Home - [Work] News None');
    expect(bundleRows(w).map((r) => r.firstElementChild!.getAttribute('class'))).toEqual(['home-ic', 'mark sq', 'mark dash', 'mark dash']);
    expect(header(w)).toBe('Work');
    key(w, 'j');
    w.sched.advance(3000);
    expect([stage(w), side(w)]).toEqual(['read-split', 'rail']);
    key(w, 'Escape');
    expect([stage(w), side(w)]).toEqual(['list', 'wide']);
    expect(panel(w)).toBe('Home: - [Work:3] News:2 None:1');
    w.dispose();
  });

  it('stays wide beside the email when the user turned the folding off, and is the rail everywhere when the user folded it', () => {
    const wide = up(MAILS, { split: true, prefs: { autoCollapse: false } });
    key(wide, 'Enter');
    wide.sched.advance(3000);
    expect([stage(wide), side(wide)]).toEqual(['read-split', 'wide']);
    wide.dispose();
    const w = up(MAILS, { split: true, prefs: { collapsed: true, autoCollapse: false } });
    expect([stage(w), side(w)]).toEqual(['list', 'rail']);
    expect(panel(w)).toBe('Home - Work News None');
    // The keys work on the rail as in the wide panel.
    key(w, 'ArrowLeft');
    key(w, '\\');
    expect(side(w)).toBe('rail');
    key(w, 'ArrowDown');
    expect(panel(w)).toBe('[Home] - Work News None');
    key(w, 'ArrowDown');
    expect(panel(w)).toBe('Home - [Work] News None');
    expect(panelHasKeys(w)).toBe(true);
    key(w, 'ArrowRight');
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([stage(w), side(w)]).toEqual(['read-split', 'rail']);
    w.gmail.visit('sent');
    w.sched.advance(5000);
    expect([stage(w), side(w)]).toEqual(['native', 'rail']);
    // Unfolded in another tab: followed at once.
    w.kept.setPrefs({ collapsed: false });
    w.sched.advance(10);
    expect(side(w)).toBe('wide');
    // Drawn as it stands: wide again, each bundle with its count (and none marked beside Gmail's own view).
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    w.kept.setPrefs({ collapsed: true });
    w.sched.advance(10);
    expect([side(w), panel(w)]).toEqual(['rail', 'Home - Work News None']);
    w.dispose();
  });

  it("says that the inbox has to be opened once where the tab came up on another view of Gmail's, and goes there; says when nothing is left in any bundle", () => {
    const w = appWorld(MAILS, { at: 'sent', quirks: { bySelf: 0 } });
    w.sched.advance(10_000);
    const words = () => panelRoot(w).querySelector<HTMLElement>('.list > .words');
    expect([stage(w), panel(w), words()!.textContent]).toEqual(['native', 'Home:', 'Open your inbox once so bundles can be built from it.Go to Inbox']);
    click(w, words()!.querySelector('button')!);
    w.sched.advance(10_000);
    expect([stage(w), panel(w), words()]).toEqual(['list', 'Home: - Work:3 News:2 None:1', null]);
    for (const id of MAILS.map((f) => f.id)) w.gmail.elsewhere(id, { type: 'archive' });
    w.wake();
    w.sched.advance(30_000);
    expect([panel(w), words()?.textContent]).toEqual(['Home:', '✓Inbox zeroEvery bundle is clear.']);
    // The user asks for the inbox to be read afresh: it is still known to be empty.
    w.app.core.resort();
    w.app.runner.refresh();
    expect(words()?.textContent).toBe('✓Inbox zeroEvery bundle is clear.');
    w.dispose();
  });

  it("moves its bundles for what the user does, and not while the page loads and their settings come in after the first mail", () => {
    const w = appWorld(MAILS, { settings: { pinned: ['News'] }, keptDelay: 300, quirks: { bySelf: 0 } });
    // (The panel has a layout: every row one down from the one before it.)
    const proto = doc(w).defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => 400 });
    Object.defineProperty(proto, 'offsetTop', { configurable: true, get: function (this: HTMLElement) { return this.parentElement ? [...this.parentElement.children].indexOf(this) * 35 : 0; } });
    const moved: string[] = [];
    proto.animate = function (this: HTMLElement) {
      moved.push(this.getAttribute('data-key') ?? 'line');
      return { playState: 'finished', cancel: () => {} } as unknown as Animation;
    };
    w.sched.advance(10_000);
    expect([panel(w), moved]).toEqual(['Home: - News:2 - Work:3 None:1', []]);
    key(w, 'ArrowLeft');
    for (let i = 0; i < 3; i++) key(w, 'ArrowDown');
    key(w, 'p');
    expect([panel(w), moved]).toEqual(['Home: - News:2 [Work:3] - None:1', ['label:Work', 'line']]);
    w.dispose();
    // (Every page of these scenes is made of the same elements.)
    for (const name of ['clientHeight', 'offsetTop', 'animate']) Reflect.deleteProperty(proto, name);
  });

  describe('folded and unfolded by hand', () => {
    /** The button in the head of the panel. */
    const folder = (w: AppWorld): HTMLElement => panelRoot(w).querySelector<HTMLElement>('.head > button.icon:last-child')!;
    const glides = (w: AppWorld): boolean => doc(w).documentElement.hasAttribute(GLIDE);
    const kept = (w: AppWorld): unknown => w.kept.get(PREFS_KEY);

    it('by the backslash and by the button, at once, gliding, and it is kept', () => {
      const w = up(MAILS, { prefs: { width: 300 } });
      expect([side(w), glides(w)]).toEqual(['wide', false]);
      // Gmail hears nothing of the key.
      expect(key(w, '\\')).toBe(false);
      expect([side(w), glides(w), panel(w)]).toEqual(['rail', true, 'Home - Work News None']);
      w.sched.advance(100);
      expect(kept(w)).toEqual({ width: 300, collapsed: true });
      click(w, folder(w));
      expect([side(w), glides(w)]).toEqual(['wide', true]);
      w.sched.advance(100);
      expect(kept(w)).toEqual({ width: 300, collapsed: false });
      // The list is as it was, the keys with it.
      expect([cursorAt(w), panelHasKeys(w)]).toEqual(['6', false]);
      w.dispose();
    });

    it('with the keys in the panel they stay there, and holding the key down folds it once', () => {
      const w = up(MAILS);
      key(w, 'ArrowLeft');
      key(w, '\\', { held: 4 });
      expect([side(w), panelHasKeys(w), panel(w)]).toEqual(['rail', true, 'Home - Work News None']);
      key(w, 'ArrowDown');
      key(w, 'ArrowDown');
      expect(panel(w)).toBe('Home - [Work] News None');
      w.dispose();
    });

    it('beside an email it stays wide until the email is closed, and nothing of that is kept', () => {
      const w = up(MAILS, { split: true });
      key(w, 'Enter');
      w.sched.advance(3000);
      // The email folded it in one step with everything else.
      expect([stage(w), side(w), glides(w)]).toEqual(['read-split', 'rail', false]);
      key(w, '\\');
      expect([side(w), glides(w)]).toEqual(['wide', true]);
      // From email to email it stays as the user has it.
      key(w, 'j');
      expect(side(w)).toBe('wide');
      w.sched.advance(3000);
      expect([stage(w), side(w)]).toEqual(['read-split', 'wide']);
      key(w, 'Escape');
      expect([side(w), kept(w)]).toEqual(['wide', null]);
      w.sched.advance(3000);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect([stage(w), side(w), glides(w)]).toEqual(['read-split', 'rail', false]);
      w.dispose();
    });

    it('its edge is dragged: it follows the mouse with no glide behind it, and its width is kept once, when the mouse lets go', () => {
      const w = up(MAILS, { prefs: { width: 300 } });
      const win = doc(w).defaultView!;
      const mouse = (type: string, clientX: number) => {
        const edge = panelRoot(w).querySelector<HTMLElement>('.resize')!;
        edge.setPointerCapture = () => {};
        edge.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX, pointerId: 1 }) as unknown as Event);
      };
      const wide = (): string => doc(w).documentElement.style.getPropertyValue('--tidings-panel-w');
      const heard: number[] = [];
      win.addEventListener('resize', () => heard.push(parseInt(wide())));
      let writes = 0;
      const set = w.kept.set.bind(w.kept);
      w.kept.set = (k, v) => (writes++, set(k, v));
      // (Folded and unfolded by hand first: that glides.)
      key(w, '\\');
      key(w, '\\');
      w.sched.advance(1000);
      writes = 0;
      expect([wide(), glides(w)]).toEqual(['300px', true]);
      mouse('pointerdown', 500);
      for (const x of [510, 530, 560]) {
        mouse('pointermove', x);
        w.sched.advance(20);
        expect([wide(), glides(w)]).toEqual([`${x - 200}px`, false]);
      }
      mouse('pointermove', 2000);
      w.sched.advance(20);
      expect([wide(), writes]).toEqual(['440px', 0]);
      mouse('pointermove', 520);
      mouse('pointerup', 520);
      expect(wide()).toBe('320px');
      w.sched.advance(1000);
      expect([kept(w), writes]).toEqual([{ width: 320, collapsed: false }, 1]);
      // (Our own list needs no word to Gmail.)
      expect(heard).toEqual([]);

      // Beside a view of Gmail's own: Gmail sizes that by script, and hears of every width, and once more when it stands.
      w.gmail.visit('sent');
      w.sched.advance(5000);
      // (Once for the header that came over Gmail's list: viewHead.test.ts.)
      expect(heard.splice(0)).toEqual([320]);
      mouse('pointerdown', 500);
      for (const x of [510, 530]) {
        mouse('pointermove', x);
        w.sched.advance(20);
      }
      expect(heard).toEqual([330, 350]);
      mouse('pointerup', 530);
      w.sched.advance(1000);
      expect([heard, wide()]).toEqual([[330, 350, 350], '350px']);
      w.dispose();
    });

    it("beside a view of Gmail's own too: Gmail is told to measure again once the panel stands, and gets every other key", () => {
      const w = up(MAILS);
      const heard: number[] = [];
      doc(w).defaultView!.addEventListener('resize', () => heard.push(w.sched.now));
      key(w, '\\');
      w.sched.advance(1000);
      // (Our own list needs no word to Gmail.)
      expect([side(w), heard]).toEqual(['rail', []]);
      w.gmail.visit('sent');
      w.sched.advance(5000);
      // (Once for the header that came over Gmail's list: viewHead.test.ts.)
      expect(heard.splice(0).length).toBe(1);
      const at = w.sched.now;
      expect(key(w, '\\')).toBe(false);
      expect([stage(w), side(w), glides(w), heard]).toEqual(['native', 'wide', true, []]);
      w.sched.advance(1000);
      expect(heard).toEqual([at + GLIDE_MS + 60]);
      expect(key(w, 'j')).toBe(true);
      // Something is being typed: the key is a character.
      const search = doc(w).createElement('input');
      doc(w).body.append(search);
      expect(key(w, '\\', { on: search })).toBe(true);
      expect(side(w)).toBe('wide');
      w.dispose();
    });
  });

  it('r with the keys in the panel reads the inbox afresh and sorts the bundles by it, with a sign until it is in', () => {
    const w = up(MAILS);
    const sign = (): Element | null => host(w).querySelector('.tidings-band > :not(.tidings-bar)');
    // The Refresh of our toolbar has its place in it, 84px from the left of our list.
    const button = host(w).querySelector<HTMLElement>('[data-tidings-bar="refresh"]')!;
    button.getBoundingClientRect = () => ({ left: 154, top: 162, width: 20, height: 20 }) as DOMRect;
    host(w).querySelector<HTMLElement>('.tidings-band')!.getBoundingClientRect = () => ({ left: 70, top: 160 }) as DOMRect;
    click(w, bundleRow(w, WORK));
    key(w, 'e');
    key(w, 'e');
    w.sched.advance(20_000);
    // The bundles stay in their order as their mail goes, whatever Gmail's list is brought up to date by.
    expect([panel(w), sign()]).toEqual(['Home: - [Work:1] News:2 None:1', null]);
    // In the list it is a key of Gmail's list, which is not on show.
    expect(key(w, 'r')).toBe(false);
    w.sched.advance(5000);
    expect(panel(w)).toBe('Home: - [Work:1] News:2 None:1');
    key(w, 'ArrowLeft');
    expect(key(w, 'r')).toBe(false);
    const spinner = sign() as HTMLElement;
    expect([spinner.style.left, spinner.style.top, !!spinner.shadowRoot!.querySelector('.spin')]).toEqual(['94px', '12px', true]);
    expect(panel(w)).toBe('Home: - [Work:1] News:2 None:1');
    // Again while it is being read: it is the same sign, which goes on turning.
    key(w, 'r');
    expect(sign()).toBe(spinner);
    w.sched.advance(10_000);
    expect([panel(w), panelHasKeys(w), sign()]).toEqual(['Home: - News:2 [Work:1] None:1', true, null]);
    w.dispose();
  });

  it('unfolds when the left arrow hands it the keys, and that is kept', () => {
    const w = up(MAILS, { prefs: { collapsed: true } });
    expect([side(w), panelHasKeys(w)]).toEqual(['rail', false]);
    key(w, 'ArrowLeft');
    expect([side(w), panelHasKeys(w), panel(w)]).toEqual(['wide', true, 'Home: - Work:3 News:2 None:1']);
    w.sched.advance(100);
    expect(w.kept.get(PREFS_KEY)).toEqual({ collapsed: false });
    w.dispose();
  });

  it('goes on with the arrows from a bundle that has nothing in it, and is unfolded for them', () => {
    const w = up(MAILS, { prefs: { collapsed: true }, settings: { pinned: ['Elsewhere'] } });
    click(w, bundleRow(w, 'label:Elsewhere'));
    expect([shown(w), panelHasKeys(w)]).toEqual(['', false]);
    // j and k are about the rows of the list alone.
    key(w, 'j');
    expect([panel(w), panelHasKeys(w)]).toEqual(['Home - [Elsewhere] - Work News None', false]);
    key(w, 'ArrowDown');
    expect([panel(w), panelHasKeys(w), shown(w)]).toEqual(['Home: - Elsewhere:✓ - [Work:3] News:2 None:1', true, '6 4 1']);
    click(w, bundleRow(w, 'label:Elsewhere'));
    key(w, 'ArrowUp');
    expect([panel(w), panelHasKeys(w)]).toEqual(['[Home:] - Elsewhere:✓ - Work:3 News:2 None:1', true]);
    w.dispose();
  });

  it("opens Gmail's own window for a new message by its Compose button, over whatever is on show", () => {
    const w = up(MAILS);
    const button = doc(w).createElement('div');
    button.className = 'T-I T-I-KE L3';
    doc(w).body.append(button);
    const heard: string[] = [];
    for (const type of ['mousedown', 'mouseup', 'click']) button.addEventListener(type, () => heard.push(type));
    click(w, panelRoot(w).querySelector('.compose')!);
    expect([heard, stage(w)]).toEqual([['mousedown', 'mouseup', 'click'], 'list']);
    // The key for it is Gmail's own, and gets to it. (Right behind the click it would be typed for that window.)
    w.sched.advance(WINDOW_MS);
    expect(key(w, 'c')).toBe(true);
    w.dispose();
  });

  describe("the views of Gmail's own at its foot", () => {
    /** Those that stand there, the one that is marked with what it says in brackets. */
    const foot = (w: AppWorld): string => [...panelRoot(w).querySelectorAll<HTMLElement>('.view')].map((v) => (v.classList.contains('on') ? `[${v.textContent}]` : v.title)).join(' ');
    const go = (w: AppWorld, name: string): void => {
      click(w, panelRoot(w).querySelector(`.view[title="${name}"]`)!);
      w.sched.advance(5000);
    };

    it('a click goes there, and the one on show is marked in place of a bundle: with an email of it up too, and not while the keys are on a bundle', () => {
      const w = up(MAILS);
      expect(foot(w)).toBe('Sent Drafts');
      const steps = w.gmail.history.length;
      go(w, 'Sent');
      expect([w.gmail.address, stage(w), w.gmail.history.length, foot(w), panel(w)]).toEqual(['sent', 'native', steps + 1, '[Sent] Drafts', 'Home: - Work:3 News:2 None:1']);
      go(w, 'Drafts');
      expect([w.gmail.address, foot(w)]).toEqual(['drafts', 'Sent [Drafts]']);
      key(w, 'ArrowLeft');
      expect([foot(w), panelHasKeys(w)]).toEqual(['Sent Drafts', true]);
      click(w, bundleRow(w, WORK));
      w.sched.advance(5000);
      expect([stage(w), foot(w), panel(w)]).toEqual(['list', 'Sent Drafts', 'Home: - [Work:3] News:2 None:1']);
      w.dispose();
    });

    it("they are the user's own, and change as those are set in another tab; the menu has the others", () => {
      const w = up(MAILS, { prefs: { views: ['all', 'sent', 'spam'] } });
      expect(foot(w)).toBe('All mail Sent Spam');
      w.kept.setPrefs({ views: ['trash'] });
      w.sched.advance(100);
      expect(foot(w)).toBe('Trash');
      click(w, panelRoot(w).querySelector('.dots')!);
      expect([...panelRoot(w).querySelectorAll('.mi')].map((e) => e.textContent)).toEqual(['Starred', 'Snoozed', 'Important', 'Sent', 'Scheduled', 'Drafts', 'All mail', 'Spam', 'Manage labels', 'Keyboard shortcuts', 'Settings']);
      w.dispose();
    });
  });

  describe('the menu at its foot, and the sheet of keys', () => {
    const open = (w: AppWorld): string => (panelRoot(w).querySelector('.menu') ? 'menu' : panelRoot(w).querySelector('.sheet') ? 'sheet' : 'nothing');
    const lit = (w: AppWorld): string => panelRoot(w).querySelector('.mi.lit')?.textContent ?? 'none';
    const dots = (w: AppWorld): void => click(w, panelRoot(w).querySelector('.dots')!);

    it('the menu takes the keys while it is open, and hands them back where they were', () => {
      const w = up(MAILS);
      dots(w);
      expect([open(w), lit(w)]).toEqual(['menu', 'none']);
      for (const k of ['j', 'e', 'x', '/', 'c', '\\']) expect(key(w, k), k).toBe(false);
      expect([shown(w), cursorAt(w), side(w), open(w)]).toEqual(['6 5 4 3 2 1', '6', 'wide', 'menu']);
      key(w, 'ArrowDown');
      expect(lit(w)).toBe('Starred');
      key(w, 'ArrowUp', { held: 1 });
      expect(lit(w)).toBe('Keyboard shortcuts');
      expect(key(w, 'Escape')).toBe(false);
      expect(open(w)).toBe('nothing');
      key(w, 'j');
      expect(cursorAt(w)).toBe('5');
      w.dispose();
    });

    it("goes to Gmail's other views, one step on in the tab's history, and marks the one on show", () => {
      const w = up(MAILS);
      const steps = w.gmail.history.length;
      dots(w);
      // (With no entry lit Enter does nothing, and is not Gmail's either.)
      expect([key(w, 'Enter'), open(w)]).toEqual([false, 'menu']);
      key(w, 'ArrowDown');
      key(w, 'Enter');
      expect(open(w)).toBe('nothing');
      w.sched.advance(5000);
      expect([w.gmail.address, stage(w), w.gmail.history.length]).toEqual(['starred', 'native', steps + 1]);
      dots(w);
      expect([open(w), panelRoot(w).querySelector('.mi.on')?.textContent]).toEqual(['menu', 'Starred']);
      // Its keys work beside Gmail's own views too.
      expect(key(w, 'End')).toBe(false);
      expect(lit(w)).toBe('Settings');
      key(w, 'Enter');
      expect([w.options, open(w)]).toEqual([[ACCOUNT], 'nothing']);
      dots(w);
      click(w, [...panelRoot(w).querySelectorAll('.mi')].find((e) => e.textContent === 'Manage labels')!);
      expect([w.options, open(w)]).toEqual([[ACCOUNT, `${ACCOUNT} labels`], 'nothing']);
      w.dispose();
    });

    it('leaves an email that is up for the view it goes to, and a click on a bundle is back in our list', () => {
      const w = up(MAILS);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w)).toBe('read');
      dots(w);
      // The keys are the menu's, not the email's.
      key(w, 'j');
      key(w, 'ArrowDown');
      key(w, 'Enter');
      w.sched.advance(5000);
      expect([w.gmail.address, stage(w), w.gmail.opened, w.app.core.view.open]).toEqual(['starred', 'native', null, null]);
      click(w, bundleRow(w, WORK));
      w.sched.advance(5000);
      expect([w.gmail.address, stage(w), panel(w)]).toEqual(['inbox', 'list', 'Home: - [Work:3] News:2 None:1']);
      w.dispose();
    });

    it('? opens the sheet from the panel and closes it, with the keys that are not turned off; from the list it is Gmail\'s', () => {
      const w = up(MAILS, { prefs: { keysOff: ['pin'] } });
      expect(key(w, '?', { shiftKey: true })).toBe(true);
      key(w, 'ArrowLeft');
      expect(key(w, '?', { shiftKey: true })).toBe(false);
      expect(open(w)).toBe('sheet');
      expect([...panelRoot(w).querySelectorAll('.sheet dt')].map((e) => e.textContent)).toEqual(['Bundles panel', 'Next, previous', 'Scroll email', 'Open', 'Collapse panel', 'Bundles on/off', 'Archive bundle', 'Trash bundle', 'View all', 'View sent', 'Archive row', 'Delete row', 'Undo', 'Labels', 'Refresh']);
      key(w, 'ArrowDown');
      expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
      key(w, '?', { shiftKey: true });
      expect([open(w), panelHasKeys(w)]).toEqual(['nothing', true]);
      w.dispose();
    });
  });

  it('p pins the bundle on screen below the ones pinned before, and unpins it to where it was: kept with everything else in the settings', () => {
    const w = up(MAILS, { settings: { pinned: ['Elsewhere'], colors: { Work: 'red' } } });
    const kept = (): unknown => w.kept.get(settingsKey(ACCOUNT));
    expect(panel(w)).toBe('Home: - Elsewhere:✓ - Work:3 News:2 None:1');
    // The whole inbox is no bundle of a label.
    key(w, 'ArrowLeft');
    expect(key(w, 'p')).toBe(false);
    key(w, 'End');
    key(w, 'p');
    w.sched.advance(100);
    expect(kept()).toEqual({ pinned: ['Elsewhere'], colors: { Work: 'red' } });
    key(w, 'ArrowUp');
    expect(panel(w)).toBe('Home: - Elsewhere:✓ - Work:3 [News:2] None:1');
    key(w, 'p');
    // At once, the bundle still on screen and the keys still with the panel.
    expect([panel(w), panelHasKeys(w), shown(w)]).toEqual(['Home: - Elsewhere:✓ [News:2] - Work:3 None:1', true, '5 2']);
    w.sched.advance(100);
    expect(kept()).toEqual({ pinned: ['Elsewhere', 'News'], colors: { Work: 'red' } });
    key(w, 'p');
    expect(panel(w)).toBe('Home: - Elsewhere:✓ - Work:3 [News:2] None:1');
    // The pin on a row does the same to that row's bundle, and leaves the screen as it is.
    click(w, bundleRow(w, WORK).querySelector('.pin')!);
    expect([panel(w), shown(w)]).toEqual(['Home: - Elsewhere:✓ Work:3 - [News:2] None:1', '5 2']);
    w.sched.advance(100);
    expect(kept()).toEqual({ pinned: ['Elsewhere', 'Work'], colors: { Work: 'red' } });
    w.dispose();
  });

  it('with a bundle per top-level label, unpinning one takes the pin off the labels below it too', () => {
    const w = up([m(3, { labels: ['Shop/Orders'] }), m(2, { labels: ['Shop'] }), m(1, { labels: ['News'] })], { settings: { nested: 'parent', pinned: ['Shop/Orders'] } });
    expect(panel(w)).toBe('Home: - Shop:2 - News:1');
    click(w, bundleRow(w, 'label:Shop').querySelector('.pin')!);
    w.sched.advance(100);
    expect(w.kept.get(settingsKey(ACCOUNT))).toEqual({ nested: 'parent', pinned: [] });
    click(w, bundleRow(w, 'label:Shop').querySelector('.pin')!);
    w.sched.advance(100);
    expect(w.kept.get(settingsKey(ACCOUNT))).toEqual({ nested: 'parent', pinned: ['Shop'] });
    w.dispose();
  });

  it('is as wide as the user set it, also when that changes while the tab is open', () => {
    const w = up(MAILS, { prefs: { width: 300 } });
    const width = () => doc(w).documentElement.style.getPropertyValue('--tidings-panel-w');
    expect(width()).toBe('300px');
    w.kept.setPrefs({ width: 240 });
    w.sched.advance(10);
    expect(width()).toBe('240px');
    w.dispose();
  });

  it("stays beside a view of Gmail's own with no bundle marked, and a click on a bundle there sends Gmail to its inbox", () => {
    const w = up(MAILS);
    // (The keys were with the panel when the user went there.)
    key(w, 'ArrowLeft');
    key(w, 'End');
    expect([panelHasKeys(w), keysOn(w)]).toEqual([true, ['nolabel']]);
    w.gmail.visit('sent');
    // From the first moment Gmail's own view is on show, nothing in the panel is marked: no bundle, no keys.
    let moments = 0;
    for (let ms = 0; ms < 5000; ms += 10) {
      w.sched.advance(10);
      if (stage(w) !== 'native') continue;
      moments++;
      expect([panel(w), panelHasKeys(w), keysOn(w)], `${ms} ms on`).toEqual(['Home: - Work:3 News:2 None:1', false, []]);
    }
    expect(moments).toBeGreaterThan(400);
    expect([stage(w), side(w)]).toEqual(['native', 'wide']);
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    // Gmail's own keys are Gmail's there. (The few that are ours: lists.test.ts.)
    expect(key(w, 'j')).toBe(true);
    expect(panelHasKeys(w)).toBe(false);
    click(w, bundleRow(w, NEWS));
    // Our list is there at once with that bundle, Gmail still on its way to its inbox.
    expect(w.gmail.address).toBe('inbox');
    expect(stage(w)).toBe('list');
    expect(panel(w)).toBe('Home: - Work:3 [News:2] None:1');
    expect(shown(w)).toBe('5 2');
    expect(header(w)).toBe('News');
    w.sched.advance(5000);
    expect(w.gmail.onShow).toBe('home');
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('5 2');
    // On the inbox already: a click sends Gmail nowhere, and is a step of the tab's history all the same.
    const steps = w.gmail.history.length;
    click(w, bundleRow(w, WORK));
    expect([w.gmail.address, w.gmail.onShow, w.gmail.history.length]).toEqual(['inbox', 'home', steps + 1]);
    expect(shown(w)).toBe('6 4 1');
    w.dispose();
  });

  it('leaves Gmail where it is when a bundle is clicked while Gmail is on its inbox, also on a further page of it', () => {
    const w = up(MAILS, { page: 2 });
    expect(shown(w)).toBe('6 5 4 3 2 1');
    // The inbox is read anew, page by page, under our list.
    w.app.runner.refresh();
    let paged = false;
    for (let ms = 0; ms < 20_000 && !paged; ms += 10) {
      w.sched.advance(10);
      paged = /^inbox\/p\d/.test(w.gmail.address);
    }
    expect(paged).toBe(true);
    const [at, step, steps] = [w.gmail.address, w.gmail.step, w.gmail.history.length];
    click(w, bundleRow(w, WORK));
    // (A step of the tab's history all the same, at the address Gmail is at: it hears of none.)
    expect([w.gmail.address, w.gmail.step, w.gmail.history.length]).toEqual([at, step + 1, steps + 1]);
    expect(shown(w)).toBe('6 4 1');
    w.sched.advance(20_000);
    // The reading went on undisturbed: the inbox is whole, the bundle on screen.
    expect(w.app.core.rows('inbox').length).toBe(6);
    expect(panel(w)).toBe('Home: - [Work:3] News:2 None:1');
    expect(shown(w)).toBe('6 4 1');
    w.dispose();
  });

  it('is there in a tab opened on something else of Gmail\'s, and stays while Gmail is on its way to the inbox it was sent to', () => {
    const w = appWorld(MAILS, { at: 'sent', quirks: { bySelf: 0 } });
    w.sched.advance(10_000);
    expect([stage(w), side(w)]).toEqual(['native', 'wide']);
    // Nothing is known of the inbox yet: the panel has its first entry alone, with no count.
    expect(panel(w)).toBe('Home:');
    click(w, bundleRow(w, 'home'));
    expect(w.gmail.address).toBe('inbox');
    const seen: string[] = [];
    for (let ms = 0; ms < 10_000; ms += 10) {
      const now = `${stage(w)} ${side(w)}`;
      if (seen[seen.length - 1] !== now) seen.push(now);
      w.sched.advance(10);
    }
    // Gmail's own list never shows on the way, and the panel is never taken away.
    expect(seen).toEqual(['boot wide', 'list wide']);
    expect(panel(w)).toBe('[Home:] - Work:3 News:2 None:1');
    expect([shown(w), header(w)]).toEqual(['', 'Home']);
    w.dispose();
  });

  it("a click on Inbox in Gmail's own menu shows the whole inbox, also when Gmail is there already, and is Gmail's own when it opens it elsewhere", () => {
    const w = up(MAILS);
    const link = doc(w).querySelector<HTMLElement>('.aeN a[href$="#inbox"]')!;
    const win = doc(w).defaultView!;
    const press = (el: Element, more: MouseEventInit = {}): void => void el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, ...more }) as unknown as Event);
    click(w, bundleRow(w, WORK));
    key(w, 'ArrowLeft');
    const steps = w.gmail.history.length;
    press(link);
    expect([shown(w), header(w), panelHasKeys(w), panel(w)]).toEqual(['6 5 4 3 2 1', 'Inbox, 2 new', false, 'Home: - Work:3 News:2 None:1']);
    expect([w.gmail.address, w.gmail.history.length]).toEqual(['inbox', steps]);
    // In another tab, or another entry of the menu: nothing for our list.
    click(w, bundleRow(w, WORK));
    for (const more of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) press(link, more);
    expect(header(w)).toBe('Work, 1 new');
    press(doc(w).querySelector('.aeN a[href$="#sent"]')!);
    w.sched.advance(5000);
    expect([stage(w), w.app.core.view.key]).toEqual(['native', WORK]);
    // From there it leads to the whole inbox, not to the bundle that was on screen.
    press(link);
    w.sched.advance(5000);
    expect([stage(w), shown(w)]).toEqual(['list', '6 5 4 3 2 1']);
    // With an email up it is closed.
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    press(link);
    w.sched.advance(5000);
    expect([stage(w), w.gmail.opened, w.gmail.address]).toEqual(['list', null, 'inbox']);
    w.dispose();
  });

  it("is not there while Gmail's page is not as the engine knows it", () => {
    const w = up(MAILS);
    const group = column(w).querySelector('[act="20"]')!.closest<HTMLElement>('.G-Ni')!;
    group.style.display = 'none';
    w.app.runner.refresh();
    w.sched.advance(2000);
    expect(w.app.engine.broken).toBe(true);
    expect([stage(w), side(w)]).toEqual(['native', 'none']);
    group.style.display = '';
    w.gmail.catchUp();
    w.sched.advance(5000);
    expect([stage(w), side(w)]).toEqual(['list', 'wide']);
    w.dispose();
  });

  it('is gone in the very moment in which that is known, though nothing else happens', () => {
    const w = up(MAILS, { page: 3 });
    // Gmail was sent behind our list to mail of a further page, and is deaf to being called back.
    w.app.core.actOn([t(1)], { type: 'label', label: 'X', on: true });
    until(w, () => w.gmail.address.startsWith('all/'));
    const { env } = w.gmail;
    const { go } = env;
    env.go = (to, ...how) => void (to !== 'inbox' && go(to, ...how));
    let moments = 0;
    until(w, () => {
      const { broken } = w.app.engine;
      expect([stage(w), side(w)], `lost for ${moments} ms`).toEqual(broken ? ['native', 'none'] : ['list', 'wide']);
      if (broken) moments++;
      return moments > 200;
    });
    w.dispose();
  });

  it('follows the mail: counts move, a bundle with nothing left goes, a new label comes in, and the bundles stay in their order meanwhile', () => {
    const w = up(MAILS);
    // News gets unread mail and Work none: by the counts News would stand first now.
    w.gmail.elsewhere(t(6), { type: 'read', on: true });
    w.gmail.arrive(lm(7, ['News']));
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(panel(w)).toBe('Home: - Work:3 News:3 None:1');
    expect(header(w)).toBe('Inbox, 2 new');
    // A label not seen before comes in after the bundles that were there.
    w.gmail.arrive(lm(8, ['Pay']));
    w.gmail.elsewhere(t(3), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(panel(w)).toBe('Home: - Work:3 News:3 Pay:1');
    w.dispose();
  });

  it('goes on to the next bundle when the last mail of the one on screen leaves: the one below, else the nearest above, else the inbox', () => {
    const w = up(MAILS);
    click(w, bundleRow(w, NEWS));
    expect(shown(w)).toBe('5 2');
    w.gmail.elsewhere(t(5), { type: 'archive' });
    w.gmail.elsewhere(t(2), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    // Below News: the mail with no label.
    expect(panel(w)).toBe('Home: - Work:3 [None:1]');
    expect(shown(w)).toBe('3');
    expect(cursorAt(w)).toBe('3');
    expect(header(w)).toBe('No label, 1 new');
    // Nothing below that: the nearest above.
    w.gmail.elsewhere(t(3), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(panel(w)).toBe('Home: - [Work:3]');
    expect(shown(w)).toBe('6 4 1');
    // And with no bundle left, the inbox, which is Gmail's own empty list by then.
    for (const n of [6, 4, 1]) w.gmail.elsewhere(t(n), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(w.app.core.view.key).toBe('inbox');
    expect(stage(w)).toBe('native');
    expect(panel(w)).toBe('Home:');
    w.dispose();
  });

  it('Home keeps its place when the inbox is empty and something is still on it', () => {
    const w = up([m(2, { starred: true }), m(1)], { home: true });
    expect([stage(w), shown(w), header(w), panel(w)]).toEqual(['list', '2', 'Home, 1 new', '[Home:1] - None:2']);
    key(w, 'e');
    w.gmail.elsewhere(t(1), { type: 'archive' });
    w.wake();
    w.sched.advance(20_000);
    expect([w.app.core.rows('inbox'), stage(w), shown(w), cursorAt(w)]).toEqual([[], 'list', '2', '2']);
    // The whole inbox is Gmail's own empty list, as it says so itself: ours says the same until Gmail is back on it.
    const says = (): string | null => host(w).querySelector('td.TC')?.textContent ?? null;
    expect([w.gmail.onShow, says()]).toEqual(['other', null]);
    toInbox(w);
    expect([stage(w), says()]).toEqual(['list', 'No new mail!']);
    w.sched.advance(300);
    expect([stage(w), w.gmail.onShow]).toEqual(['native', 'home']);
    w.dispose();
  });

  it('follows what the user set about the bundles: pinned ones first with a line after them, hidden ones not at all', () => {
    const w = up(MAILS, { settings: { pinned: ['News'] } });
    expect(panel(w)).toBe('Home: - News:2 - Work:3 None:1');
    w.kept.set(settingsKey(ACCOUNT), { pinned: ['News'], hidden: ['Work'], showNoLabel: false });
    w.sched.advance(10);
    expect(panel(w)).toBe('Home: - News:2');
    // A pinned bundle is listed with nothing in it, with a tick for its count.
    w.gmail.elsewhere(t(5), { type: 'archive' });
    w.gmail.elsewhere(t(2), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(panel(w)).toBe('Home: - News:✓');
    // On screen it is an empty list under its header: nothing to go on to from one that was empty when it was shown.
    click(w, bundleRow(w, NEWS));
    expect(panel(w)).toBe('Home: - [News:✓]');
    expect(shown(w)).toBe('');
    expect(header(w)).toBe('News, All clear');
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('names the bundle on screen in the header also when the panel does not list it any more', () => {
    const w = up(MAILS, { settings: { pinned: ['Team/Ops', 'Solo'] } });
    const title = (): string | null => doc(w).getElementById(HOST_ID)!.querySelector('.tidings-head')!.shadowRoot!.querySelector('h1')!.getAttribute('title');
    click(w, bundleRow(w, 'label:Team/Ops'));
    expect([header(w), title()]).toEqual(['Ops, All clear', 'Team/Ops']);
    // Unpinned: with nothing in it, it is no entry of the panel any more, and still the screen the user is on.
    w.kept.set(settingsKey(ACCOUNT), { pinned: ['Solo'] });
    w.sched.advance(10);
    expect(panel(w)).toBe('Home: - Solo:✓ - Work:3 News:2 None:1');
    expect([header(w), title()]).toEqual(['Ops, All clear', 'Team/Ops']);
    // A label that is not nested is named whole.
    click(w, bundleRow(w, 'label:Solo'));
    w.kept.set(settingsKey(ACCOUNT), {});
    w.sched.advance(10);
    expect(panel(w)).toBe('Home: - Work:3 News:2 None:1');
    expect([header(w), title()]).toEqual(['Solo, All clear', 'Solo']);
    // From there the keys in the panel start at its first entry.
    key(w, 'ArrowLeft');
    key(w, 'ArrowDown');
    expect(panel(w)).toBe('Home: - [Work:3] News:2 None:1');
    w.dispose();
  });

  it("takes Gmail's dark colours with Gmail's card, and is drawn where Gmail's style sheets do not reach", () => {
    const w = up(MAILS);
    const panelHost = doc(w).getElementById(PANEL_ID)!;
    const head = host(w).querySelector<HTMLElement>('.tidings-head')!;
    expect([panelHost.getAttribute('data-theme'), head.getAttribute('data-theme')]).toEqual(['light', 'light']);
    // Nothing of the panel or the header is in the page's own tree.
    expect(panelHost.children.length).toBe(0);
    expect(head.children.length).toBe(0);
    // Gmail in a dark theme, and its list drawn in the split layout from now on (the scene plays Gmail here): our frame is made anew after it.
    const home = w.app.engine.homeView()!;
    column(w).querySelector<HTMLElement>('.aeF')!.style.backgroundColor = 'rgb(32, 33, 36)';
    home.querySelector('.Nr')!.className = 'Nr UI Nm vy';
    home.querySelector<HTMLElement>('.Nu.tf')!.style.flexGrow = '45';
    const pane = doc(w).createElement('div');
    pane.className = 'Nu S3 aZ6';
    pane.style.flexGrow = '55';
    home.querySelector('.Nr')!.append(pane);
    expect(doc(w).documentElement.hasAttribute(THEME)).toBe(false);
    w.wake();
    expect([panelHost.getAttribute('data-theme'), head.getAttribute('data-theme')]).toEqual(['dark', 'dark']);
    // The rows of our list and the line beside it go by one word on the page's root.
    expect(doc(w).documentElement.getAttribute(THEME)).toBe('dark');
    w.dispose();
  });

  it("does not show a bundle's own chip on the rows of that bundle: every row there has it", () => {
    const w = up(MAILS);
    // (Gmail's own chip "Inbox" shows on none of these: lib/engine/look.test.ts.)
    const chip = (): string => (doc(w).getElementById('tidings-look-chip')?.textContent ?? '').replace(chipCss('Inbox'), '').trim();
    // The whole inbox: every chip shows.
    expect(chip()).toBe('');
    click(w, bundleRow(w, WORK));
    expect(chip()).toBe(chipCss('Work'));
    click(w, bundleRow(w, NEWS));
    expect(chip()).toBe(chipCss('News'));
    // Mail without a label, and the whole inbox again: nothing to hide.
    click(w, bundleRow(w, 'nolabel'));
    expect(chip()).toBe('');
    click(w, bundleRow(w, WORK));
    toInbox(w);
    expect(chip()).toBe('');
    w.dispose();
  });
});

describe('what the user set', () => {
  const lm = (n: number, labels: string[]): Facts => mail(t(n), labels);
  /** Newest first: 4 has no label, 3 a label of its own, 2 and 1 labels under one parent. */
  const LABELLED = [lm(4, []), lm(3, ['News']), lm(2, ['Work/Dev']), lm(1, ['Work/Ops'])];
  const of = (w: AppWorld, key: string): string => w.app.core.rows(key).map(num).join(' ');

  it('is the defaults for an account that never set anything: a bundle per label, none hidden', () => {
    const w = up(LABELLED);
    expect(w.app.stored.settingsKnown()).toBe(true);
    expect(of(w, 'label:Work/Dev')).toBe('2');
    expect(of(w, 'label:Work')).toBe('');
    expect(of(w, 'nolabel')).toBe('4');
    w.dispose();
  });

  it("is read for the account Gmail's page is signed in with: which labels are bundles", () => {
    const w = up(LABELLED, { settings: { nested: 'parent', hidden: ['News'] } });
    expect(of(w, 'label:Work')).toBe('2 1');
    expect(of(w, 'label:Work/Dev')).toBe('');
    // A conversation whose only label is hidden counts as having none.
    expect(of(w, 'nolabel')).toBe('4 3');
    w.dispose();
  });

  it('is followed while the tab is open: the list on screen is as the settings say the moment they change', () => {
    const w = up(LABELLED);
    w.app.core.show('nolabel');
    expect(shown(w)).toBe('4');
    w.kept.set(settingsKey(ACCOUNT), { hidden: ['News'] });
    w.sched.advance(10);
    expect(shown(w)).toBe('4 3');
    expect(cursorAt(w)).toBe('4');
    w.kept.set(settingsKey(ACCOUNT), { hidden: [] });
    w.sched.advance(10);
    expect(shown(w)).toBe('4');
    // Another account's settings are not this tab's.
    w.kept.set(settingsKey('other@example.com'), { hidden: ['News'] });
    w.sched.advance(10);
    expect(shown(w)).toBe('4');
    w.dispose();
  });

  it("goes by the address in the tab's title where the page has no account button", () => {
    const w = appWorld(LABELLED, { account: null, quirks: { bySelf: 0 } });
    w.kept.set(settingsKey('titled@example.com'), { hidden: ['News'] });
    while (!w.app.engine.homeView()) w.sched.advance(50);
    w.sched.advance(1000);
    expect(w.app.stored.settingsKnown()).toBe(false);
    // With an email open the title starts with its subject, which can hold other addresses: the last one counts.
    w.gmail.retitle('Re: ask other@example.com - titled@example.com - Gmail');
    w.sched.advance(100);
    expect(w.app.stored.settingsKnown()).toBe(true);
    expect(of(w, 'nolabel')).toBe('4 3');
    w.dispose();
  });

  it("goes by the account's place in the address when the page never says whose it is, once the inbox has been there for a while", () => {
    const w = appWorld(LABELLED, { account: null, settings: { hidden: ['News'] }, quirks: { bySelf: 0 } });
    while (!w.app.engine.homeView()) w.sched.advance(50);
    w.sched.advance(ACCOUNT_WAIT_MS - 100);
    expect(w.app.stored.settingsKnown()).toBe(false);
    expect(of(w, 'nolabel')).toBe('4');
    w.sched.advance(200);
    // (The world keeps these settings under the place of the first signed-in account, as the tab's address has it.)
    expect(w.app.stored.settingsKnown()).toBe(true);
    expect(of(w, 'nolabel')).toBe('4 3');
    // An address that shows up after that changes nothing: the tab stays with the settings it started on.
    w.gmail.signIn('late@example.com');
    w.kept.set(settingsKey('late@example.com'), { hidden: [] });
    w.sched.advance(1000);
    expect(of(w, 'nolabel')).toBe('4 3');
    w.dispose();
  });

  it('takes the address the moment the page says it, also when that is after the inbox is there', () => {
    const w = appWorld(LABELLED, { account: null, quirks: { bySelf: 0 } });
    w.kept.set(settingsKey('late@example.com'), { nested: 'parent' });
    while (!w.app.engine.homeView()) w.sched.advance(50);
    w.sched.advance(2000);
    w.gmail.signIn('late@example.com');
    // (Its account button comes with nothing else. What is kept for that account is there 10 ms later.)
    w.sched.advance(10);
    expect(w.app.stored.settingsKnown()).toBe(true);
    expect(of(w, 'label:Work')).toBe('2 1');
    // The wait is over with it: nothing changes when it would have run out.
    w.sched.advance(ACCOUNT_WAIT_MS);
    expect(of(w, 'label:Work')).toBe('2 1');
    w.dispose();
  });
});

describe('the keys', () => {
  it('move the cursor in our list, and Gmail never hears them', () => {
    const w = up(box(4));
    expect(cursorAt(w)).toBe('4');
    expect(key(w, 'j')).toBe(false);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(cursorAt(w)).toBe('2');
    expect(key(w, 'k')).toBe(false);
    expect(key(w, 'ArrowUp')).toBe(false);
    expect(key(w, 'ArrowUp')).toBe(false);
    expect(cursorAt(w)).toBe('4');
    w.dispose();
  });

  it('go by the letter on the key whichever language is being typed', () => {
    const w = up(box(3));
    expect(key(w, 'ㅓ', { code: 'KeyJ' })).toBe(false);
    expect(cursorAt(w)).toBe('2');
    expect(key(w, 'ㅏ', { code: 'KeyK' })).toBe(false);
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('that Gmail\'s list would act on stop at our list: Gmail\'s own list is not on show', () => {
    const w = up(box(3));
    for (const k of ['z', 'm', '!', 'I', '*', 'Delete', 'Backspace', 'Escape']) expect(key(w, k), k).toBe(false);
    expect(key(w, 'S', { shiftKey: true })).toBe(false);
    // Nothing changed for it.
    expect(shown(w)).toBe('3 2 1');
    expect(w.app.runner.idle()).toBe(true);
    w.dispose();
  });

  it('that have nothing to do with a list go on to Gmail', () => {
    const w = up(box(3));
    // (Each by itself: what is typed right behind c or / is for the box that is to come, replyKeys.ts.)
    for (const k of ['c', '/', '?', ' ', 'Tab', 'F5', 'Shift', 'PageDown', 'g']) expect(key(w, k), k).toBe(true), w.sched.advance(WINDOW_MS);
    expect(key(w, 'j', { ctrlKey: true })).toBe(true);
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('are Gmail\'s while something is being typed', () => {
    const w = up(box(3));
    const input = doc(w).createElement('input');
    doc(w).body.append(input);
    expect(key(w, 'j', { on: input })).toBe(true);
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('are Gmail\'s while Gmail shows something of its own', () => {
    const w = up(box(3));
    w.gmail.visit('sent');
    w.sched.advance(1000);
    expect(key(w, 'j')).toBe(true);
    expect(key(w, 'e')).toBe(true);
    w.dispose();
  });

  it('open the cursor\'s email, and while it is coming up only our own keys do anything', () => {
    const w = up(box(3));
    expect(key(w, 'o')).toBe(false);
    expect(w.app.core.view.open).toBe(t(3));
    // Gmail's reader is not up yet: what it would do with a key, it would do to something else.
    expect(key(w, 'r')).toBe(false);
    expect(key(w, '!')).toBe(false);
    expect(key(w, 'j')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    w.dispose();
  });

  it('take an email back that was asked for and is not up yet: it never comes on show', () => {
    for (const back of ['Escape', 'u', 'ArrowLeft']) {
      const w = up(box(3));
      key(w, 'Enter');
      expect(w.app.core.view.open).toBe(t(3));
      expect(key(w, back), back).toBe(false);
      expect(w.app.core.view.open, back).toBeNull();
      for (let ms = 0; ms < 4000; ms += 20) {
        expect(stage(w), back).toBe('list');
        w.sched.advance(20);
      }
      expect(w.gmail.opened, back).toBeNull();
      w.dispose();
    }
  });

  it('with the email up: u, Esc and the left arrow close it, j and k go to the next, and what is about the email on show is Gmail\'s', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    // The email on show is the one a key of Gmail's acts on.
    expect(key(w, '!')).toBe(true);
    expect(key(w, 'r')).toBe(true);
    expect(key(w, 'R', { shiftKey: true })).toBe(true);
    // The arrows scroll the email (reading.test.ts).
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(w.app.core.view.open).toBe(t(3));
    expect(key(w, 'j')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    for (const k of ['u', 'Escape', 'ArrowLeft']) {
      expect(key(w, k), k).toBe(false);
      expect(w.app.core.view.open).toBeNull();
      w.sched.advance(3000);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w)).toBe('read');
    }
    w.dispose();
  });
});

describe('the keys, on the way from one email to the next', () => {
  it('do nothing but ours: what Gmail would do with a key, it would do to the email that is up or to the next', () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(key(w, 'j')).toBe(false);
    expect(stage(w)).toBe('read');
    expect(w.gmail.opened).toBe(t(4));
    expect(key(w, '!')).toBe(false);
    expect(key(w, 'r')).toBe(false);
    // With the email up alone the arrows are not for our list, which is not on show.
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(w.app.core.view.open).toBe(t(3));
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(3));
    expect(key(w, '!')).toBe(true);
    w.dispose();
  });

  it('are not Gmail\'s either when the user is back on the email that is still up, while Gmail is on its way to the other', () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'j');
    key(w, 'k');
    expect(w.app.core.view.open).toBe(t(4));
    expect(w.gmail.opened).toBe(t(4));
    expect(stage(w)).toBe('read');
    expect(key(w, '!')).toBe(false);
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(4));
    expect(stage(w)).toBe('read');
    expect(key(w, '!')).toBe(true);
    w.dispose();
  });

  it("are Gmail's only while the email in its reader is the very one being read, as the page stands at the moment of the key", () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'j');
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(3));
    expect(key(w, '!')).toBe(true);
    // Gmail's reader has the one before in it again, and nobody was told yet.
    doc(w).querySelector('div[role="main"] h2.hP')!.setAttribute('data-thread-perm-id', t(4));
    expect(key(w, '!')).toBe(false);
    expect(key(w, 'r')).toBe(false);
    w.dispose();
  });

  it('with our list beside the email: the arrows go on moving', () => {
    const w = up(box(4), { split: true });
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    expect(key(w, '!')).toBe(false);
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(2));
    expect(stage(w)).toBe('read-split');
    expect(key(w, '!')).toBe(true);
    w.dispose();
  });
});

/** The conversations Gmail's mailbox no longer has in the inbox, by their numbers. */
const archived = (w: AppWorld): string => [...w.gmail.box.values()].filter((f) => !f.inbox).map((f) => num(f.id)).sort().join(' ');
/** The changes Gmail made, in order: what, and to which conversations. */
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type}${'on' in d.op ? (d.op.on ? ' on' : ' off') : ''} ${d.ids.map(num).join(' ')}`).join(', ');
/** The same, without what makes mail unread again that Gmail had open behind our list. */
const told = (w: AppWorld): string => did(w).split(', ').filter((d) => !d.startsWith('read off')).join(', ');

/** The commands the user was told could not be done, in order. (The screen takes them out of the core: nobody else can ask it.) */
const gaveUp = (w: AppWorld): Command[] => {
  expect(w.app.core.failures(), 'a failure nobody told the user of').toEqual([]);
  return w.told.map((n) => n.command);
};

describe('the keys that change mail', () => {
  it("e archives the cursor's row: it leaves our list at once, the cursor is on the row below, and Gmail is told with its own button", () => {
    const w = up(box(4));
    key(w, 'j');
    expect(key(w, 'e')).toBe(false);
    expect(shown(w)).toBe('4 2 1');
    expect(cursorAt(w)).toBe('2');
    w.sched.advance(3000);
    expect(archived(w)).toBe('3');
    expect(did(w)).toBe('archive 3');
    expect(shown(w)).toBe('4 2 1');
    expect(cursorAt(w)).toBe('2');
    expect(w.app.runner.idle()).toBe(true);
    w.dispose();
  });

  it("z takes the last change back: the row is back where it was with the cursor on it, by Gmail's own Undo", () => {
    const w = up(box(4));
    key(w, 'j');
    key(w, 'e');
    w.sched.advance(3000);
    expect(key(w, 'z')).toBe(false);
    expect(shown(w)).toBe('4 3 2 1');
    expect(cursorAt(w)).toBe('3');
    w.sched.advance(3000);
    expect(archived(w)).toBe('');
    expect(did(w)).toBe('archive 3, inbox 3');
    expect(doc(w).querySelector('.b8.UC .vh')?.textContent).toBe('Action undone.');
    expect(shown(w)).toBe('4 3 2 1');
    expect(w.app.runner.idle()).toBe(true);
    // Nothing more to take back: the key stops at our list, as every key does that Gmail's list would act on.
    expect(key(w, 'z')).toBe(false);
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 3, inbox 3');
    w.dispose();
  });

  it('z for mail that was deleted for good meanwhile: Gmail says the change is taken back, and the row leaves again when the inbox is next read', () => {
    const w = up(box(4));
    key(w, 'j');
    key(w, 'e');
    w.sched.advance(3000);
    // (Somewhere else, within the seconds Gmail offers its Undo.)
    w.gmail.vanish(t(3));
    key(w, 'z');
    expect(shown(w)).toBe('4 3 2 1');
    w.sched.advance(3000);
    // Gmail's Undo had nothing to bring back, and its notice says nothing of that.
    expect(did(w)).toBe('archive 3, inbox ');
    expect(doc(w).querySelector('.b8.UC .vh')?.textContent).toBe('Action undone.');
    expect(w.app.runner.idle()).toBe(true);
    expect(shown(w)).toBe('4 3 2 1');
    // The row stands until Gmail's list is read anew: from then on the mail shows as Gmail has it.
    w.sched.advance(120_000);
    expect(shown(w)).toBe('4 2 1');
    expect(cursorAt(w)).toBe('2');
    expect(gaveUp(w)).toEqual([]);
    w.dispose();
  });

  it('mail marked as read without a sign, that left the inbox by another hand at that moment: it is marked by its id, and nobody hears of it', () => {
    // (Gmail has an email it opens as read, whatever it was: that is all it takes.)
    const w = up(box(4), { quirks: { noNotice: 1 } });
    key(w, 'j');
    // Archived somewhere else: Gmail's list in this tab still has the row.
    w.gmail.elsewhere(t(3), { type: 'archive' });
    key(w, 'I', { shiftKey: true });
    w.sched.advance(30_000);
    expect(did(w)).toBe('read on 3');
    expect([shown(w), w.gmail.box.get(t(3))!.unread]).toEqual(['4 2 1', false]);
    expect(gaveUp(w)).toEqual([]);
    expect(w.app.runner.idle()).toBe(true);
    w.dispose();
  });

  it('a change Gmail makes without a sign, to the last row of a page of several, with a Refresh Gmail does not take after it: the mail is looked at by its id, so it is found done, and is unread as it was', () => {
    const w = up(box(6), { page: 3, quirks: { noNotice: 1 } });
    for (const k of ['j', 'j', 'e']) key(w, k);
    w.gmail.quirks = { ...w.gmail.quirks, deaf: 1 };
    w.sched.advance(25_000);
    expect(told(w)).toBe('archive 4');
    expect(gaveUp(w)).toEqual([]);
    w.gmail.quirks = { ...w.gmail.quirks, deaf: 0 };
    w.sched.advance(130_000);
    expect([shown(w), told(w), w.gmail.box.get(t(4))!.unread]).toEqual(['6 5 3 2 1', 'archive 4', true]);
    w.dispose();
  });

  it('z on such a change is told to Gmail all the same: it is not called done on the strength of the row as it was last seen', () => {
    const w = up(box(4), { quirks: { noNotice: 1 } });
    key(w, 'j');
    w.gmail.elsewhere(t(3), { type: 'archive' });
    key(w, 'I', { shiftKey: true });
    // Gmail has said nothing, and the row is gone from its list.
    w.sched.advance(4500);
    expect(shown(w)).toBe('4 2 1');
    expect([key(w, 'z'), w.gmail.box.get(t(3))!.unread]).toEqual([false, false]);
    w.sched.advance(30_000);
    // Gmail did mark it read, and is told to take that back by its id: it is on no page of the inbox any more.
    expect(w.gmail.box.get(t(3))!.unread).toBe(true);
    expect(gaveUp(w)).toEqual([]);
    expect(w.app.runner.idle()).toBe(true);
    w.dispose();
  });

  it.each([0, 20, 50, 100, 200, 300, 500, 700, 1000, 1500, 2500])("z %sms after the key brings the mail back with one press of Gmail's own Undo: before Gmail's notice is up, the Undo is waited for", (ms) => {
    for (let seed = 1; seed <= 6; seed++) {
      const at = `z ${ms}ms after e, seed ${seed}`;
      const w = up(box(4), { seed });
      key(w, 'j');
      key(w, 'e');
      w.sched.advance(ms);
      expect(key(w, 'z'), at).toBe(false);
      expect(shown(w), at).toBe('4 3 2 1');
      expect(cursorAt(w), at).toBe('3');
      w.sched.advance(20_000);
      expect(archived(w), at).toBe('');
      expect(did(w), at).toBe('archive 3, inbox 3');
      expect(shown(w), at).toBe('4 3 2 1');
      // Gmail was told once for each: nothing was tried a second time, and nothing is left to tell the user.
      expect([1, 2].map((id) => w.app.core.commands.get(id)!).map((c) => `${c.state} ${c.tries}`), at).toEqual(['done 1', 'done 1']);
      expect(gaveUp(w), at).toEqual([]);
      expect(w.app.runner.idle(), at).toBe(true);
      w.dispose();
    }
  });

  describe.each([false, true])('z after e on the email that is up (beside our list: %s)', (split) => {
    it.each([0, 50, 150, 300, 600, 1000, 2000])('%sms later: the mail is back in our list, and what is on show stays as e left it', (ms) => {
      for (let seed = 1; seed <= 6; seed++) {
        const at = `${split ? 'beside our list' : 'alone'}, z ${ms}ms after e, seed ${seed}`;
        const w = up(box(4), { seed, split });
        key(w, 'j');
        key(w, 'Enter');
        w.sched.advance(3000);
        key(w, 'e');
        w.sched.advance(ms);
        expect(key(w, 'z'), at).toBe(false);
        expect(shown(w), at).toBe('4 3 2 1');
        // Alone, our list is back, and the cursor goes to the mail that came back. Beside our list the next email is
        // being read, and goes on being read.
        expect([cursorAt(w), num(w.app.core.view.open)], at).toEqual(split ? ['2', '2'] : ['3', '']);
        const seen = stages(w, 20_000);
        if (split) expect([seen.filter((x) => x !== 'read-split' && x !== 'list-split'), seen[seen.length - 1]], at).toEqual([[], 'read-split']);
        else expect(seen, at).toEqual(['list']);
        expect(archived(w), at).toBe('');
        expect(did(w), at).toBe('archive 3, inbox 3');
        expect(shown(w), at).toBe('4 3 2 1');
        expect(num(w.gmail.opened), at).toBe(split ? '2' : '');
        expect([1, 2].map((id) => w.app.core.commands.get(id)!).map((c) => `${c.state} ${c.tries}`), at).toEqual(['done 1', 'done 1']);
        expect(gaveUp(w), at).toEqual([]);
        expect(w.app.runner.idle(), at).toBe(true);
        w.dispose();
      }
    });
  });

  it.each([0, 50, 150, 300, 600])('a burst of e, %sms apart, archives one conversation a press', (gap) => {
    for (let seed = 1; seed <= 6; seed++) {
      const at = `${gap}ms between the presses, seed ${seed}`;
      const w = up(box(6), { seed });
      for (let i = 0; i < 3; i++) {
        expect(key(w, 'e'), at).toBe(false);
        w.sched.advance(gap);
      }
      expect(shown(w), at).toBe('3 2 1');
      expect(cursorAt(w), at).toBe('3');
      w.sched.advance(20_000);
      expect(archived(w), at).toBe('4 5 6');
      expect(shown(w), at).toBe('3 2 1');
      expect(cursorAt(w), at).toBe('3');
      expect(gaveUp(w), at).toEqual([]);
      expect(w.app.runner.idle(), at).toBe(true);
      w.dispose();
    }
  });

  /** What became of every command, in order. */
  const states = (w: AppWorld): string[] => {
    const out: string[] = [];
    for (let id = 1, c = w.app.core.commands.get(id); c; c = w.app.core.commands.get(++id)) out.push(c.state);
    return out;
  };

  it.each([0, 150, 400, 1000, 2500])('z after two e, %sms apart, brings the later mail back and leaves the earlier one archived', (gap) => {
    let undone = 0;
    for (const wait of [0, 50, 300, 1000]) {
      for (let seed = 1; seed <= 4; seed++) {
        const at = `e, ${gap}ms, e, ${wait}ms, z, seed ${seed}`;
        const w = up(box(6), { seed });
        key(w, 'e');
        w.sched.advance(gap);
        key(w, 'e');
        w.sched.advance(wait);
        expect(key(w, 'z'), at).toBe(false);
        expect(shown(w), at).toBe('5 4 3 2 1');
        expect(cursorAt(w), at).toBe('5');
        w.sched.advance(20_000);
        expect(archived(w), at).toBe('6');
        expect(shown(w), at).toBe('5 4 3 2 1');
        expect(cursorAt(w), at).toBe('5');
        // z found the second e still in the queue (Gmail never heard of it), or Gmail made it and took it back.
        const all = states(w);
        if (all.length === 3) undone++;
        expect([all, did(w)], at).toEqual(all.length === 3 ? [['done', 'done', 'done'], 'archive 6, archive 5, inbox 5'] : [['done', 'cancelled'], 'archive 6']);
        expect(gaveUp(w), at).toEqual([]);
        expect(w.app.runner.idle(), at).toBe(true);
        w.dispose();
      }
    }
    expect(undone).toBeGreaterThan(10);
  });

  /** Four e, `gap` ms apart, and `wait` ms. */
  const burst = (seed: number, gap: number, wait: number): AppWorld => {
    const w = up(box(7), { seed });
    for (let i = 0; i < 4; i++) {
      if (i) w.sched.advance(gap);
      key(w, 'e');
    }
    w.sched.advance(wait);
    return w;
  };

  it.each([0, 150, 400])('z after a burst of four e, %sms apart, brings the fourth mail back, and the other three stay archived', (gap) => {
    let undone = 0;
    for (const wait of [0, 300, 1000, 3000, 8000]) {
      for (let seed = 1; seed <= 4; seed++) {
        const at = `four e ${gap}ms apart, ${wait}ms, z, seed ${seed}`;
        const w = burst(seed, gap, wait);
        expect(key(w, 'z'), at).toBe(false);
        expect([shown(w), cursorAt(w)], at).toEqual(['4 3 2 1', '4']);
        w.sched.advance(20_000);
        if (did(w).endsWith('archive 4, inbox 4')) undone++;
        expect([archived(w), shown(w), cursorAt(w)], at).toEqual(['5 6 7', '4 3 2 1', '4']);
        expect(gaveUp(w), at).toEqual([]);
        expect(w.app.runner.idle(), at).toBe(true);
        w.dispose();
      }
    }
    expect(undone).toBeGreaterThan(3);
  });

  // Gmail's own Undo is for the last thing it was told: the change before that goes by the mail's id. (Where the first z
  // found its own e still in the queue, the third is the last Gmail was told.)
  it.each([0, 150, 400])('a second z right after such a z (the four e %sms apart) brings the third mail back too, and touches no other: both stay, unread as they were', (gap) => {
    const ended = { byId: 0, byUndo: 0 };
    for (const wait of [0, 1000, 3000, 8000]) {
      for (let seed = 1; seed <= 4; seed++) {
        const at = `four e ${gap}ms apart, ${wait}ms, z twice, seed ${seed}`;
        const w = burst(seed, gap, wait);
        expect([key(w, 'z'), key(w, 'z')], at).toEqual([false, false]);
        expect([shown(w), cursorAt(w)], at).toEqual(['5 4 3 2 1', '5']);
        w.sched.advance(40_000);
        if (did(w).includes('archive 4')) {
          ended.byId++;
          // (The other way round where the fourth e was still under way: the first z waits for that one, and the second does not.)
          expect(['inbox 4, inbox 5', 'inbox 5, inbox 4'].map((z) => `archive 7, archive 6, archive 5, archive 4, ${z}`), at).toContain(told(w));
        } else ended.byUndo++;
        expect(gaveUp(w), at).toEqual([]);
        expect([archived(w), shown(w)], at).toEqual(['6 7', '5 4 3 2 1']);
        expect([4, 5].map((n) => w.gmail.box.get(t(n))!.unread), at).toEqual([true, true]);
        expect(w.app.runner.idle(), at).toBe(true);
        w.dispose();
      }
    }
    expect(ended.byId).toBeGreaterThan(3);
    expect(ended.byUndo).toBeGreaterThan(2);
  });

  it.each([0, 100, 300, 700, 1500, 3000])('e on the email that is up beside our list, and e again %sms later: one email each, and the one after them comes up', (gap) => {
    for (let seed = 1; seed <= 6; seed++) {
      const at = `${gap}ms between the presses, seed ${seed}`;
      const w = up(box(6), { seed, split: true });
      // (Gmail's notices come as fast as the real one's.)
      w.gmail.noticeMs = [30, 120];
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(key(w, 'e'), at).toBe(false);
      w.sched.advance(gap);
      expect(key(w, 'e'), at).toBe(false);
      expect(shown(w), at).toBe('4 3 2 1');
      expect(cursorAt(w), at).toBe('4');
      w.sched.advance(20_000);
      expect(archived(w), at).toBe('5 6');
      expect(shown(w), at).toBe('4 3 2 1');
      expect(num(w.gmail.opened), at).toBe('4');
      expect(stage(w), at).toBe('read-split');
      expect(gaveUp(w), at).toEqual([]);
      expect(w.app.runner.idle(), at).toBe(true);
      w.dispose();
    }
  });

  // Gmail can only be told of the second e once its notice for the first is up. The email the user is to see next does not wait for that.
  it("and where Gmail's notice for the first e is slow the next email comes up all the same: Gmail hears of the second e in the first quiet moment", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = up(box(6), { seed, split: true });
      w.gmail.noticeMs = [1500, 1800];
      key(w, 'Enter');
      w.sched.advance(3000);
      key(w, 'e');
      w.sched.advance(300);
      key(w, 'e');
      w.sched.advance(20_000);
      expect([shown(w), num(w.gmail.opened), gaveUp(w)], `seed ${seed}`).toEqual(['4 3 2 1', '4', []]);
      expect(archived(w), `seed ${seed}`).toBe('5 6');
      key(w, 'Escape');
      w.sched.advance(20_000);
      expect([archived(w), shown(w), gaveUp(w), w.app.runner.idle()], `seed ${seed}`).toEqual(['5 6', '4 3 2 1', [], true]);
      w.dispose();
    }
  });

  it.each([0, 100, 300, 700, 1500])('e on the email that is up alone, Enter on the next and e again, %sms between them: one email each, and the list is back', (gap) => {
    for (let seed = 1; seed <= 6; seed++) {
      const at = `${gap}ms between the presses, seed ${seed}`;
      const w = up(box(6), { seed });
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(key(w, 'e'), at).toBe(false);
      w.sched.advance(gap);
      key(w, 'Enter');
      w.sched.advance(gap);
      expect(key(w, 'e'), at).toBe(false);
      expect(shown(w), at).toBe('4 3 2 1');
      w.sched.advance(20_000);
      expect(archived(w), at).toBe('5 6');
      expect(shown(w), at).toBe('4 3 2 1');
      expect(cursorAt(w), at).toBe('4');
      expect(num(w.gmail.opened), at).toBe('');
      expect(stage(w), at).toBe('list');
      expect(gaveUp(w), at).toEqual([]);
      expect(w.app.runner.idle(), at).toBe(true);
      w.dispose();
    }
  });

  it("Shift+I marks the cursor's row as read and Shift+U as unread, and a letter with Shift never moves the cursor", () => {
    const w = up(box(3));
    expect(key(w, 'I', { shiftKey: true })).toBe(false);
    expect(ours(w)[0]!.classList.contains('zE')).toBe(false);
    w.sched.advance(3000);
    expect(w.gmail.box.get(t(3))!.unread).toBe(false);
    expect(key(w, 'U', { shiftKey: true })).toBe(false);
    expect(ours(w)[0]!.classList.contains('zE')).toBe(true);
    w.sched.advance(3000);
    expect(w.gmail.box.get(t(3))!.unread).toBe(true);
    expect(did(w)).toBe('read on 3, read off 3');
    // With Caps Lock on the letter comes the other way round.
    expect(key(w, 'i', { shiftKey: true })).toBe(false);
    expect(ours(w)[0]!.classList.contains('zE')).toBe(false);
    for (const k of ['J', 'K', 'O', 'E', 'Z']) expect(key(w, k, { shiftKey: true }), k).toBe(false);
    expect(cursorAt(w)).toBe('3');
    expect(w.app.core.view.open).toBeNull();
    expect(shown(w)).toBe('3 2 1');
    // The one that has nothing to do with a list goes on to Gmail: a new window to write in.
    expect(key(w, 'C', { shiftKey: true })).toBe(true);
    w.dispose();
  });

  it('change mail once, however long the key is held down', () => {
    const w = up(box(5));
    expect(key(w, 'e', { held: 6 })).toBe(false);
    expect(shown(w)).toBe('4 3 2 1');
    w.sched.advance(3000);
    expect(archived(w)).toBe('5');
    key(w, 'e');
    w.sched.advance(3000);
    expect(archived(w)).toBe('4 5');
    // One z, held: one change is taken back.
    expect(key(w, 'z', { held: 6 })).toBe(false);
    expect(shown(w)).toBe('4 3 2 1');
    w.sched.advance(3000);
    expect(archived(w)).toBe('5');
    expect(shown(w)).toBe('4 3 2 1');
    expect(key(w, 'U', { shiftKey: true, held: 3 })).toBe(false);
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 5, archive 4, inbox 4');
    w.dispose();
  });

  it("act on the ticked row rather than the cursor's", () => {
    const w = up(box(4));
    click(w, ours(w)[2]!.querySelector('.oZ-jc')!);
    expect(cursorAt(w)).toBe('4');
    key(w, 'e');
    expect(shown(w)).toBe('4 3 1');
    expect(cursorAt(w)).toBe('4');
    expect(w.app.core.view.picked).toEqual([]);
    w.sched.advance(3000);
    expect(archived(w)).toBe('2');
    w.dispose();
  });

  it('do nothing with the keys in the panel and the whole inbox on screen: only z takes a change back there', () => {
    const w = up(box(3));
    key(w, 'e');
    w.sched.advance(3000);
    key(w, 'ArrowLeft');
    expect(w.app.core.view.zone).toBe('panel');
    for (const k of ['e', 'd', '#', 's']) expect(key(w, k), k).toBe(false);
    expect(key(w, 'I', { shiftKey: true })).toBe(false);
    expect(key(w, 'U', { shiftKey: true })).toBe(false);
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 3');
    expect(key(w, 'z')).toBe(false);
    w.sched.advance(3000);
    expect(archived(w)).toBe('');
    expect(shown(w)).toBe('3 2 1');
    expect(w.app.core.view.zone).toBe('panel');
    w.dispose();
  });

  it('with an email up alone: e archives it and the list is back at once, the cursor on the row below, and Gmail never hears the key', () => {
    const w = up(box(4));
    key(w, 'j');
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    expect(key(w, 'e')).toBe(false);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('4 2 1');
    expect(cursorAt(w)).toBe('2');
    expect(w.app.core.view.open).toBeNull();
    // Nothing else comes on show while Gmail does it and leaves its reader.
    expect(stages(w, 4000)).toEqual(['list']);
    expect(archived(w)).toBe('3');
    expect(w.gmail.opened).toBeNull();
    expect(w.app.runner.idle()).toBe(true);
    // z brings it back to the list, not up again.
    key(w, 'z');
    expect(shown(w)).toBe('4 3 2 1');
    expect(cursorAt(w)).toBe('3');
    expect(stages(w, 4000)).toEqual(['list']);
    expect(archived(w)).toBe('');
    w.dispose();
  });

  it('with our list beside the email: e archives it and the next one comes up, and our list keeps its shape and the panel its fold meanwhile', () => {
    // (With the whole width for our list while no email is up, as it is unless the user set it otherwise, and with the empty pane kept.)
    for (const hideEmptyPane of [true, false]) {
      const say = hideEmptyPane ? 'no empty pane' : 'the empty pane kept';
      const w = up(box(4), { split: true, prefs: { hideEmptyPane } });
      const sight = (): string => `${stage(w)} ${narrow(w) ? 'narrow' : 'on one line'} ${side(w)}`;
      key(w, 'j');
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(sight(), say).toBe('read-split narrow rail');
      expect(key(w, 'e'), say).toBe(false);
      expect(shown(w), say).toBe('4 2 1');
      expect(cursorAt(w), say).toBe('2');
      expect(w.app.core.view.open, say).toBe(t(2));
      // Gmail leaves its reader by itself when the email in it is archived, and the next one takes a moment. A picture
      // of the archived one stands beside our list until then (reading.test.ts): nothing gives way in between.
      const seen: string[] = [];
      for (let ms = 0; ms <= 4000; ms += 10) {
        if (seen[seen.length - 1] !== sight()) seen.push(sight());
        w.sched.advance(10);
      }
      expect(seen, say).toEqual(['read-split narrow rail']);
      expect(w.gmail.opened, say).toBe(t(2));
      expect(archived(w), say).toBe('3');
      expect(w.app.runner.idle(), say).toBe(true);
      // Closed, the panel is wide again, and our list has the whole width where no empty pane is kept.
      key(w, 'Escape');
      expect(sight(), say).toBe(hideEmptyPane ? 'list on one line wide' : 'list-split narrow wide');
      // An email asked for from there comes up as ever: nothing folds or changes its shape before it is up.
      // (One that was closed a moment ago is there at once: reopen.test.ts.)
      w.sched.advance(3000);
      key(w, 'Enter');
      expect(sight(), say).toBe(hideEmptyPane ? 'list on one line wide' : 'list-split narrow wide');
      w.sched.advance(3000);
      expect(sight(), say).toBe('read-split narrow rail');
      w.dispose();
    }
  });

  it("does not keep the place between two emails for a view of Gmail's own: the panel has its width back when the user goes elsewhere at that moment", () => {
    const w = up(box(4), { split: true });
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'e');
    // Gmail has left its reader, and the next email is not up yet: a picture of the one before stands there.
    for (let ms = 0; ms < 4000 && w.gmail.opened !== null; ms += 10) w.sched.advance(10);
    expect([stage(w), side(w), w.gmail.opened]).toEqual(['read-split', 'rail', null]);
    w.gmail.visit('sent');
    w.sched.advance(3000);
    expect([stage(w), side(w)]).toEqual(['native', 'wide']);
    w.dispose();
  });

  it('with our list beside the email and the last row archived: the one above comes up; with nothing left of the bundle the next bundle is on screen and no email is up', () => {
    const w = up([m(3, { labels: ['A'] }), m(2, { labels: ['A'] }), m(1)], { split: true });
    click(w, bundleRow(w, 'label:A'));
    key(w, 'j');
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    key(w, 'e');
    expect(w.app.core.view.open).toBe(t(3));
    w.sched.advance(4000);
    expect([stage(w), w.gmail.opened]).toEqual(['read-split', t(3)]);
    key(w, 'e');
    expect(w.app.core.view.open).toBeNull();
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('1');
    expect(stages(w, 4000)).toEqual(['list']);
    expect(archived(w)).toBe('2 3');
    expect(w.gmail.opened).toBeNull();
    w.dispose();
  });

  it('Shift+U on the email being read closes it and marks it unread, in either layout', () => {
    for (const split of [false, true]) {
      const w = up(box(3), { split });
      key(w, 'Enter');
      // (Gmail marks the email it shows as read by itself, at once or some seconds later.)
      w.sched.advance(6000);
      expect(w.gmail.box.get(t(3))!.unread, String(split)).toBe(false);
      expect(key(w, 'U', { shiftKey: true }), String(split)).toBe(false);
      expect(w.app.core.view.open, String(split)).toBeNull();
      expect(stage(w), String(split)).toBe('list');
      expect(ours(w)[0]!.classList.contains('zE'), String(split)).toBe(true);
      expect(stages(w, 4000), String(split)).toEqual(['list']);
      expect(w.gmail.box.get(t(3))!.unread, String(split)).toBe(true);
      expect(w.gmail.opened, String(split)).toBeNull();
      expect(cursorAt(w), String(split)).toBe('3');
      w.dispose();
    }
  });

  it("Shift+U on the email that is up, Enter on it again, and Gmail's own Back before Gmail has left it by itself: that cannot be told from Gmail leaving it, so the email comes up again, and Back then ends the reading", () => {
    for (const ms of [0, 30, 60, 90]) {
      for (let seed = 1; seed <= 4; seed++) {
        const at = `Back after ${ms}ms, seed ${seed}`;
        const w = up(box(4), { seed });
        key(w, 'Enter');
        w.sched.advance(3000);
        key(w, 'U', { shiftKey: true });
        key(w, 'Enter');
        w.sched.advance(ms);
        w.gmail.back();
        w.sched.advance(5000);
        expect([num(w.app.core.view.open), num(w.gmail.opened), stage(w)], at).toEqual(['4', '4', 'read']);
        w.gmail.back();
        w.sched.advance(5000);
        expect([w.app.core.view.open, stage(w), w.app.runner.idle()], at).toEqual([null, 'list', true]);
        w.dispose();
      }
    }
  });

  it('e on an email that is still coming up archives that very email, whatever Gmail has up at that moment', () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    // On to the next one, and e before it is up: Gmail still shows the one before.
    key(w, 'j');
    expect(w.gmail.opened).toBe(t(4));
    expect(key(w, 'e')).toBe(false);
    expect(w.app.core.view.open).toBeNull();
    expect(shown(w)).toBe('4 2 1');
    expect(cursorAt(w)).toBe('2');
    w.sched.advance(6000);
    expect(archived(w)).toBe('3');
    expect(stage(w)).toBe('list');
    expect(w.gmail.opened).toBeNull();
    expect(w.app.runner.idle()).toBe(true);
    w.dispose();
  });

  it("z with nothing of ours to take back stops at our list, and is Gmail's with an email up: its own Undo is for what was done with its own controls", () => {
    const w = up(box(3));
    expect(key(w, 'z')).toBe(false);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(key(w, 'z')).toBe(true);
    // Held down, it stays whose it was when it went down.
    expect(key(w, 'z', { held: 3 })).toBe(true);
    w.dispose();
  });
});

describe('the keys that delete', () => {
  /** The conversations in Gmail's Trash, by their numbers. */
  const deleted = (w: AppWorld): string => [...w.gmail.box.values()].filter((f) => f.trash).map((f) => num(f.id)).sort().join(' ');
  /** What Gmail's own notice says. */
  const says = (w: AppWorld): string | null => doc(w).querySelector('.b8.UC .vh .bAq')?.textContent ?? null;
  const press = (w: AppWorld, k: 'd' | '#', more: { held?: number } = {}): boolean => key(w, k, k === '#' ? { code: 'Digit3', shiftKey: true, ...more } : more);

  it.each(['d', '#'] as const)("%s deletes the cursor's row as e archives it, once however long it is held, and z brings it back by Gmail's own Undo", (k) => {
    const w = up(box(4));
    key(w, 'j');
    expect(press(w, k, { held: 4 })).toBe(false);
    expect([shown(w), cursorAt(w)]).toEqual(['4 2 1', '2']);
    w.sched.advance(3000);
    expect([did(w), deleted(w), says(w)]).toEqual(['trash 3', '3', 'Conversation moved to Trash.']);
    expect([shown(w), cursorAt(w), w.app.runner.idle()]).toEqual(['4 2 1', '2', true]);
    expect(key(w, 'z')).toBe(false);
    expect([shown(w), cursorAt(w)]).toEqual(['4 3 2 1', '3']);
    w.sched.advance(3000);
    expect([did(w), deleted(w), says(w)]).toEqual(['trash 3, inbox 3', '', 'Action undone.']);
    expect([gaveUp(w), w.app.runner.idle()]).toEqual([[], true]);
    w.dispose();
  });

  it.each(['d', '#'] as const)("%s deletes the ticked rows rather than the cursor's, in one go, and one z brings all of them back", (k) => {
    for (const ms of [0, 100, 1000, 3000]) {
      const at = `z after ${ms}ms`;
      const w = up(box(6));
      for (const n of ['j', 'x', 'j', 'x', 'j', 'j', 'x', 'k']) key(w, n);
      expect(press(w, k), at).toBe(false);
      expect([shown(w), w.app.core.view.picked], at).toEqual(['6 3 1', []]);
      w.sched.advance(ms);
      key(w, 'z');
      expect(shown(w), at).toBe('6 5 4 3 2 1');
      w.sched.advance(20_000);
      expect([did(w), deleted(w), w.gmail.ticks(), gaveUp(w)], at).toEqual(['trash 5 4 2, inbox 5 4 2', '', [], []]);
      w.dispose();
    }
  });

  it.each(['d', '#'] as const)('%s with an email up deletes that email and never reaches Gmail: the list is back, or the next email comes up beside it', (k) => {
    for (const split of [false, true]) {
      const at = split ? 'split' : 'full';
      const w = up(box(4), { split });
      key(w, 'j');
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w), at).toBe(split ? 'read-split' : 'read');
      expect(press(w, k), at).toBe(false);
      expect([shown(w), cursorAt(w), num(w.app.core.view.open)], at).toEqual(['4 2 1', '2', split ? '2' : '']);
      expect(stages(w, 5000), at).toEqual([split ? 'read-split' : 'list']);
      expect([did(w), deleted(w), num(w.gmail.opened)], at).toEqual(['trash 3', '3', split ? '2' : '']);
      expect(w.app.runner.idle(), at).toBe(true);
      w.dispose();
    }
  });

  it.each(['d', '#'] as const)('%s never reaches Gmail while an email is still coming up, or the one before is still on show: it deletes the one asked for', (k) => {
    for (const split of [false, true]) {
      const at = split ? 'split' : 'full';
      const w = up(box(4), { split });
      key(w, 'Enter');
      expect(press(w, k), at).toBe(false);
      w.sched.advance(8000);
      // (Nobody has seen it: it is as unread as it was. With the next one up that waits.)
      expect(did(w), at).toBe(split ? 'trash 4' : 'trash 4, read off 4');
      if (!split) key(w, 'Enter');
      w.sched.advance(3000);
      expect(w.gmail.opened, at).toBe(t(3));
      // On to the next one: Gmail still shows the one before.
      key(w, 'j');
      expect(w.gmail.opened, at).toBe(t(3));
      expect(press(w, k), at).toBe(false);
      w.sched.advance(8000);
      expect([did(w).replace(/, read off [42]/g, ''), deleted(w)], at).toEqual(['trash 4, trash 2', '2 4']);
      w.dispose();
    }
  });

  it('do nothing with the keys in the panel and the whole inbox on screen, and Gmail does not get them either', () => {
    const w = up(box(3));
    key(w, 'ArrowLeft');
    for (const k of ['d', '#'] as const) expect(press(w, k), k).toBe(false);
    expect(key(w, 'D', { shiftKey: true })).toBe(false);
    w.sched.advance(3000);
    expect([did(w), shown(w), w.app.core.view.zone]).toEqual(['', '3 2 1', 'panel']);
    w.dispose();
  });

  it("with Shift e and d do nothing, and with an email up Gmail never gets them: with Caps Lock on they come as small letters, and Gmail would take them for the keys without Shift", () => {
    const w = up(box(3));
    for (const up of [false, true]) {
      if (up) {
        key(w, 'Enter');
        w.sched.advance(3000);
      }
      for (const k of ['e', 'E', 'd', 'D']) expect(key(w, k, { shiftKey: true }), `${k}, ${stage(w)}`).toBe(false);
      w.sched.advance(3000);
      expect([did(w), shown(w)]).toEqual(['', '3 2 1']);
    }
    // Caps Lock alone is no Shift.
    expect(key(w, 'D')).toBe(false);
    w.sched.advance(3000);
    expect(did(w)).toBe('trash 3');
    w.dispose();
  });

  it("turned off, d is Gmail's own again, in our list too (a new message in a tab of its own), and # is Gmail's with an email up and stops at our list", () => {
    const w = up(box(3), { prefs: { keysOff: ['deleteRow'] } });
    expect([press(w, 'd'), press(w, '#')]).toEqual([true, false]);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([press(w, 'd'), press(w, '#')]).toEqual([true, true]);
    w.sched.advance(3000);
    expect([did(w), shown(w)]).toEqual(['', '3 2 1']);
    w.dispose();
  });

  it('say so when Gmail does not do it: the row is back, and the notice names the change', () => {
    const w = up(box(3), { quirks: { dropped: 1 } });
    key(w, 'd');
    expect(shown(w)).toBe('2 1');
    w.sched.advance(12_000);
    expect(shown(w)).toBe('3 2 1');
    expect(w.told.map((n) => n.words)).toEqual(["Couldn't delete the conversation."]);
    w.dispose();
  });
});

describe('the key that stars', () => {
  const STARRED = { starred: true };
  /** The rows of ours that show a star, top to bottom, by their numbers. */
  const stars = (w: AppWorld): string => ours(w).filter((r) => !r.querySelector('td.apU .T-KT')!.classList.contains('aXw')).map((r) => num(r.getAttribute(ROW))).join(' ');
  /** The conversations that have a star in Gmail, newest first. */
  const inGmail = (w: AppWorld): string => w.gmail.order.filter((id) => w.gmail.box.get(id)!.starred).map(num).join(' ');
  const ticked = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('x7')).map((r) => num(r.getAttribute(ROW))).join(' ');

  it("s puts a star on the cursor's row, once however long it is held, and takes it off again: our row shows it at once, Gmail's a moment later", () => {
    const w = up(box(4));
    key(w, 'j');
    expect(key(w, 's', { held: 4 })).toBe(false);
    expect([stars(w), inGmail(w), cursorAt(w)]).toEqual(['3', '', '3']);
    w.sched.advance(3000);
    expect([stars(w), inGmail(w), did(w), w.app.runner.idle()]).toEqual(['3', '3', 'star on 3', true]);
    // (By the letter on the key, whichever language is being typed.)
    expect(key(w, 'ㄴ', { code: 'KeyS' })).toBe(false);
    expect([stars(w), inGmail(w), cursorAt(w)]).toEqual(['', '3', '3']);
    w.sched.advance(3000);
    expect([stars(w), inGmail(w), did(w), gaveUp(w)]).toEqual(['', '', 'star on 3, star off 3', []]);
    expect([shown(w), stage(w), w.gmail.ticks(), w.gmail.outOfSight]).toEqual(['4 3 2 1', 'list', [], []]);
    w.dispose();
  });

  it('s is about the ticked rows: a star for all of them while one has none, and none for any of them when each has one', () => {
    const w = up([m(5), m(4, STARRED), m(3), m(2), m(1)]);
    const three = (): void => {
      for (const n of [5, 4, 3]) click(w, ours(w).find((r) => r.getAttribute(ROW) === t(n))!.querySelector('.oZ-jc')!);
    };
    three();
    expect(ticked(w)).toBe('5 4 3');
    expect(key(w, 's')).toBe(false);
    expect([stars(w), ticked(w)]).toEqual(['5 4 3', '']);
    w.sched.advance(3000);
    // (The one that had a star is not clicked: that would take it off.)
    expect([inGmail(w), did(w)]).toEqual(['5 4 3', 'star on 5, star on 3']);
    three();
    key(w, 's');
    expect(stars(w)).toBe('');
    w.sched.advance(5000);
    expect([inGmail(w), w.gmail.ticks(), gaveUp(w), w.app.runner.idle()]).toEqual(['', [], [], true]);
    w.dispose();
  });

  it('z takes it back, however soon: the star is off again, or on again', () => {
    for (const had of [false, true]) {
      for (const ms of [0, 50, 300, 1000, 5000]) {
        const at = `${had ? 'off' : 'on'}, z after ${ms}ms`;
        const w = up(box(3).map((f) => ({ ...f, starred: had })));
        key(w, 's');
        expect(stars(w), at).toBe(had ? '2 1' : '3');
        w.sched.advance(ms);
        expect(key(w, 'z'), at).toBe(false);
        expect(stars(w), at).toBe(had ? '3 2 1' : '');
        w.sched.advance(10_000);
        expect([stars(w), inGmail(w), gaveUp(w), w.app.runner.idle()], at).toEqual([had ? '3 2 1' : '', had ? '3 2 1' : '', [], true]);
        w.dispose();
      }
    }
  });

  it('s with an email up is about that email and never reaches Gmail, whose own keys may be on: the row shows it at once, and Gmail has it while the email is still up', () => {
    for (const split of [false, true]) {
      const at = split ? 'split' : 'full';
      const w = up(box(4), { split }, true);
      key(w, 'j');
      key(w, 'Enter');
      // Also while the email is still coming up.
      expect([key(w, 's'), stars(w)], at).toEqual([false, '3']);
      w.sched.advance(3000);
      expect([stage(w), num(w.gmail.opened)], at).toEqual([split ? 'read-split' : 'read', '3']);
      expect([key(w, 's'), stars(w)], at).toEqual([false, '']);
      expect([key(w, 's'), stars(w), num(w.app.core.view.open)], at).toEqual([false, '3', '3']);
      w.sched.advance(3000);
      expect([did(w), num(w.gmail.opened), gaveUp(w)], at).toEqual(['star on 3, star off 3, star on 3', '3', []]);
      key(w, 'u');
      w.sched.advance(5000);
      expect([did(w), inGmail(w), stars(w), w.gmail.outOfSight, gaveUp(w), w.app.runner.idle()], at).toEqual(['star on 3, star off 3, star on 3', '3', '3', [], [], true]);
      w.dispose();
    }
  });

  it("the key the engine presses for Gmail, to take off a star that a click would not, is not one of the user's: our own keys let it pass, and it is about the row it is meant for", () => {
    const w = up(box(4).map((f) => ({ ...f, ...STARRED, star: 'blue-star' })), {}, true);
    w.gmail.kinds = 4;
    key(w, 'j');
    key(w, 's');
    expect(stars(w)).toBe('4 2 1');
    w.sched.advance(5000);
    // (Had it been taken for the user's, the star would be on again, or off the row the cursor went to since.)
    expect([did(w), inGmail(w), stars(w), gaveUp(w), w.app.runner.idle()]).toEqual(['star off 3', '4 2 1', '4 2 1', [], true]);
    w.dispose();
  });

  it("a user who still holds s down as the engine presses that key for Gmail does not take it from it: Gmail hears all of the engine's key, and nothing of the user's", () => {
    const w = up(box(3).map((f) => ({ ...f, ...STARRED, star: 'blue-star' })), {}, true);
    w.gmail.kinds = 4;
    // (A Gmail on which each press brings the next kind: so there is more than one key of the engine's to hear.)
    w.gmail.sKey = 'round';
    const heard: string[] = [];
    for (const type of ['keydown', 'keypress', 'keyup']) doc(w).body.addEventListener(type, () => heard.push(type));
    const user = (type: string, repeat = false): void => {
      doc(w).body.dispatchEvent(new (doc(w).defaultView!.KeyboardEvent)(type, { key: 's', code: 'KeyS', repeat, bubbles: true, cancelable: true }) as unknown as Event);
    };
    user('keydown');
    user('keypress');
    for (let i = 0; i < 20; i++) {
      w.sched.advance(30);
      user('keydown', true);
      user('keypress', true);
    }
    user('keyup');
    w.sched.advance(3000);
    // (Three times: of four kinds the blue star is the second.)
    const whole = ['keydown', 'keypress', 'keyup'];
    expect([heard, did(w), inGmail(w), stars(w)]).toEqual([[...whole, ...whole, ...whole], 'star off 3', '2 1', '2 1']);
    w.dispose();
  });

  it('say so when Gmail does not do it: the star is as it was, and the notice names the change', () => {
    for (const had of [false, true]) {
      const w = up(box(3).map((f) => ({ ...f, starred: had })), { quirks: { dropped: 1 } });
      key(w, 's');
      expect(stars(w)).toBe(had ? '2 1' : '3');
      w.sched.advance(12_000);
      expect(stars(w)).toBe(had ? '3 2 1' : '');
      expect(w.told.map((n) => n.words)).toEqual([had ? "Couldn't unstar the conversation." : "Couldn't star the conversation."]);
      w.dispose();
    }
  });

  it('where Gmail has several kinds of star and its keys are off, a star of any kind comes off, and nothing is said', () => {
    for (const sKey of ['soon', 'round'] as const) {
      const w = up(box(3).map((f) => ({ ...f, ...STARRED })));
      Object.assign(w.gmail, { kinds: 3, sKey });
      const star = (): Element => ours(w)[0]!.querySelector('td.apU .T-KT')!;
      key(w, 's');
      expect([star().className, star().getAttribute('aria-label')]).toEqual(['aXw T-KT', 'Not starred']);
      w.sched.advance(12_000);
      expect([w.gmail.box.get(t(3))!.starred, star().className, star().getAttribute('aria-label'), w.told], sKey).toEqual([false, 'aXw T-KT', 'Not starred', []]);
      w.dispose();
    }
  });

  it('where nothing in Gmail takes the star off, and its clicks only bring another kind, our row shows the one Gmail has, and the notice says so', () => {
    const w = up(box(3).map((f) => ({ ...f, ...STARRED })));
    w.gmail.kinds = 3;
    // (Round and round for ever, however long the star was left alone, and no "Remove star" under More.)
    Object.defineProperty(w.gmail, 'sKey', { get: () => 'ring' });
    Object.assign(w.gmail, { starAt: Object.assign(new Map(), { get: () => Infinity }), starsByMenu: () => {} });
    const star = (): Element => ours(w)[0]!.querySelector('td.apU .T-KT')!;
    key(w, 's');
    w.sched.advance(60_000);
    const { starred, star: kind } = w.gmail.box.get(t(3))!;
    expect([starred, star().className, star().getAttribute('aria-label')]).toEqual([true, !kind ? 'T-KT T-KT-Jp' : kind === 'red-bang' ? 'T-KT xg' : `T-KT fake-${kind}`, kind ? `Starred with "${kind}"` : 'Starred']);
    expect(w.told.map((n) => n.words)).toEqual(["Couldn't unstar the conversation."]);
    w.dispose();
  });

  it('does nothing with the keys in the panel, nor with Shift, and Gmail does not get them either', () => {
    const w = up(box(3));
    expect(key(w, 'S', { shiftKey: true })).toBe(false);
    key(w, 'ArrowLeft');
    expect(key(w, 's')).toBe(false);
    w.sched.advance(3000);
    expect([did(w), stars(w), w.app.core.view.zone]).toEqual(['', '', 'panel']);
    w.dispose();
  });
});

describe('a key the user turned off', () => {
  it("does nothing in our list, and Gmail does not get it: what it did there would be done to a row nobody sees", () => {
    const w = up(box(4), { prefs: { keysOff: ['archiveRow'] } });
    expect(key(w, 'e')).toBe(false);
    w.sched.advance(5_000);
    expect(shown(w)).toBe('4 3 2 1');
    expect(w.gmail.box.get(t(4))!.inbox).toBe(true);
    // Ticked rows are not changed by it either, and every other key does what it did.
    key(w, 'x');
    expect(key(w, 'e')).toBe(false);
    w.sched.advance(5_000);
    expect(shown(w)).toBe('4 3 2 1');
    expect(key(w, 'I', { shiftKey: true })).toBe(false);
    w.sched.advance(5_000);
    expect(w.gmail.box.get(t(4))!.unread).toBe(false);
    w.dispose();
  });

  it("is Gmail's own while an email is up", () => {
    for (const split of [true, false]) {
      const w = up(box(4), { split, prefs: { keysOff: ['archiveRow'] } });
      key(w, 'Enter');
      w.sched.advance(5_000);
      expect(key(w, 'e')).toBe(true);
      expect(key(w, 'j')).toBe(false);
      w.dispose();
    }
  });

  it('is back the moment the user turns it on again, on the options page or in another tab', () => {
    const w = up(box(4), { prefs: { keysOff: ['archiveRow'] } });
    key(w, 'e');
    expect(shown(w)).toBe('4 3 2 1');
    w.kept.setPrefs({ keysOff: [] });
    w.sched.advance(10);
    key(w, 'e');
    expect(shown(w)).toBe('3 2 1');
    w.kept.setPrefs({ keysOff: ['archiveRow'] });
    w.sched.advance(10);
    key(w, 'e');
    expect(shown(w)).toBe('3 2 1');
    w.dispose();
  });
});

describe('ticked rows', () => {
  /** The rows of ours that show a tick, by their numbers. */
  const ticked = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('x7') && r.querySelector('.oZ-jc')!.getAttribute('aria-checked') === 'true').map((r) => num(r.getAttribute(ROW))).join(' ');
  const unread = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('zE')).map((r) => num(r.getAttribute(ROW))).join(' ');
  const commands = (w: AppWorld, n: number): string => Array.from({ length: n }, (_, i) => w.app.core.commands.get(i + 1)!).map((c) => `${c.state} ${c.tries}`).join(', ');

  it("x ticks the cursor's row and unticks it again: the cursor stays, and neither Gmail nor its own rows hear of it", () => {
    const w = up(box(4));
    key(w, 'j');
    expect(key(w, 'x')).toBe(false);
    expect([ticked(w), cursorAt(w)]).toEqual(['3', '3']);
    key(w, 'j');
    // (By the letter on the key, whichever language is being typed.)
    expect(key(w, 'ㅌ', { code: 'KeyX' })).toBe(false);
    expect([ticked(w), cursorAt(w)]).toEqual(['3 2', '2']);
    expect(key(w, 'x')).toBe(false);
    expect(ticked(w)).toBe('3');
    w.sched.advance(3000);
    expect([ticked(w), did(w), w.gmail.ticks()]).toEqual(['3', '', []]);
    w.dispose();
  });

  it('x held down ticks once', () => {
    for (const held of [1, 2, 5]) {
      const w = up(box(3));
      expect(key(w, 'x', { held })).toBe(false);
      expect(ticked(w), String(held)).toBe('3');
      w.dispose();
    }
  });

  it("Esc leaves the ticks as they are, and so does Shift+X", () => {
    const w = up(box(3));
    key(w, 'x');
    expect(key(w, 'Escape')).toBe(false);
    expect(key(w, 'X', { shiftKey: true })).toBe(false);
    expect(ticked(w)).toBe('3');
    w.dispose();
  });

  it('x ticks nothing with the keys in the panel or an email up alone, where no row is in sight for it, and Gmail does not get it', () => {
    const w = up(box(3));
    key(w, 'ArrowLeft');
    expect(key(w, 'x')).toBe(false);
    expect(w.app.core.view.picked).toEqual([]);
    expect(w.app.core.view.zone).toBe('panel');
    key(w, 'ArrowRight');
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    expect(key(w, 'x')).toBe(false);
    expect(w.app.core.view.picked).toEqual([]);
    // On the way to the next email too.
    key(w, 'j');
    expect(stage(w)).toBe('read');
    expect(key(w, 'x')).toBe(false);
    expect(w.app.core.view.picked).toEqual([]);
    w.dispose();
  });

  it('x ticks the row of the email that is up beside our list, or still coming up', () => {
    for (const split of [false, true]) {
      const w = up(box(3), { split });
      key(w, 'Enter');
      expect(key(w, 'x'), String(split)).toBe(false);
      expect(ticked(w), String(split)).toBe('3');
      expect(w.app.core.view.open, String(split)).toBe(t(3));
      if (split) {
        w.sched.advance(3000);
        expect(stage(w)).toBe('read-split');
        expect(key(w, 'x')).toBe(false);
        expect(ticked(w)).toBe('');
      }
      w.dispose();
    }
  });

  it("go when an email is opened, with Enter or a click on a row: e then archives that email alone", () => {
    for (const split of [false, true]) {
      for (const how of ['Enter', 'click', 'click with an email up']) {
        const at = `${how}, ${split ? 'split' : 'full'}`;
        if (how === 'click with an email up' && !split) continue;
        const w = up(box(5), { split });
        if (how === 'click with an email up') {
          key(w, 'Enter');
          w.sched.advance(3000);
        }
        for (const k of ['x', 'j', 'x', 'j']) key(w, k);
        expect(ticked(w), at).toBe('5 4');
        if (how === 'Enter') key(w, 'Enter');
        else click(w, ours(w)[2]!.querySelector('.bog')!);
        expect([w.app.core.view.open, ticked(w)], at).toEqual([t(3), '']);
        w.sched.advance(3000);
        expect(key(w, 'e'), at).toBe(false);
        w.sched.advance(8000);
        expect([did(w), shown(w)], at).toEqual(['archive 3', '5 4 2 1']);
        w.dispose();
      }
    }
  });

  it("ticked with an email up beside our list stay so on the way to the next email, and e then changes them alone: Gmail is told in a quiet moment, and nothing of its kept list is pressed before", () => {
    const w = up(box(6), { split: true });
    key(w, 'Enter');
    w.sched.advance(3000);
    for (const k of ['j', 'x', 'j', 'x', 'j']) key(w, k);
    expect([ticked(w), w.app.core.view.open]).toEqual(['5 4', t(3)]);
    w.sched.advance(3000);
    expect([stage(w), ticked(w)]).toEqual(['read-split', '5 4']);
    key(w, 'e');
    expect([shown(w), ticked(w), w.app.core.view.open]).toEqual(['6 3 2 1', '', t(3)]);
    w.sched.advance(1000);
    expect([did(w), w.gmail.opened, stage(w)]).toEqual(['', t(3), 'read-split']);
    w.sched.advance(3000);
    expect([did(w), w.gmail.opened, stage(w)]).toEqual(['archive 5 4', t(3), 'read-split']);
    key(w, 'Escape');
    w.sched.advance(8000);
    expect([did(w), shown(w), w.gmail.ticks(), w.gmail.outOfSight]).toEqual(['archive 5 4', '6 3 2 1', [], []]);
    w.dispose();
  });

  it("x is Gmail's in its own views, while something is typed, and with Ctrl", () => {
    const w = up(box(3));
    const input = doc(w).createElement('input');
    doc(w).body.append(input);
    expect(key(w, 'x', { on: input })).toBe(true);
    expect(key(w, 'x', { ctrlKey: true })).toBe(true);
    w.gmail.visit('sent');
    w.sched.advance(1000);
    expect(key(w, 'x')).toBe(true);
    expect(w.app.core.view.picked).toEqual([]);
    w.dispose();
  });

  it.each([0, 100, 200, 300, 600, 1000, 2000])('e archives all of them in one go, and z %sms after it brings all of them back with one Undo, ticked as before the key and with the cursor where it was', (ms) => {
    for (let seed = 1; seed <= 4; seed++) {
      const at = `z ${ms}ms after e, seed ${seed}`;
      const w = up(box(5), { seed });
      key(w, 'j');
      key(w, 'x');
      key(w, 'j');
      key(w, 'x');
      expect(key(w, 'e'), at).toBe(false);
      // The cursor's row is gone too: the cursor is on the one below.
      expect([shown(w), cursorAt(w), ticked(w)], at).toEqual(['5 2 1', '2', '']);
      w.sched.advance(ms);
      expect(key(w, 'z'), at).toBe(false);
      expect([shown(w), cursorAt(w), ticked(w)], at).toEqual(['5 4 3 2 1', '3', '4 3']);
      w.sched.advance(20_000);
      expect([did(w), archived(w)], at).toEqual(['archive 4 3, inbox 4 3', '']);
      expect([shown(w), ticked(w), w.gmail.ticks()], at).toEqual(['5 4 3 2 1', '4 3', []]);
      expect(commands(w, 2), at).toBe('done 1, done 1');
      expect(gaveUp(w), at).toEqual([]);
      expect(w.app.runner.idle(), at).toBe(true);
      w.dispose();
    }
  });

  it.each([true, false])('Shift+I (true) or Shift+U (false), here %s, marks all of them, the ticks are used up, the cursor stays, and z takes the whole change back, with the ticks', (on) => {
    for (const ms of [0, 100, 300, 1000, 2500]) {
      for (let seed = 1; seed <= 4; seed++) {
        const at = `${on ? 'Shift+I' : 'Shift+U'}, z after ${ms}ms, seed ${seed}`;
        const w = up(box(4).map((f) => ({ ...f, unread: on })), { seed });
        for (const k of ['x', 'j', 'j', 'x', 'j']) key(w, k);
        expect([ticked(w), cursorAt(w)], at).toEqual(['4 2', '1']);
        expect(key(w, on ? 'I' : 'U', { shiftKey: true }), at).toBe(false);
        expect([unread(w), ticked(w), cursorAt(w)], at).toEqual([on ? '3 1' : '4 2', '', '1']);
        w.sched.advance(ms);
        key(w, 'z');
        expect([unread(w), ticked(w), cursorAt(w)], at).toEqual([on ? '4 3 2 1' : '', '4 2', '1']);
        w.sched.advance(20_000);
        expect(did(w), at).toBe(on ? 'read on 4 2, read off 4 2' : 'read off 4 2, read on 4 2');
        expect([unread(w), w.gmail.ticks()], at).toEqual([on ? '4 3 2 1' : '', []]);
        expect(commands(w, 2), at).toBe('done 1, done 1');
        expect(w.app.runner.idle(), at).toBe(true);
        w.dispose();
      }
    }
  });

  it('are changed only where the change changes something: Shift+U on a read and an unread one marks the read one', () => {
    const w = up([m(3), m(2, { unread: false }), m(1)]);
    for (const k of ['x', 'j', 'x']) key(w, k);
    key(w, 'U', { shiftKey: true });
    expect([unread(w), ticked(w)]).toEqual(['3 2 1', '']);
    w.sched.advance(5000);
    expect(did(w)).toBe('read off 2');
    w.dispose();
  });

  it('of which one left the inbox by another hand, with no sign from Gmail for the change: that one is marked by its id, and all of them are as asked', () => {
    const w = up(box(4), { quirks: { noNotice: 1 } });
    for (const k of ['j', 'x', 'j', 'x']) key(w, k);
    w.gmail.elsewhere(t(3), { type: 'archive' });
    key(w, 'I', { shiftKey: true });
    w.sched.advance(40_000);
    expect(did(w)).toBe('read on 3 2');
    expect([shown(w), unread(w)]).toEqual(['4 2 1', '4 1']);
    expect(gaveUp(w)).toEqual([]);
    expect([w.app.runner.idle(), w.gmail.ticks(), w.gmail.box.get(t(3))!.unread]).toEqual([true, [], false]);
    w.dispose();
  });

  it('that Gmail does not take the first press for are changed on the second try', () => {
    const w = up(box(4));
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
    for (const k of ['x', 'j', 'x', 'e']) key(w, k);
    w.sched.advance(1000);
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
    expect(shown(w)).toBe('2 1');
    w.sched.advance(20_000);
    expect([did(w), shown(w), w.gmail.ticks()]).toEqual(['archive 4 3', '2 1', []]);
    expect(gaveUp(w)).toEqual([]);
    w.dispose();
  });

  /** What became of every command, in order. */
  const ends = (w: AppWorld): string => {
    const out: string[] = [];
    for (let id = 1, c = w.app.core.commands.get(id); c; c = w.app.core.commands.get(++id)) out.push(c.state);
    return out.join(', ');
  };
  const PACE = [0, 50, 150, 400, 1000, 2500];

  it.each(PACE)('e on one row and %sms after it x, j, x, e on two others: z brings those two back, and the first stays archived', (gap) => {
    let undone = 0;
    for (const wait of [0, 50, 300, 1000, 3000]) {
      for (let seed = 1; seed <= 4; seed++) {
        const at = `z after ${wait}ms, seed ${seed}`;
        const w = up(box(6), { seed });
        key(w, 'e');
        w.sched.advance(gap);
        for (const k of ['x', 'j', 'x', 'e']) key(w, k);
        expect([shown(w), cursorAt(w)], at).toEqual(['3 2 1', '3']);
        w.sched.advance(wait);
        expect(key(w, 'z'), at).toBe(false);
        expect([shown(w), cursorAt(w)], at).toEqual(['5 4 3 2 1', '4']);
        w.sched.advance(20_000);
        expect([archived(w), shown(w), ticked(w), w.gmail.ticks()], at).toEqual(['6', '5 4 3 2 1', '5 4', []]);
        // z found the change of several still in the queue, or Gmail made it and took it back whole.
        const made = did(w) !== 'archive 6';
        if (made) undone++;
        expect([did(w), ends(w)], at).toEqual(made ? ['archive 6, archive 5 4, inbox 5 4', 'done, done, done'] : ['archive 6', 'done, cancelled']);
        expect([gaveUp(w), w.app.runner.idle()], at).toEqual([[], true]);
        w.dispose();
      }
    }
    expect(undone).toBeGreaterThan(10);
  });

  it.each(PACE)('x, j, x, e on two rows and %sms after it e on the next: z brings that one back, and the two stay archived', (gap) => {
    let undone = 0;
    for (const wait of [0, 50, 300, 1000, 3000]) {
      for (let seed = 1; seed <= 4; seed++) {
        const at = `z after ${wait}ms, seed ${seed}`;
        const w = up(box(6), { seed });
        for (const k of ['x', 'j', 'x', 'e']) key(w, k);
        w.sched.advance(gap);
        key(w, 'e');
        w.sched.advance(wait);
        expect(key(w, 'z'), at).toBe(false);
        expect([shown(w), cursorAt(w)], at).toEqual(['4 3 2 1', '4']);
        w.sched.advance(20_000);
        expect([archived(w), shown(w), w.gmail.ticks()], at).toEqual(['5 6', '4 3 2 1', []]);
        const made = did(w) !== 'archive 6 5';
        if (made) undone++;
        expect([did(w), ends(w)], at).toEqual(made ? ['archive 6 5, archive 4, inbox 4', 'done, done, done'] : ['archive 6 5', 'done, cancelled']);
        expect([gaveUp(w), w.app.runner.idle()], at).toEqual([[], true]);
        w.dispose();
      }
    }
    expect(undone).toBeGreaterThan(10);
  });

  it.each([0, 50, 150, 400, 1000])('x, j, x, e, then e on the next while Gmail has yet to be told of the two (it waits for the notice of one before): z drops the last from the queue, and z again %sms later takes the two back', (gap) => {
    let queued = 0;
    for (const pause of [0, 30, 100]) {
      for (let seed = 1; seed <= 8; seed++) {
        const at = `${pause}ms between the changes, seed ${seed}`;
        const w = up(box(7), { seed });
        key(w, 'e');
        w.sched.advance(pause);
        for (const k of ['x', 'j', 'x', 'e']) key(w, k);
        w.sched.advance(pause);
        key(w, 'e');
        expect(shown(w), at).toBe('3 2 1');
        key(w, 'z');
        expect([shown(w), cursorAt(w)], at).toEqual(['4 3 2 1', '4']);
        const dropped = w.app.core.commands.get(3)!.state === 'cancelled';
        w.sched.advance(gap);
        key(w, 'z');
        expect([shown(w), cursorAt(w)], at).toEqual(['6 5 4 3 2 1', '5']);
        w.sched.advance(30_000);
        if (dropped) {
          queued++;
          expect([archived(w), shown(w), w.gmail.ticks()], at).toEqual(['7', '6 5 4 3 2 1', []]);
          expect(['archive 7', 'archive 7, archive 6 5, inbox 6 5'], at).toContain(did(w));
          expect(gaveUp(w), at).toEqual([]);
        }
        expect(w.app.runner.idle(), at).toBe(true);
        w.dispose();
      }
    }
    expect(queued).toBeGreaterThan(15);
  });
});

describe('the mouse', () => {
  it('opens the email of the row that is clicked', () => {
    const w = up(box(3));
    click(w, ours(w)[2]!.querySelector('.bog')!);
    expect(w.app.core.view.open).toBe(t(1));
    expect(cursorAt(w)).toBe('1');
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(1));
    expect(stage(w)).toBe('read');
    w.dispose();
  });

  it('ticks a row by its box', () => {
    const w = up(box(3));
    click(w, ours(w)[1]!.querySelector('.oZ-jc')!);
    expect(w.app.core.view.picked).toEqual([t(2)]);
    expect(ours(w)[1]!.classList.contains('x7')).toBe(true);
    expect(ours(w)[1]!.querySelector('.oZ-jc')!.getAttribute('aria-checked')).toBe('true');
    expect([w.app.core.view.open, w.app.runner.idle()]).toEqual([null, true]);
    // Gmail's own rows were never clicked.
    expect(w.gmail.rowEl(t(2))!.querySelector('.oZ-jc')!.getAttribute('aria-checked')).toBe('false');
    w.dispose();
  });

  it('on the star of a row puts one on that row, or takes it off, whatever is ticked, and opens nothing: the cursor and the other ticks stay', () => {
    for (const split of [false, true]) {
      const at = split ? 'split' : 'full';
      const w = up(box(4), { split });
      const star = (n: number): HTMLElement => ours(w).find((r) => r.getAttribute(ROW) === t(n))!.querySelector<HTMLElement>('td.apU .T-KT')!;
      if (split) {
        key(w, 'Enter');
        w.sched.advance(3000);
      }
      click(w, ours(w)[3]!.querySelector('.oZ-jc')!);
      const open = split ? '4' : '';
      click(w, star(2));
      expect([star(2).className, cursorAt(w), num(w.app.core.view.open), w.app.core.view.picked], at).toEqual(['T-KT T-KT-Jp', '4', open, [t(1)]]);
      w.sched.advance(3000);
      expect([stage(w), num(w.gmail.opened)], at).toEqual([split ? 'read-split' : 'list', open]);
      if (split) {
        key(w, 'u');
        w.sched.advance(5000);
      }
      expect(did(w), at).toBe('star on 2');
      click(w, star(2));
      expect(star(2).className, at).toBe('aXw T-KT');
      w.sched.advance(5000);
      expect([did(w), star(2).getAttribute('aria-label'), w.gmail.ticks(), w.app.core.view.picked, w.app.runner.idle()], at).toEqual(['star on 2, star off 2', 'Not starred', [], [t(1)], true]);
      w.dispose();
    }
  });
});

describe('the buttons of a row of ours', () => {
  const rowOf = (w: AppWorld, n: number): HTMLElement => ours(w).find((r) => r.getAttribute(ROW) === t(n))!;
  /** The mouse comes to this part of our page, as the browser tells it. */
  const over = (w: AppWorld, at: Element): void => void at.dispatchEvent(new (doc(w).defaultView!.MouseEvent)('mouseover', { bubbles: true }) as unknown as Event);
  const press = (w: AppWorld, n: number, button: 'brq' | 'bru' | 'brr' | 'SHFPQe'): void => click(w, rowOf(w, n).querySelector('li.' + button)!);
  /** The rows that show their buttons, by their numbers. */
  const buttons = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('aqw')).map((r) => num(r.getAttribute(ROW))).join(' ');
  const ticked = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('x7')).map((r) => num(r.getAttribute(ROW))).join(' ');
  const unread = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('zE')).map((r) => num(r.getAttribute(ROW))).join(' ');

  it('show on the row the mouse is on and on no other, for as long as it is there', () => {
    const w = up(box(3));
    expect(buttons(w)).toBe('');
    over(w, rowOf(w, 2).querySelector('.bog')!);
    expect(buttons(w)).toBe('2');
    // From the date to the button that took its place, still on that row.
    over(w, rowOf(w, 2).querySelector('td.xW')!);
    over(w, rowOf(w, 2).querySelector('li.brq')!);
    expect(buttons(w)).toBe('2');
    over(w, rowOf(w, 1));
    expect(buttons(w)).toBe('1');
    // Off the rows altogether.
    rowOf(w, 1).parentElement!.dispatchEvent(new (doc(w).defaultView!.MouseEvent)('mouseleave') as unknown as Event);
    expect(buttons(w)).toBe('');
    w.dispose();
  });

  it('stay as Gmail draws its row anew under the mouse, and are not there on a row that comes back from elsewhere', () => {
    const w = up(box(3));
    const before = rowOf(w, 2);
    over(w, before);
    w.gmail.reword(t(2), 'Another mail came in it');
    w.sched.advance(1000);
    expect(rowOf(w, 2)).not.toBe(before);
    expect(buttons(w)).toBe('2');
    press(w, 2, 'brq');
    expect([shown(w), buttons(w)]).toEqual(['3 1', '']);
    w.sched.advance(3000);
    key(w, 'z');
    w.sched.advance(3000);
    expect([shown(w), buttons(w)]).toEqual(['3 2 1', '']);
    w.dispose();
  });

  it.each([
    ['archive', 'brq', 'archive 2'],
    ['delete', 'bru', 'trash 2'],
  ] as const)('%s that row alone, as its key does the row of the cursor: it leaves at once, the cursor and the ticks of other rows stay, no email opens, and z brings it back', (_, button, told) => {
    const w = up(box(5));
    click(w, rowOf(w, 4).querySelector('.oZ-jc')!);
    press(w, 2, button);
    expect([shown(w), cursorAt(w), ticked(w), w.app.core.view.open]).toEqual(['5 4 3 1', '5', '4', null]);
    w.sched.advance(3000);
    expect([did(w), stage(w), w.gmail.opened, w.app.runner.idle()]).toEqual([told, 'list', null, true]);
    key(w, 'z');
    expect([shown(w), cursorAt(w), ticked(w)]).toEqual(['5 4 3 2 1', '2', '4']);
    w.sched.advance(3000);
    expect([did(w), gaveUp(w), w.gmail.ticks()]).toEqual([`${told}, inbox 2`, [], []]);
    // On the row of the cursor: that goes on to the row below.
    press(w, 2, button);
    expect([shown(w), cursorAt(w)]).toEqual(['5 4 3 1', '1']);
    w.dispose();
  });

  it('mark that row read, or unread, whichever it is not: the button is the other one at once, and the cursor stays', () => {
    const w = up(box(3));
    expect(rowOf(w, 2).querySelector('li.SHFPQe')).toBeNull();
    press(w, 2, 'brr');
    expect([unread(w), cursorAt(w), rowOf(w, 2).querySelector('li.SHFPQe')?.getAttribute('data-tooltip'), rowOf(w, 2).querySelector('li.brr')]).toEqual(['3 1', '3', 'Mark as unread', null]);
    w.sched.advance(3000);
    expect(did(w)).toBe('read on 2');
    press(w, 2, 'SHFPQe');
    expect([unread(w), cursorAt(w), w.app.core.view.open]).toEqual(['3 2 1', '3', null]);
    w.sched.advance(3000);
    expect([did(w), gaveUp(w), w.app.runner.idle()]).toEqual(['read on 2, read off 2', [], true]);
    w.dispose();
  });

  it('leave the email that is up beside our list alone, unless they are of its own row: archived, it gives way to the next one, and marked unread it closes', () => {
    const w = up(box(5), { split: true });
    key(w, 'j');
    key(w, 'Enter');
    w.sched.advance(3000);
    press(w, 2, 'brq');
    expect([shown(w), num(w.app.core.view.open), cursorAt(w)]).toEqual(['5 4 3 1', '4', '4']);
    expect(stages(w, 1000)).toEqual(['read-split']);
    // (Then Gmail is told, in a quiet moment, and has the email up again.)
    w.sched.advance(2000);
    expect([stage(w), w.gmail.opened, archived(w)]).toEqual(['read-split', t(4), '2']);
    press(w, 4, 'brq');
    expect([shown(w), num(w.app.core.view.open), cursorAt(w)]).toEqual(['5 3 1', '3', '3']);
    w.sched.advance(5000);
    expect([stage(w), num(w.gmail.opened)]).toEqual(['read-split', '3']);
    press(w, 3, 'SHFPQe');
    expect([shown(w), w.app.core.view.open, cursorAt(w), unread(w)]).toEqual(['5 3 1', null, '3', '5 3 1']);
    w.sched.advance(5000);
    expect([w.gmail.opened, archived(w), gaveUp(w), w.app.runner.idle()]).toEqual([null, '2 4', [], true]);
    w.dispose();
  });

  it('of an email that is only coming up, in the layout where it has the screen to itself, lead back to the list and not on to the next email', () => {
    const w = up(box(3));
    key(w, 'Enter');
    press(w, 3, 'brq');
    expect([shown(w), w.app.core.view.open, cursorAt(w)]).toEqual(['2 1', null, '2']);
    w.sched.advance(5000);
    // (Gmail had it up to be told, and nobody has seen it: it is as unread as it was.)
    expect([stage(w), w.gmail.opened, did(w)]).toEqual(['list', null, 'archive 3, read off 3']);
    w.dispose();
  });

  it('do nothing, and open nothing, for a click between them', () => {
    const w = up(box(3));
    click(w, rowOf(w, 2).querySelector('ul.bqY')!);
    click(w, rowOf(w, 2).querySelector('td.bq4')!);
    expect([shown(w), cursorAt(w), w.app.core.view.open, w.app.runner.idle()]).toEqual(['3 2 1', '3', null, true]);
    w.sched.advance(3000);
    expect(did(w)).toBe('');
    w.dispose();
  });

  it('and the star hand the keys to the list, as any click in it does: they were with the panel', () => {
    for (const on of ['li.brr', 'li.brq', '.T-KT']) {
      const w = up(box(3));
      key(w, 'ArrowLeft');
      expect([w.app.core.view.zone, cursorAt(w)], on).toEqual(['panel', '']);
      click(w, rowOf(w, 2).querySelector(on)!);
      expect([w.app.core.view.zone, cursorAt(w)], on).toEqual(['list', '3']);
      key(w, 'j');
      expect(cursorAt(w), on).toBe(on === 'li.brq' ? '1' : '2');
      w.dispose();
    }
  });
});

describe('bringing Gmail\'s list up to date', () => {
  it('is done when the tab is looked at again, and not more often than once in a while', () => {
    const w = up(box(3));
    const presses = w.gmail.presses;
    w.gmail.arrive(m(4));
    w.wake();
    w.wake();
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 1);
    expect(shown(w)).toBe('4 3 2 1');
    // Asked for again soon after: made once the while is over.
    w.gmail.arrive(m(5));
    w.wake();
    w.sched.advance(3000);
    expect(shown(w)).toBe('4 3 2 1');
    w.sched.advance(FRESHEN_GAP_MS);
    expect(w.gmail.presses).toBe(presses + 2);
    expect(shown(w)).toBe('5 4 3 2 1');
    w.dispose();
  });

  it('is done when the number of unread mail in the tab\'s title moves, and not for a title that only reads differently', () => {
    const w = up(box(3));
    w.sched.advance(FRESHEN_GAP_MS);
    const presses = w.gmail.presses;
    w.gmail.retitle('Inbox (3) - Gmail');
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 1);
    w.sched.advance(FRESHEN_GAP_MS);
    w.gmail.retitle('Someone says… - Inbox (3) - Gmail');
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 1);
    w.gmail.arrive(m(4));
    w.gmail.retitle('Inbox (4) - Gmail');
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 2);
    expect(shown(w)).toBe('4 3 2 1');
    w.dispose();
  });

  it('is done every now and then while the tab is on show, and not while it is not', () => {
    const w = up(box(3));
    const presses = w.gmail.presses;
    w.sched.advance(FRESHEN_EVERY_MS);
    expect(w.gmail.presses).toBe(presses + 1);
    w.shown = false;
    w.sched.advance(FRESHEN_EVERY_MS * 5);
    expect(w.gmail.presses).toBe(presses + 1);
    w.shown = true;
    w.sched.advance(FRESHEN_EVERY_MS);
    expect(w.gmail.presses).toBe(presses + 2);
    w.dispose();
  });
});

describe('the motion of our list', () => {
  /** An animation the browser was asked for. */
  interface Run {
    el: HTMLElement;
    what: string;
    startTime: number | null;
    /** The browser has not begun it yet. */
    pending?: boolean;
    on: boolean;
    /** What it left is out of sight once it is over, until it is taken away. */
    stays: boolean;
  }
  /** Our list on a page with a layout and a browser that can animate: what it is asked for is kept. */
  function moving(mails: readonly Facts[], o: AppWorldOptions = {}, start: (w: AppWorld) => void = () => {}) {
    const w = up(mails, o);
    start(w);
    const g = layout(w);
    const runs: Run[] = [];
    const proto = doc(w).defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    const text = (k: Keyframe): string => String(k.transform ?? k.translate ?? k.opacity);
    proto.animate = function (this: HTMLElement, frames: Keyframe[], how: KeyframeAnimationOptions): Animation {
      const run = { el: this, what: `${text(frames[0]!)} > ${text(frames[1]!)} in ${how.duration} after ${how.delay}`, startTime: null, on: true, stays: how.fill === 'both', cancel: () => void (run.on = false) };
      runs.push(run);
      return run as unknown as Animation;
    } as typeof proto.animate;
    // (The height of a row is known from here on.)
    key(w, 'j');
    key(w, 'k');
    /** What a row of ours does now, or one that is leaving. */
    const of = (el: HTMLElement): string[] => runs.filter((r) => r.on && r.el === el).map((r) => r.what);
    const row = (n: number): HTMLElement => ours(w).find((r) => r.getAttribute(ROW) === t(n))!;
    return {
      w,
      g,
      runs,
      row,
      of,
      does: (n: number): string[] => of(row(n)),
      /** The rows of ours that are on their way, by their conversations. */
      going: (): string => ours(w).filter((r) => of(r).length).map((r) => num(r.getAttribute(ROW))).join(' '),
      /** The rows on the page that are not in our list any more. */
      leaving: (): HTMLElement[] => [...host(w).querySelectorAll<HTMLElement>('[aria-hidden="true"] tbody > tr')],
      /** What a motion left behind on the page. */
      left(): string[] {
        const out: string[] = [];
        // (The page itself glides over when an email folds the panel: glide.test.ts.)
        if (runs.some((r) => r.on && r.el.parentElement?.closest(`#${HOST_ID}`))) out.push('something moves');
        if (host(w).querySelector(`[${GLIDES}]`)) out.push('a row is marked as gliding');
        // (The words for a bundle with nothing in it are a table of their own.)
        if (host(w).querySelectorAll('table:not(.TB)').length !== 1) out.push('a row that left is on the page');
        if (host(w).querySelector<HTMLElement>('.tf')!.style.getPropertyValue('overflow-anchor')) out.push('the browser may not hold the list in place');
        if (ours(w).some((r) => r.getAttribute('style'))) out.push('a row has a style of its own');
        return out;
      },
    };
  }

  it.each(['e', 'd'])('%s: the row is out of our list and shows leaving where it stood, unmarked; the rows below glide up; the cursor is on its row at once', (k) => {
    const s = moving(box(20));
    key(s.w, 'j');
    const el = s.row(19);
    key(s.w, k);
    expect([shown(s.w).startsWith('20 18 17 '), cursorAt(s.w)]).toEqual([true, '18']);
    expect(s.leaving()).toEqual([el]);
    expect(s.of(el)).toEqual(['1 > 0 in 160 after 0', '0px 0 > 32px 0 in 240 after 0']);
    expect([el.hasAttribute(ROW), el.classList.contains('btb'), el.hasAttribute(NEAR)]).toEqual([false, false, true]);
    expect(el.closest('table')!.style.top).toBe('40px');
    expect(s.does(18)).toEqual(['translateY(40px) > translateY(0px) in 200 after 50']);
    expect(s.does(20)).toEqual([]);
    // The rows in sight and a few around them: not the whole list.
    expect(s.going()).toBe('18 17 16 15 14 13 12 11 10 9 8 7');
    s.w.sched.advance(400);
    expect([s.left(), near(s.w)]).toEqual([[], '20 to 7']);
    s.w.dispose();
  });

  it('z: the row comes in and the rows below make room, the cursor on it at once; rows that glide out of sight are drawn until they are there', () => {
    const s = moving(box(30));
    key(s.w, 'j');
    key(s.w, 'e');
    s.w.sched.advance(3000);
    key(s.w, 'z');
    expect(cursorAt(s.w)).toBe('29');
    expect(s.does(29)).toEqual(['0 > 1 in 240 after 60', '32px 0 > 0px 0 in 240 after 60']);
    expect(s.does(28)).toEqual(['translateY(-40px) > translateY(0px) in 200 after 0']);
    expect(ours(s.w).filter((r) => s.of(r).length && !r.hasAttribute(NEAR))).toEqual([]);
    s.w.sched.advance(400);
    expect([s.left(), near(s.w)]).toEqual([[], '30 to 18']);
    s.w.dispose();
  });

  it('the last mail of a list scrolled to its end is back: the list stands at its end again, whatever the browser remembers of it', () => {
    for (const [what, low, end] of [['a plain list', [], 20 * 40 - SIGHT], ['cards', [11, 1], 20 * 40 + 2 * 68 - SIGHT]] as const) {
      for (const less of [false, true]) {
        const s = moving(box(20));
        if (less) (doc(s.w).defaultView as unknown as { matchMedia: (q: string) => unknown }).matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
        if (low.length) cut(s.w, ...low);
        for (let i = 0; i < 19; i++) key(s.w, 'j');
        s.w.sched.advance(400);
        expect([cursorAt(s.w), s.g.scrolled()], what).toEqual(['1', end]);
        key(s.w, 'e');
        s.w.sched.advance(3000);
        expect([cursorAt(s.w), s.g.scrolled()], what).toEqual(['2', end - 40]);
        // (Now and then the browser goes back to where it was by itself. Not here.)
        const list = host(s.w).querySelector<HTMLElement>('.tf')!;
        list.scrollTop = list.scrollTop;
        const n = s.runs.length;
        key(s.w, 'z');
        expect([cursorAt(s.w), s.g.scrolled(), s.g.at(1)], what).toEqual(['1', end, SIGHT - 40 - (low.length ? 24 : 0)]);
        // The rows above go up for it, and none jumps.
        expect(s.runs.slice(n).some((r) => r.el === s.row(2) && r.what.startsWith('translateY(40px) > translateY(0px)')), what).toBe(!less);
        // Not scrolled to its end, the list goes no further than it takes: to its end, with the last row of all.
        key(s.w, 'e');
        s.w.sched.advance(3000);
        list.scrollTop = end - 40 - 100;
        key(s.w, 'z');
        expect(s.g.scrolled(), what).toBe(end);
        // Back by itself, with the user somewhere else in the list, it moves nothing.
        key(s.w, 'e');
        s.w.sched.advance(3000);
        for (let i = 0; i < 17; i++) key(s.w, 'k');
        list.scrollTop = 40;
        s.w.gmail.elsewhere(t(1), { type: 'inbox', from: 'archive' });
        s.w.gmail.catchUp();
        s.w.sched.advance(3000);
        expect([ours(s.w).length, s.g.scrolled()], what).toEqual([20, 40]);
        s.w.dispose();
      }
    }
  });

  it('past the last row in sight beside an email the rows go by at once, and the highlight stays where it shows', () => {
    const s = moving(box(20), { split: true });
    key(s.w, 'Enter');
    s.w.sched.advance(3000);
    const copies = (): string[] => s.runs.filter((r) => r.el.closest('.tidings-cursor-layer')).map((r) => r.what.split(' in ')[0]!);
    for (let i = 0; i < 4; i++) key(s.w, 'j'), s.w.sched.advance(2000);
    expect([cursorAt(s.w), s.g.scrolled(), copies()]).toEqual(['16', 0, Array(4).fill('translateY(-80px) > none')]);
    key(s.w, 'j');
    expect([cursorAt(s.w), s.g.scrolled(), s.g.at(15), copies()[4]]).toEqual(['15', 80, SIGHT - 80, 'translateY(0px) > none']);
    s.w.dispose();
  });

  it('several ticked rows leave at once, and the last row of the list alone', () => {
    const s = moving(box(8));
    for (const n of [7, 5, 4]) s.w.app.core.pick(t(n), true);
    key(s.w, 'e');
    expect([shown(s.w), s.leaving().length]).toEqual(['8 6 3 2 1', 3]);
    expect(s.leaving().some((r) => r.classList.contains('x7'))).toBe(false);
    expect([s.does(6), s.does(3)].map((d) => d[0]!.split(' ')[0])).toEqual(['translateY(40px)', 'translateY(120px)']);
    s.w.sched.advance(400);
    expect(s.left()).toEqual([]);
    s.w.dispose();
    const l = moving(box(5));
    for (let i = 0; i < 4; i++) key(l.w, 'j');
    key(l.w, 'e');
    expect([shown(l.w), cursorAt(l.w), l.going(), l.leaving().length]).toEqual(['5 4 3 2', '2', '', 1]);
    l.w.sched.advance(400);
    expect(l.left()).toEqual([]);
    l.w.dispose();
  });

  it('the last mail of the inbox is seen leaving to its end, also where Gmail is quicker to say that nothing is left', () => {
    const s = moving(box(1));
    s.w.gmail.rowsMs = s.w.gmail.noticeMs = [150, 150];
    const el = s.row(1);
    key(s.w, 'e');
    s.w.sched.advance(200);
    expect([doc(s.w).querySelectorAll('div[role="main"] tr.zA').length, stage(s.w), s.leaving(), s.of(el).length]).toEqual([0, 'list', [el], 2]);
    // (Its own list has its turn as soon as the motion is over, and not only as the engine looks at that once more, 0.3s after its row has gone.)
    s.w.sched.advance(150);
    expect([stage(s.w), s.left()]).toEqual(['native', []]);
    s.w.dispose();
  });

  it('z after e on several ticked rows brings all of them back with the motion, and with more than six neither moves', () => {
    const s = moving(box(12));
    for (const k of ['j', 'x', 'j', 'j', 'x', 'j', 'x', 'e']) key(s.w, k);
    expect([shown(s.w), s.leaving().length]).toEqual(['12 10 7 6 5 4 3 2 1', 3]);
    s.w.sched.advance(3000);
    expect(s.left()).toEqual([]);
    key(s.w, 'z');
    expect([shown(s.w), cursorAt(s.w)]).toEqual(['12 11 10 9 8 7 6 5 4 3 2 1', '8']);
    for (const n of [11, 9, 8]) expect(s.does(n), String(n)).toEqual(['0 > 1 in 240 after 60', '32px 0 > 0px 0 in 240 after 60']);
    expect([s.does(12), s.does(10), s.does(7)].map((d) => d[0]?.split(' ')[0])).toEqual([undefined, 'translateY(-40px)', 'translateY(-120px)']);
    s.w.sched.advance(400);
    expect(s.left()).toEqual([]);
    s.w.sched.advance(8000);
    expect([did(s.w), s.left()]).toEqual(['archive 11 9 8, inbox 11 9 8', []]);
    s.w.dispose();
    const many = moving(box(12));
    for (let i = 0; i < 7; i++) for (const k of ['x', 'j']) key(many.w, k);
    key(many.w, 'e');
    expect([shown(many.w), many.runs.length, many.left()]).toEqual(['5 4 3 2 1', 0, []]);
    many.w.sched.advance(3000);
    key(many.w, 'z');
    expect([ours(many.w).length, many.runs.length, many.left()]).toEqual([12, 0, []]);
    many.w.dispose();
  });

  it('beside an email the narrow rows move the same way, by their own height', () => {
    const s = moving(box(20), { split: true }, (w) => {
      key(w, 'j');
      key(w, 'Enter');
      w.sched.advance(3000);
    });
    expect([stage(s.w), narrow(s.w)]).toEqual(['read-split', true]);
    const n = Number(cursorAt(s.w));
    key(s.w, 'e');
    expect(s.does(n - 1)).toEqual(['translateY(80px) > translateY(0px) in 200 after 50']);
    s.w.sched.advance(400);
    expect(s.left()).toEqual([]);
    s.w.dispose();
  });

  it('a second e at any moment while the first row is still leaving: both are gone, the cursor is where it belongs, and nothing is left behind', () => {
    for (let gap = 0; gap <= 320; gap += 20) {
      const s = moving(box(12));
      key(s.w, 'e');
      s.w.sched.advance(gap);
      key(s.w, 'e');
      expect([shown(s.w), cursorAt(s.w)], `${gap}ms`).toEqual(['10 9 8 7 6 5 4 3 2 1', '10']);
      s.w.sched.advance(500);
      expect([s.left(), s.g.at(10), near(s.w)], `${gap}ms`).toEqual([[], 0, '10 to 1']);
      s.w.dispose();
    }
  });

  it('z while two rows are still leaving: the one that comes back is on the page once, and the other goes on leaving', () => {
    const s = moving(box(8));
    key(s.w, 'e');
    s.w.sched.advance(60);
    const first = s.leaving()[0];
    key(s.w, 'e');
    s.w.sched.advance(40);
    key(s.w, 'z');
    expect([shown(s.w), cursorAt(s.w)]).toEqual(['7 6 5 4 3 2 1', '7']);
    expect(s.leaving()).toEqual([first]);
    s.w.sched.advance(500);
    expect(s.left()).toEqual([]);
    s.w.dispose();
  });

  it('the arrows move the cursor at once in the middle of a motion, and the motion goes on as it was', () => {
    const s = moving(box(12));
    key(s.w, 'e');
    s.w.sched.advance(60);
    const n = s.runs.length;
    key(s.w, 'j');
    key(s.w, 'j');
    expect([cursorAt(s.w), s.runs.length, s.going()]).toEqual(['9', n, '11 10 9 8 7 6 5 4 3 2 1']);
    expect(s.leaving().length).toBe(1);
    s.w.sched.advance(400);
    expect(s.left()).toEqual([]);
    s.w.dispose();
  });

  it("a row Gmail draws anew in the middle of a motion goes on in the new copy, from the same moment", () => {
    const s = moving(box(8));
    key(s.w, 'e');
    s.w.sched.advance(80);
    const old = s.row(5);
    s.runs.find((r) => r.on && r.el === old)!.startTime = 123;
    s.w.gmail.reword(t(5), 'Now at five');
    for (let i = 0; i < 10 && s.row(5) === old; i++) s.w.sched.advance(10);
    expect(s.row(5)).not.toBe(old);
    expect(s.runs.filter((r) => r.on && r.el === s.row(5)).map((r) => [r.what, r.startTime])).toEqual([['translateY(40px) > translateY(0px) in 200 after 50', 123]]);
    expect(s.of(old)).toEqual([]);
    s.w.dispose();
  });

  it('goes on to its end where the browser began it later than the page heard of its first frame, and is over then', () => {
    const s = moving(box(8));
    key(s.w, 'e');
    s.w.sched.advance(40);
    // (Set off with the key, 50ms of waiting and 200ms on the way: the browser began 60ms after the frame.)
    const began = s.w.sched.now + 20;
    for (const r of s.runs) if (r.on) r.startTime = began;
    s.w.sched.advance(began + 245 - s.w.sched.now);
    expect(s.does(5)).toEqual(['translateY(40px) > translateY(0px) in 200 after 50']);
    s.w.sched.advance(100);
    expect(s.left()).toEqual([]);
    s.w.dispose();
  });

  it('goes all its way where the browser has not begun it by the time it should be over, and does not wait for that in a tab nobody paints', () => {
    const s = moving(box(8));
    key(s.w, 'e');
    for (const r of s.runs) if (r.on) r.pending = true;
    s.w.sched.advance(400);
    expect(s.does(5)).toEqual(['translateY(40px) > translateY(0px) in 200 after 50']);
    const began = s.w.sched.now;
    for (const r of s.runs) if (r.on) (r.pending = false), (r.startTime = began);
    s.w.sched.advance(240);
    expect(s.does(5)).toEqual(['translateY(40px) > translateY(0px) in 200 after 50']);
    s.w.sched.advance(600);
    expect(s.left()).toEqual([]);

    (s.w.gmail.env as { -readonly [K in keyof typeof s.w.gmail.env]: (typeof s.w.gmail.env)[K] }).frame = () => () => {};
    key(s.w, 'e');
    for (const r of s.runs) if (r.on) r.pending = true;
    s.w.sched.advance(1_200);
    expect(s.left()).toEqual([]);
    s.w.dispose();
  });

  it('nothing moves when the list is first drawn, when another bundle comes on screen, for new mail, and for a great many rows at once', () => {
    const s = moving(Array.from({ length: 20 }, (_, i) => mail(t(20 - i), i % 2 ? ['Work'] : [])));
    expect(s.runs).toEqual([]);
    click(s.w, bundleRow(s.w, 'label:Work'));
    expect([shown(s.w), s.runs.length]).toEqual(['19 17 15 13 11 9 7 5 3 1', 0]);
    // Few enough rows to move, were it not another bundle.
    toInbox(s.w);
    expect([ours(s.w).length, s.runs.length]).toEqual([20, 0]);
    s.w.gmail.arrive(m(21));
    s.w.gmail.catchUp();
    s.w.sched.advance(2000);
    expect([ours(s.w).length, s.runs.length]).toEqual([21, 0]);
    for (const n of [20, 19, 18, 17, 16, 15, 14]) s.w.app.core.pick(t(n), true);
    key(s.w, 'e');
    expect([ours(s.w).length, s.runs.length, s.left()]).toEqual([14, 0, []]);
    s.w.dispose();
  });

  it('nothing moves on the way to a bundle that a few rows tell from the one before', () => {
    const s = moving([m(5), m(4), mail(t(3), ['Work']), mail(t(2), ['Work']), mail(t(1), ['Work'])]);
    click(s.w, bundleRow(s.w, 'label:Work'));
    expect([shown(s.w), s.runs.length]).toEqual(['3 2 1', 0]);
    s.w.dispose();
  });

  it('a motion ends where it is when the rows change their shape: the email beside the list is closed right after e, and the rows glide to where they stand from then on', () => {
    const s = moving(box(20), { split: true }, (w) => {
      key(w, 'Enter');
      w.sched.advance(3000);
    });
    key(s.w, 'e');
    s.w.sched.advance(60);
    expect([narrow(s.w), s.left().length > 0]).toEqual([true, true]);
    key(s.w, 'ArrowLeft');
    // (The row that was on its way out is gone. What the others do: glide.test.ts.)
    expect([narrow(s.w), s.leaving(), s.does(19), s.does(18)]).toEqual([false, [], [], ['translateY(40px) > translateY(0px) in 200 after 0']]);
    s.w.sched.advance(1000);
    expect(s.left()).toEqual([]);
    s.w.dispose();
  });

  it('a motion ends where it is when another bundle comes on screen', () => {
    const s = moving(Array.from({ length: 10 }, (_, i) => mail(t(10 - i), i % 2 ? ['Work'] : [])));
    key(s.w, 'e');
    s.w.sched.advance(80);
    click(s.w, bundleRow(s.w, 'label:Work'));
    expect([shown(s.w), s.left()]).toEqual(['9 7 5 3 1', []]);
    s.w.dispose();
  });

  it('nothing moves for a user who asked for less motion', () => {
    const s = moving(box(8));
    (doc(s.w).defaultView as unknown as { matchMedia: (q: string) => unknown }).matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
    key(s.w, 'e');
    expect([shown(s.w), cursorAt(s.w), s.runs.length, s.left()]).toEqual(['7 6 5 4 3 2 1', '7', 0, []]);
    key(s.w, 'z');
    expect([shown(s.w), s.runs.length]).toEqual(['8 7 6 5 4 3 2 1', 0]);
    s.w.dispose();
  });

  it('nothing of a motion stays when the app is gone from the page', () => {
    const s = moving(box(8));
    key(s.w, 'e');
    s.w.app.stop();
    expect(s.runs.filter((r) => r.on)).toEqual([]);
    s.w.dispose();
  });

  describe('of a bundle that is cleared', () => {
    /** So many conversations of Work (60, 59 and on), then three of News and two with no label. */
    const boxes = (work: number): Facts[] => Array.from({ length: work + 5 }, (_, i) => mail(t(60 - i), i < work ? ['Work'] : i < work + 3 ? ['News'] : []));
    /** Work is on screen, the first of the panel, with the keys in the panel or in our list. News is the next one. */
    const on = (work: number, zone: 'panel' | 'list' = 'panel', o: AppWorldOptions = {}): ReturnType<typeof moving> => {
      const s = moving(boxes(work), { settings: { pinned: ['Work'] }, ...o });
      click(s.w, bundleRow(s.w, 'label:Work'));
      if (zone === 'panel') key(s.w, 'ArrowLeft');
      expect([s.runs.length, header(s.w)]).toEqual([0, `Work, ${work} new`]);
      return s;
    };
    const OUT = (after: number): string[] => [`1 > 0 in 160 after ${after}`, `0px 0 > 32px 0 in 240 after ${after}`];
    const IN = (after: number): string[] => [`0 > 1 in 260 after ${after}`, `translateY(8px) > translateY(0px) in 260 after ${after}`];
    const delays = (all: string[][]): string => all.map((acts) => acts[0]?.split(' after ')[1] ?? '-').join(' ');
    const calm = (w: AppWorld): void => void ((doc(w).defaultView as unknown as { matchMedia: (q: string) => unknown }).matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' }));

    it('its rows leave one after the other from the top, then the rows of the next one come in; panel, header and list are on the next one at once', () => {
      for (const k of ['e', 'd']) {
        const s = on(3);
        const rows = [60, 59, 58].map(s.row);
        key(s.w, k);
        expect([panel(s.w), header(s.w), shown(s.w), panelHasKeys(s.w)], k).toEqual(['Home: - Work:✓ - [News:3] None:2', 'News, 3 new', '57 56 55', true]);
        expect(s.leaving(), k).toEqual(rows);
        expect(rows.map(s.of), k).toEqual([OUT(0), OUT(28), OUT(56)]);
        expect(rows.map((r) => r.closest('table')!.style.top), k).toEqual(['0px', '40px', '80px']);
        // The next bundle's: once the last of them has gone aside.
        expect([57, 56, 55].map(s.does), k).toEqual([IN(296), IN(318), IN(340)]);
        s.w.sched.advance(700);
        expect(s.left(), k).toEqual([]);
        s.w.dispose();
      }
    });

    it('of a long one twelve rows go one after the other and those below them with the last; of the next one twelve come in so, and those below them with the first', () => {
      const s = moving([...Array.from({ length: 14 }, (_, i) => mail(t(60 - i), ['Work'])), ...Array.from({ length: 30 }, (_, i) => mail(t(40 - i), ['News']))], { settings: { pinned: ['Work'] } });
      // (A window a little higher than in the other scenes: 14 rows stand in it.)
      const proto = doc(s.w).defaultView!.HTMLElement.prototype as unknown as HTMLElement;
      const box = proto.getBoundingClientRect;
      proto.getBoundingClientRect = function (this: HTMLElement) {
        const r = box.call(this);
        return r.height === SIGHT ? ({ top: r.top, height: 560, bottom: r.top + 560 } as DOMRect) : r;
      };
      Object.defineProperty(proto, 'clientHeight', { configurable: true, value: 560 });
      click(s.w, bundleRow(s.w, 'label:Work'));
      key(s.w, 'ArrowLeft');
      key(s.w, 'e');
      expect(delays(s.leaving().map(s.of))).toBe('0 28 56 84 112 140 168 196 224 252 280 308 308 308');
      // (What is not in sight has no part in it.)
      expect(delays(Array.from({ length: 15 }, (_, i) => s.does(40 - i)))).toBe('548 570 592 614 636 658 680 702 724 746 768 790 548 548 -');
      s.w.sched.advance(1200);
      expect(s.left()).toEqual([]);
      s.w.dispose();
    });

    it('from a list that was scrolled the rows in sight leave, from where they stood and held in the part that is in sight, and the next one shows from its top', () => {
      const s = on(30);
      doc(s.w).querySelector<HTMLElement>(`#${HOST_ID} .tf`)!.scrollTop = 420;
      key(s.w, 'e');
      // The row at the top was half out of sight, and so was the one at the foot.
      expect(s.leaving().map((r) => r.closest('table')!.style.top)).toEqual(Array.from({ length: 11 }, (_, i) => `${i * 40 - 20}px`));
      expect(delays(s.leaving().map(s.of))).toBe('0 28 56 84 112 140 168 196 224 252 280');
      expect([s.g.scrolled(), s.g.at(30)]).toEqual([0, 0]);
      const { height, marginBottom, overflow } = host(s.w).querySelector<HTMLElement>('[aria-hidden="true"]:has(table)')!.style;
      expect([height, marginBottom, overflow]).toEqual(['400px', '-400px', 'hidden']);
      s.w.sched.advance(1200);
      expect(s.left()).toEqual([]);
      s.w.dispose();
    });

    it('the same key again at any moment of it ends it there and begins the next one', () => {
      for (let gap = 0; gap <= 640; gap += 40) {
        const s = on(3);
        key(s.w, 'e');
        s.w.sched.advance(gap);
        const rows = [57, 56, 55].map(s.row);
        key(s.w, 'e');
        expect([panel(s.w), shown(s.w)], `${gap}ms`).toEqual(['Home: - Work:✓ - [None:2]', '54 53']);
        expect(s.leaving(), `${gap}ms`).toEqual(rows);
        expect(rows.map(s.of), `${gap}ms`).toEqual([OUT(0), OUT(28), OUT(56)]);
        expect([54, 53].map(s.does), `${gap}ms`).toEqual([IN(296), IN(318)]);
        s.w.sched.advance(700);
        expect(s.left(), `${gap}ms`).toEqual([]);
        s.w.dispose();
      }
    });

    it('z brings it back: its rows come in at once the same way, with the first one on top, and nothing leaves; also in the middle of it', () => {
      for (const gap of [0, 60, 280, 3000]) {
        const s = on(3);
        key(s.w, 'e');
        s.w.sched.advance(gap);
        key(s.w, 'z');
        expect([panel(s.w), shown(s.w), header(s.w)], `${gap}ms`).toEqual(['Home: - [Work:3] - News:3 None:2', '60 59 58', 'Work, 3 new']);
        expect([s.leaving().length, [60, 59, 58].map(s.does)], `${gap}ms`).toEqual([0, [IN(0), IN(22), IN(44)]]);
        s.w.sched.advance(500);
        expect(s.left(), `${gap}ms`).toEqual([]);
        s.w.dispose();
      }
    });

    it('e on its last row in the list: the row leaves as any row does, and the rows of the next one come in once it has gone', () => {
      const s = on(1, 'list');
      const row = s.row(60);
      key(s.w, 'e');
      expect([panel(s.w), shown(s.w), cursorAt(s.w)]).toEqual(['Home: - Work:✓ - [News:3] None:2', '59 58 57', '59']);
      expect([s.leaving(), s.of(row)]).toEqual([[row], OUT(0)]);
      expect([59, 58, 57].map(s.does)).toEqual([IN(240), IN(262), IN(284)]);
      s.w.sched.advance(700);
      expect(s.left()).toEqual([]);
      s.w.dispose();
    });

    it('z after its last row was archived: that row comes back as any row does, and turns round where it is while it is still leaving', () => {
      const s = on(1, 'list');
      key(s.w, 'e');
      s.w.sched.advance(3000);
      key(s.w, 'z');
      expect([shown(s.w), cursorAt(s.w), s.leaving().length]).toEqual(['60', '60', 0]);
      expect(s.does(60)).toEqual(['0 > 1 in 240 after 60', '32px 0 > 0px 0 in 240 after 60']);
      s.w.sched.advance(400);
      expect(s.left()).toEqual([]);
      s.w.dispose();
      const m = on(1, 'list');
      key(m.w, 'e');
      m.w.sched.advance(100);
      key(m.w, 'z');
      expect([shown(m.w), m.leaving().length, panel(m.w)]).toEqual(['60', 0, 'Home: - [Work:1] - News:3 None:2']);
      const [seen, aside] = m.does(60).map((what) => ({ from: parseFloat(what), rest: what.split(' > ')[1] }));
      expect([seen!.from > 0 && seen!.from < 1, aside!.from > 0 && aside!.from < 32]).toEqual([true, true]);
      expect([seen!.rest, aside!.rest]).toEqual(['1 in 240 after 0', '0px 0 in 240 after 0']);
      m.w.sched.advance(400);
      expect(m.left()).toEqual([]);
      m.w.dispose();
    });

    it('several ticked rows that were all of it leave together, as they do from any list; more than six just go', () => {
      const s = on(3, 'list');
      for (const n of [60, 59, 58]) s.w.app.core.pick(t(n), true);
      key(s.w, 'e');
      expect([shown(s.w), s.leaving().map(s.of)]).toEqual(['57 56 55', [OUT(0), OUT(0), OUT(0)]]);
      expect([57, 56, 55].map(s.does)).toEqual([IN(240), IN(262), IN(284)]);
      s.w.dispose();
      const many = on(7, 'list');
      for (let n = 60; n > 53; n--) many.w.app.core.pick(t(n), true);
      key(many.w, 'e');
      expect([shown(many.w), many.leaving().length, [53, 52, 51].map(many.does)]).toEqual(['53 52 51', 0, [IN(0), IN(22), IN(44)]]);
      many.w.sched.advance(400);
      expect(many.left()).toEqual([]);
      many.w.dispose();
    });

    it('a conversation that is in the next one too leaves with the others and stands there as a row of its own', () => {
      const s = moving([mail(t(9), ['Work']), mail(t(8), ['Work', 'News']), mail(t(7), ['News'])], { settings: { pinned: ['Work', 'News'] } });
      click(s.w, bundleRow(s.w, 'label:Work'));
      const rows = [9, 8].map(s.row);
      // Taken off its label it leaves this bundle, and stays in the next one.
      for (const n of [9, 8]) s.w.app.core.pick(t(n), true);
      s.w.app.core.act({ type: 'label', label: 'Work', on: false });
      expect([header(s.w), shown(s.w), s.leaving()]).toEqual(['News, 2 new', '8 7', rows]);
      expect(ours(s.w).length).toBe(2);
      expect([8, 7].map(s.does)).toEqual([IN(240), IN(262)]);
      s.w.sched.advance(700);
      expect(s.left()).toEqual([]);
      s.w.dispose();
    });

    it('with going on turned off its rows leave the same way, and nothing comes in', () => {
      const s = on(3, 'panel', { prefs: { autoAdvance: false } });
      key(s.w, 'e');
      const says = (): string | undefined => host(s.w).querySelector('td.TC')?.textContent?.slice(0, 19);
      expect([header(s.w), shown(s.w), s.leaving().map(s.of), says()]).toEqual(['Work, All clear', '', [OUT(0), OUT(28), OUT(56)], undefined]);
      s.w.sched.advance(700);
      // The bundle has nothing in it, and says so once the last row has gone.
      expect([s.left(), says()]).toEqual([[], 'No messages matched']);
      key(s.w, 'z');
      expect([header(s.w), [60, 59, 58].map(s.does)]).toEqual(['Work, 3 new', [IN(0), IN(22), IN(44)]]);
      s.w.dispose();
    });

    it('emptied in the first moment of a tab it says so at once where the first page is all of the inbox, and nothing where more may come', () => {
      for (const [page, says] of [[50, ['Work, All clear']], [3, ['Work', 'Work, 1 new']]] as const) {
        const w = appWorld([mail(t(9), ['Work']), mail(t(8), ['Work']), mail(t(7), ['News']), mail(t(6), ['Work'])].map((f) => ({ ...f, unread: true })), { page, prefs: { autoAdvance: false }, quirks: { bySelf: 0 } });
        while (!bundleRow(w, 'label:Work')) w.sched.advance(10);
        click(w, bundleRow(w, 'label:Work'));
        // (Gmail's rows are there, and the inbox is still being read.)
        expect([shown(w), w.app.core.resorting]).toEqual([page === 3 ? '9 8' : '9 8 6', true]);
        w.app.core.actOn(page === 3 ? [t(9), t(8)] : [t(9), t(8), t(6)], { type: 'archive' });
        const seen: string[] = [];
        for (let i = 0; i < 9000; i += 10) {
          w.sched.advance(10);
          if (header(w) !== seen.at(-1)) seen.push(header(w));
        }
        expect(seen, `${page} on a page`).toEqual(says);
        w.dispose();
      }
    });

    it('beside an empty pane the rows are narrow and leave by their own height', () => {
      const s = on(3, 'panel', { split: true, prefs: { hideEmptyPane: false } });
      expect([stage(s.w), narrow(s.w)]).toEqual(['list-split', true]);
      key(s.w, 'e');
      expect([stage(s.w), narrow(s.w), shown(s.w)]).toEqual(['list-split', true, '57 56 55']);
      expect(s.leaving().map((r) => r.closest('table')!.style.top)).toEqual(['0px', '80px', '160px']);
      expect([57, 56, 55].map(s.does)).toEqual([IN(296), IN(318), IN(340)]);
      s.w.sched.advance(700);
      expect(s.left()).toEqual([]);
      s.w.dispose();
    });

    it('with an email of it up beside the list the rows get wide at that moment: nothing leaves, and all rows of the next one in sight come in at once', () => {
      const mails = [mail(t(60), ['Work']), mail(t(59), ['Work']), ...Array.from({ length: 12 }, (_, i) => mail(t(40 - i), ['News']))];
      const s = moving(mails, { split: true, settings: { pinned: ['Work'] } }, (w) => {
        click(w, bundleRow(w, 'label:Work'));
        key(w, 'Enter');
        w.sched.advance(3000);
      });
      // (Down and up again, as in every scene here, has the email itself in motion: reading.test.ts.)
      expect([stage(s.w), narrow(s.w), s.going()]).toEqual(['read-split', true, '']);
      click(s.w, host(s.w).querySelector('.tidings-head')!.shadowRoot!.querySelector('[aria-label="Archive all"]')!);
      expect([stage(s.w), narrow(s.w), header(s.w), s.leaving()]).toEqual(['list', false, 'News, 12 new', []]);
      expect(delays(Array.from({ length: 12 }, (_, i) => s.does(40 - i)))).toBe('0 22 44 66 88 110 132 154 176 198 - -');
      s.w.sched.advance(700);
      expect(s.left()).toEqual([]);
      s.w.dispose();
    });

    it('nothing of it shows for a user who asked for less motion', () => {
      const s = on(3);
      calm(s.w);
      key(s.w, 'e');
      expect([panel(s.w), shown(s.w), s.runs.length, s.left()]).toEqual(['Home: - Work:✓ - [News:3] None:2', '57 56 55', 0, []]);
      key(s.w, 'z');
      expect([panel(s.w), shown(s.w), s.runs.length]).toEqual(['Home: - [Work:3] - News:3 None:2', '60 59 58', 0]);
      s.w.dispose();
    });

    it('its own chip stays out of sight on the rows that leave, though the header is on the next one', () => {
      const s = on(2);
      const chips = (el: HTMLElement): string[] => [...el.querySelectorAll<HTMLElement>('div.ar.as')].map((c) => c.style.getPropertyValue('display') + ' ' + c.style.getPropertyPriority('display'));
      const rows = [60, 59].map(s.row);
      expect(rows.flatMap(chips)).toEqual([' ', ' ']);
      key(s.w, 'e');
      expect(rows.flatMap(chips)).toEqual(['none important', 'none important']);
      s.w.dispose();
    });

    it('a click on a row that is still to come in is about nothing: the user sees no row there', () => {
      const s = on(1, 'list');
      key(s.w, 'e');
      s.w.sched.advance(200);
      click(s.w, s.row(59));
      click(s.w, s.row(58).querySelector('.oZ-jc')!);
      s.w.sched.advance(20);
      expect([s.w.app.core.view.open, s.w.app.core.view.picked]).toEqual([null, []]);
      s.w.sched.advance(600);
      click(s.w, s.row(58).querySelector('.oZ-jc')!);
      expect(s.w.app.core.view.picked).toEqual([t(58)]);
      s.w.dispose();
    });

    it('nothing of it stays when the app is gone from the page', () => {
      const s = on(3);
      key(s.w, 'e');
      s.w.app.stop();
      expect(s.runs.filter((r) => r.on)).toEqual([]);
      s.w.dispose();
    });
  });

  describe('in cards', () => {
    /** A part of a card of ours, by its name: the card itself, or its box. */
    const card = (w: AppWorld, name: string, part = ''): HTMLElement => {
      const el = [...host(w).querySelectorAll<HTMLElement>('.tidings-card')].find((c) => c.textContent!.startsWith(name))!;
      return part ? el.querySelector<HTMLElement>(part)! : el;
    };
    const UP = 'translateY(40px) > translateY(0px) in 200 after 50';

    it('d on a row in the middle of a card: the rows below glide up in every card, the cards below with them, and its own closes over it', () => {
      const s = moving(box(12), {}, (w) => cut(w, 9, 6, 1));
      key(s.w, 'j');
      key(s.w, 'd');
      expect([shown(s.w), cards(s.w), cursorAt(s.w)]).toEqual(['12 10 9 8 7 6 5 4 3 2 1', 'Section 1: 3, Section 2: 3, Section 3: 5', '10']);
      expect(s.leaving()[0]!.closest('table')!.style.top).toBe('84px');
      for (const n of [10, 9, 8, 6, 5]) expect(s.does(n), String(n)).toEqual([UP]);
      // The first card stays, and its lower edge comes up by itself. The ones below go as a whole.
      expect([s.of(card(s.w, 'Section 1')), s.of(card(s.w, 'Section 1', '.tidings-card-box'))]).toEqual([[], [UP]]);
      expect([s.of(card(s.w, 'Section 2')), s.of(card(s.w, 'Section 2', '.tidings-card-box'))]).toEqual([[UP], []]);
      s.w.sched.advance(400);
      expect(s.left()).toEqual([]);
      s.w.dispose();
    });

    it('the last row of a card takes it along; z has both back, and the rows below make room for both', () => {
      const s = moving(box(8), {}, (w) => cut(w, 6, 5, 1));
      for (let i = 0; i < 3; i++) key(s.w, 'j');
      const middle = card(s.w, 'Section 2');
      key(s.w, 'd');
      expect([shown(s.w), cursorAt(s.w)]).toEqual(['8 7 6 4 3 2 1', '4']);
      // The one that leaves is still there, behind the others, and goes as its row does.
      expect(cards(s.w)).toBe('Section 2: 1, Section 1: 3, Section 3: 4');
      expect([s.of(middle), middle.style.top]).toEqual([s.of(s.leaving()[0]!), '188px']);
      expect(s.of(middle)).toEqual(['1 > 0 in 160 after 0', '0px 0 > 32px 0 in 240 after 0']);
      expect(s.runs.filter((r) => r.on && r.stays).map((r) => r.el)).toEqual([s.leaving()[0], s.leaving()[0], middle, middle]);
      expect(s.leaving()[0]!.hasAttribute(FIRST)).toBe(false);
      // A row, a heading, 8px under the row and 16px between the cards.
      const far = 'translateY(108px) > translateY(0px) in 200 after 50';
      expect([s.does(4), s.of(card(s.w, 'Section 3'))]).toEqual([[far], [far]]);
      s.w.sched.advance(400);
      expect([s.left(), cards(s.w)]).toEqual([[], 'Section 1: 3, Section 3: 4']);
      s.w.sched.advance(3000);
      key(s.w, 'z');
      expect([shown(s.w), cursorAt(s.w), cards(s.w)]).toEqual(['8 7 6 5 4 3 2 1', '5', 'Section 1: 3, Section 2: 1, Section 3: 4']);
      const comes = ['0 > 1 in 240 after 60', '32px 0 > 0px 0 in 240 after 60'];
      expect([s.does(5), s.of(card(s.w, 'Section 2'))]).toEqual([comes, comes]);
      expect(s.does(4)).toEqual(['translateY(-108px) > translateY(0px) in 200 after 0']);
      s.w.sched.advance(400);
      expect([s.left(), near(s.w)]).toEqual([[], '8 to 1']);
      s.w.dispose();
    });

    it('d, d and z at any moment: every card is there once, with its rows, and nothing is left behind', () => {
      for (let gap = 0; gap <= 320; gap += 40) {
        const s = moving(box(6), {}, (w) => cut(w, 6, 5, 1));
        key(s.w, 'd');
        s.w.sched.advance(gap);
        key(s.w, 'd');
        s.w.sched.advance(gap / 2);
        key(s.w, 'z');
        expect([shown(s.w), cursorAt(s.w)], `${gap}ms`).toEqual(['5 4 3 2 1', '5']);
        s.w.sched.advance(500);
        expect([s.left(), cards(s.w), s.g.at(5), s.g.at(4)], `${gap}ms`).toEqual([[], 'Section 2: 1, Section 3: 4', 44, 152]);
        s.w.dispose();
      }
    });

    it('a row that is cut into another card just shows there, and so does everything else', () => {
      const s = moving(box(8), {}, (w) => cut(w, 6, 1));
      const n = s.runs.length;
      cut(s.w, 7, 1);
      expect([cards(s.w), s.runs.length, s.left()]).toEqual(['Section 1: 2, Section 2: 6', n, []]);
      // Also when a row leaves in the same step.
      cutNext(s.w, 6, 1);
      key(s.w, 'd');
      expect([shown(s.w), cards(s.w), s.runs.length, s.left()]).toEqual(['7 6 5 4 3 2 1', 'Section 1: 2, Section 2: 5', n, []]);
      // The next one moves again.
      key(s.w, 'd');
      expect([cards(s.w), s.runs.length > n]).toEqual(['Section 1: 1, Section 2: 5', true]);
      s.w.dispose();
    });

    it('a card that is leaving is gone when another bundle comes on screen, and nothing of the cards is left there', () => {
      const s = moving(Array.from({ length: 10 }, (_, i) => mail(t(10 - i), i % 2 ? ['Work'] : [])), {}, (w) => cut(w, 10, 1));
      key(s.w, 'd');
      s.w.sched.advance(80);
      expect(cards(s.w)).toBe('Section 1: 1, Section 2: 9');
      click(s.w, bundleRow(s.w, 'label:Work'));
      expect([shown(s.w), s.left(), host(s.w).querySelectorAll('.tidings-card-layer').length]).toEqual(['9 7 5 3 1', [], 0]);
      s.w.dispose();
    });

    it('nothing moves for a user who asked for less motion, and a card without rows is just gone', () => {
      const s = moving(box(4), {}, (w) => cut(w, 4, 1));
      (doc(s.w).defaultView as unknown as { matchMedia: (q: string) => unknown }).matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
      key(s.w, 'd');
      expect([shown(s.w), cards(s.w), s.runs.length, s.left()]).toEqual(['3 2 1', 'Section 2: 3', 0, []]);
      s.w.dispose();
    });
  });
});

describe('a bundle cleared with one key', () => {
  /** Newest first. Work: 9, 7, 6. News: 8, 5. Club: 4. No label: 3, 2. */
  const MAILS = [['Work'], ['News'], ['Work'], ['Work'], ['News'], ['Club'], [], []].map((labels, i) => mail(t(9 - i), labels));
  const WORK = 'label:Work';
  /** Work is on screen, with the keys in the panel. */
  const inPanel = (o: AppWorldOptions = {}, mails: readonly Facts[] = MAILS): AppWorld => {
    const w = up(mails, o);
    key(w, 'ArrowLeft');
    // (From the whole inbox, which has no entry, the first step lands on Home.)
    key(w, 'ArrowDown');
    key(w, 'ArrowDown');
    expect(panel(w)).toContain('[Work:3]');
    return w;
  };
  const gone = (w: AppWorld): string => [...w.gmail.box.values()].filter((f) => f.trash).map((f) => num(f.id)).sort().join(' ');

  it.each([
    ['e', 'archive'],
    ['d', 'trash'],
  ])('%s with the keys in the panel: every conversation of the bundle on screen in one change, once however long it is held, and Gmail never hears it', (k, type) => {
    const w = inPanel();
    expect(key(w, k, { held: 8 })).toBe(false);
    expect([panel(w), header(w), shown(w), cursorAt(w), panelHasKeys(w), keysOn(w)]).toEqual(['Home: - [News:2] Club:1 None:2', 'News, 2 new', '8 5', '', true, ['label:News']]);
    w.sched.advance(5000);
    expect(did(w)).toBe(`${type} 9 7 6`);
    expect(k === 'e' ? archived(w) : gone(w)).toBe('6 7 9');
    expect(w.told).toEqual([]);
    w.dispose();
  });

  it('e e e clears one bundle after the other, each time the one that is lit, down to the mail with no label; the whole inbox is never cleared', () => {
    const w = inPanel();
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      key(w, 'e');
      seen.push(panel(w));
    }
    expect(seen).toEqual(['Home: - [News:2] Club:1 None:2', 'Home: - [Club:1] None:2', 'Home: - [None:2]', 'Home:', 'Home:']);
    w.sched.advance(8000);
    expect(did(w)).toBe('archive 9 7 6, archive 8 5, archive 4, archive 3 2');
    expect(archived(w)).toBe('2 3 4 5 6 7 8 9');
    w.dispose();
  });

  it('with the whole inbox on screen e and d do nothing in the panel, whatever is in it', () => {
    const w = up(MAILS);
    key(w, 'ArrowLeft');
    for (const k of ['e', 'd']) expect(key(w, k), k).toBe(false);
    w.sched.advance(3000);
    expect([did(w), panel(w)]).toEqual(['', 'Home: - Work:3 News:2 Club:1 None:2']);
    w.dispose();
  });

  it('#, Delete, Shift+E and Shift+D do nothing in the panel, and neither do the other keys that change mail', () => {
    const w = inPanel();
    expect(key(w, '#', { code: 'Digit3', shiftKey: true })).toBe(false);
    for (const k of ['Delete', 'Backspace', 's', '!']) expect(key(w, k), k).toBe(false);
    for (const k of ['e', 'E', 'd', 'D', 'I', 'U']) expect(key(w, k, { shiftKey: true }), k).toBe(false);
    w.sched.advance(3000);
    expect([did(w), panel(w)]).toEqual(['', 'Home: - [Work:3] News:2 Club:1 None:2']);
    // Caps Lock alone is no Shift.
    expect(key(w, 'E')).toBe(false);
    expect(panel(w)).toBe('Home: - [News:2] Club:1 None:2');
    w.dispose();
  });

  it('each of the two has an option of its own that turns it off: it does nothing then, Gmail does not get it, and the sheet of keys does not name it', () => {
    for (const [off, dead, alive] of [['archiveBundle', 'e', 'd'], ['trashBundle', 'd', 'e']] as const) {
      const w = inPanel({ prefs: { keysOff: [off] } });
      expect(key(w, dead), off).toBe(false);
      w.sched.advance(3000);
      expect([did(w), shown(w)], off).toEqual(['', '9 7 6']);
      key(w, '?', { shiftKey: true });
      const named = [...panelRoot(w).querySelectorAll('.sheet dt')].map((e) => e.textContent);
      expect([named.includes('Archive bundle'), named.includes('Trash bundle')], off).toEqual([off !== 'archiveBundle', off !== 'trashBundle']);
      key(w, '?', { shiftKey: true });
      expect(key(w, alive), off).toBe(false);
      expect(shown(w), off).toBe('8 5');
      // In our list the same letter is about a row, and has an option of its own.
      key(w, 'ArrowRight');
      w.sched.advance(1000);
      key(w, dead);
      expect(shown(w), off).toBe('5');
      w.dispose();
    }
  });

  it('is about the whole bundle, not about the rows that are ticked in it', () => {
    const w = inPanel();
    w.app.core.pick(t(7), true);
    key(w, 'ArrowLeft');
    key(w, 'e');
    expect([shown(w), w.app.core.view.picked]).toEqual(['8 5', []]);
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 9 7 6');
    w.dispose();
  });

  it('z brings the whole bundle back to its place in the panel and on screen, with its first row under the cursor, and the keys stay in the panel', () => {
    for (const ms of [0, 300, 2000, 6000]) {
      const w = inPanel();
      const { sched } = w;
      key(w, 'e');
      sched.advance(ms);
      expect(key(w, 'z')).toBe(false);
      expect([panel(w), header(w), shown(w), panelHasKeys(w), keysOn(w)], `${ms}ms`).toEqual(['Home: - [Work:3] News:2 Club:1 None:2', 'Work, 3 new', '9 7 6', true, [WORK]]);
      sched.advance(8000);
      expect([archived(w), panel(w)], `${ms}ms`).toEqual(['', 'Home: - [Work:3] News:2 Club:1 None:2']);
      key(w, 'ArrowRight');
      expect(cursorAt(w), `${ms}ms`).toBe('9');
      w.dispose();
    }
  });

  it('e e z z goes back the way it came; and z leaves the screen where it is once the user went on by themselves', () => {
    const w = inPanel();
    key(w, 'e');
    key(w, 'e');
    expect(panel(w)).toBe('Home: - [Club:1] None:2');
    key(w, 'z');
    expect(panel(w)).toBe('Home: - [News:2] Club:1 None:2');
    key(w, 'z');
    expect(panel(w)).toBe('Home: - [Work:3] News:2 Club:1 None:2');
    key(w, 'e');
    key(w, 'ArrowDown');
    expect(panel(w)).toBe('Home: - News:2 [Club:1] None:2');
    key(w, 'z');
    expect(panel(w)).toBe('Home: - Work:3 News:2 [Club:1] None:2');
    w.sched.advance(8000);
    expect(archived(w)).toBe('');
    w.dispose();
  });

  it('z after the last row of a bundle was archived in the list: that bundle is on screen again, the cursor on the row that came back', () => {
    const w = up(MAILS);
    click(w, bundleRow(w, 'label:News'));
    key(w, 'j');
    key(w, 'e');
    key(w, 'e');
    expect([panel(w), cursorAt(w)]).toEqual(['Home: - Work:3 [Club:1] None:2', '4']);
    key(w, 'z');
    expect([panel(w), shown(w), cursorAt(w), panelHasKeys(w)]).toEqual(['Home: - Work:3 [News:1] Club:1 None:2', '8', '8', false]);
    key(w, 'z');
    expect([panel(w), shown(w), cursorAt(w)]).toEqual(['Home: - Work:3 [News:2] Club:1 None:2', '8 5', '5']);
    w.dispose();
  });

  it('with going on to the next bundle turned off the screen stays on the emptied one, whatever emptied it', () => {
    const w = inPanel({ prefs: { autoAdvance: false } });
    key(w, 'e');
    expect([panel(w), header(w), shown(w), panelHasKeys(w)]).toEqual(['Home: - News:2 Club:1 None:2', 'Work, All clear', '', true]);
    // Nothing is in it for a second press.
    key(w, 'e');
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 9 7 6');
    // The last row of one, from the list.
    click(w, bundleRow(w, 'label:Club'));
    key(w, 'e');
    expect([panel(w), shown(w)]).toEqual(['Home: - News:2 None:2', '']);
    // In another tab, or on the phone.
    click(w, bundleRow(w, 'label:News'));
    for (const n of [8, 5]) w.gmail.elsewhere(t(n), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(3000);
    expect([panel(w), shown(w)]).toEqual(['Home: - None:2', '']);
    w.dispose();
  });

  it('e e e at the end of a bundle changes no mail the user has not seen: until the next rows have come in no key does in the list, and j, z and a pick still work', () => {
    const presses: [string, { shiftKey?: boolean; code?: string }?][] = [['e'], ['d'], ['#', { code: 'Digit3', shiftKey: true }], ['s'], ['I', { shiftKey: true }], ['U', { shiftKey: true }], ['l']];
    for (const [k, more] of presses) {
      // (Read already, for the key that marks unread.)
      const w = up(MAILS.map((f) => ({ ...f, unread: k !== 'U' })));
      click(w, bundleRow(w, 'label:Club'));
      w.sched.advance(1000);
      key(w, 'e');
      expect(shown(w), k).toBe('3 2');
      for (let ms = 0; ms < 480; ms += 60) {
        expect(key(w, k, more), k).toBe(false);
        w.sched.advance(60);
      }
      expect([shown(w), doc(w).getElementById(PICKER_ID)], k).toEqual(['3 2', null]);
      w.sched.advance(3000);
      expect(did(w), k).toBe('archive 4');
      // Now the user has seen them.
      key(w, k, more);
      w.sched.advance(3000);
      if (k === 'l') expect(doc(w).getElementById(PICKER_ID), k).not.toBeNull();
      else expect(did(w).startsWith('archive 4, '), k).toBe(true);
      w.dispose();
    }
    const w = up(MAILS);
    click(w, bundleRow(w, 'label:Club'));
    key(w, 'e');
    key(w, 'j');
    expect(cursorAt(w)).toBe('2');
    key(w, 'z');
    expect([shown(w), cursorAt(w)]).toEqual(['4', '4']);
    // Back where the user was: this row they have seen.
    key(w, 'e');
    expect(shown(w)).toBe('3 2');
    // Another bundle, picked by the user: they look at it.
    click(w, bundleRow(w, WORK));
    key(w, 'e');
    expect(shown(w)).toBe('7 6');
    w.dispose();
  });

  it("a second click on the button of a bundle's last row is not about the row that comes up under the mouse", () => {
    const w = up(MAILS);
    click(w, bundleRow(w, 'label:Club'));
    const press = (part: string): void => click(w, ours(w)[0]!.querySelector(part)!);
    press('li.brq');
    expect(shown(w)).toBe('3 2');
    w.sched.advance(300);
    press('li.brq');
    press('.T-KT');
    expect([shown(w), w.app.core.facts(t(3))!.starred]).toEqual(['3 2', false]);
    w.sched.advance(500);
    press('li.brq');
    expect(shown(w)).toBe('2');
    w.sched.advance(5000);
    expect(did(w)).toBe('archive 4, archive 3');
    w.dispose();
  });

  it('after a long bundle that is longer: the last of its rows leaves later, and so the next ones come in later', () => {
    const mails = [...Array.from({ length: 12 }, (_, i) => mail(t(30 - i), ['Work'])), mail(t(3), ['News']), mail(t(2), ['News'])];
    const w = up(mails);
    // (The rows have to stand somewhere for their motion to be told.)
    layout(w);
    (doc(w).defaultView!.HTMLElement.prototype as unknown as HTMLElement).animate = (() => ({ startTime: null, cancel() {} })) as unknown as HTMLElement['animate'];
    click(w, bundleRow(w, WORK));
    key(w, 'j');
    key(w, 'ArrowLeft');
    key(w, 'e');
    key(w, 'ArrowRight');
    expect([header(w), shown(w), cursorAt(w)]).toEqual(['News, 2 new', '3 2', '3']);
    // Ten rows were in sight: 240 + 9 x 28 for them to leave, and 260 for the next ones to come in.
    w.sched.advance(700);
    key(w, 'e');
    expect(shown(w)).toBe('3 2');
    w.sched.advance(120);
    key(w, 'e');
    expect(shown(w)).toBe('2');
    w.dispose();
  });

  it('with an email of it up, alone or beside our list, the bundle goes and the email with it', () => {
    for (const split of [false, true]) {
      const w = up(MAILS, { split });
      click(w, bundleRow(w, WORK));
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w), String(split)).toBe(split ? 'read-split' : 'read');
      w.app.core.zone('panel');
      key(w, 'e');
      expect([stage(w), shown(w), w.app.core.view.open, panelHasKeys(w)], String(split)).toEqual(['list', '8 5', null, true]);
      w.sched.advance(5000);
      expect(did(w), String(split)).toBe('archive 9 7 6');
      w.dispose();
    }
  });

  describe("the header's buttons for it", () => {
    const button = (w: AppWorld, name: string): HTMLButtonElement | null => host(w).querySelector('.tidings-head')!.shadowRoot!.querySelector(`[aria-label="${name}"]`);

    it.each([
      ['Archive all', 'archive'],
      ['Trash all', 'trash'],
    ])('%s does what the key in the panel does, and the keys stay where they were, with the panel or the list', (name, type) => {
      for (const zone of ['panel', 'list'] as const) {
        const w = inPanel();
        if (zone === 'list') key(w, 'ArrowRight');
        click(w, button(w, name)!);
        expect([panel(w), header(w), shown(w), panelHasKeys(w), cursorAt(w)], zone).toEqual(['Home: - [News:2] Club:1 None:2', 'News, 2 new', '8 5', zone === 'panel', zone === 'panel' ? '' : '8']);
        w.sched.advance(5000);
        expect(did(w), zone).toBe(`${type} 9 7 6`);
        key(w, 'z');
        expect([panel(w), panelHasKeys(w)], zone).toEqual(['Home: - [Work:3] News:2 Club:1 None:2', zone === 'panel']);
        w.dispose();
      }
    });

    it('a second click clears nothing before the next bundle is in sight: a double click is about one bundle', () => {
      const w = inPanel();
      const first = button(w, 'Trash all')!;
      click(w, first);
      w.sched.advance(200);
      click(w, first);
      expect(header(w)).toBe('News, 2 new');
      w.sched.advance(1000);
      expect(button(w, 'Trash all')).toBe(first);
      click(w, first);
      expect(header(w)).toBe('Club, 1 new');
      w.sched.advance(5000);
      expect(did(w)).toBe('trash 9 7 6, trash 8 5');
      w.dispose();
    });

    it('are there for the bundle of a label, not for the whole inbox nor for "No label", and not with nothing left in it', () => {
      const w = up(MAILS, { prefs: { autoAdvance: false } });
      const there = (): boolean => !!button(w, 'Archive all') && !!button(w, 'Trash all');
      expect([header(w), there()]).toEqual(['Inbox, 8 new', false]);
      click(w, bundleRow(w, 'nolabel'));
      expect([header(w), there()]).toEqual(['No label, 2 new', false]);
      click(w, bundleRow(w, WORK));
      expect([header(w), there()]).toEqual(['Work, 3 new', true]);
      click(w, button(w, 'Archive all')!);
      expect([header(w), there()]).toEqual(['Work, All clear', false]);
      w.dispose();
    });

    it('Enter and the space bar press the one the focus is on, and neither our list nor Gmail hears of it', () => {
      for (const k of ['Enter', ' ']) {
        const w = inPanel();
        key(w, 'ArrowRight');
        const b = button(w, 'Archive all')!;
        b.focus();
        // (What the browser does with the key by itself is let be: it presses the button.)
        const win = doc(w).defaultView!;
        const down = new win.KeyboardEvent('keydown', { key: k, code: k === ' ' ? 'Space' : k, bubbles: true, cancelable: true, composed: true });
        b.dispatchEvent(down as unknown as Event);
        w.sched.advance(100);
        expect([down.defaultPrevented, w.app.core.view.open, shown(w)], k).toEqual([false, null, '9 7 6']);
        w.dispose();
      }
    });
  });
});

describe('our list in cards', () => {
  it('has a heading over the rows of each card, and nothing but rows among its rows', () => {
    const w = up([m(7), m(6), m(5), m(4), mail(t(3), ['Work']), mail(t(2), ['Work']), mail(t(1), ['Work'])]);
    cut(w, 5, 4, 1);
    expect([shown(w), cards(w)]).toEqual(['7 6 5 4 3 2 1', 'Section 1: 3, Section 2: 1, Section 3: 3']);
    const body = ours(w)[0]!.parentElement!;
    expect([...body.children]).toEqual(ours(w));
    expect(ours(w).map((r) => r.getAttribute(FIRST))).toEqual(['top', null, null, 'next', 'next', null, null]);
    // The cursor goes from the last row of a card to the first of the next.
    for (let i = 0; i < 4; i++) key(w, 'j');
    expect(cursorAt(w)).toBe('3');
    // A bundle is one plain list, and nothing of the cards is left there.
    click(w, bundleRow(w, 'label:Work'));
    expect([shown(w), cards(w), host(w).querySelectorAll(`[${FIRST}], .tidings-card-layer, .tidings-carded`).length]).toEqual(['3 2 1', '', 0]);
    w.dispose();
  });

  it('a row Gmail draws anew keeps the room for the heading above it, and a card nobody has rows of is not there', () => {
    const w = up(box(4));
    cut(w, 5, 3, 1);
    expect(cards(w)).toBe('Section 2: 2, Section 3: 2');
    w.gmail.reword(t(4), 'Now at five');
    w.sched.advance(100);
    expect([ours(w)[0]!.textContent!.includes('Now at five'), ours(w)[0]!.getAttribute(FIRST)]).toEqual([true, 'top']);
    w.dispose();
  });

  it('a click on a heading or between two cards does nothing; ticks, stars and the buttons of a row work as in a plain list', () => {
    const w = up(box(5));
    cut(w, 4, 1);
    const body = ours(w)[0]!.parentElement!;
    click(w, body);
    click(w, host(w).querySelector('[role="heading"]')!);
    expect([stage(w), cursorAt(w), w.app.core.view.picked.length, w.app.core.view.open]).toEqual(['list', '5', 0, null]);
    click(w, ours(w)[2]!.querySelector('td.oZ-x3')!);
    expect([w.app.core.view.picked, ours(w)[2]!.classList.contains('x7')]).toEqual([[t(3)], true]);
    click(w, ours(w)[3]!.querySelector('td.apU')!);
    expect(w.app.core.facts(t(2))!.starred).toBe(true);
    click(w, ours(w)[1]!);
    expect(w.app.core.view.open).toBe(t(4));
    w.dispose();
  });

  it('with the keys in the panel no row is marked', () => {
    const w = up(box(5));
    cut(w, 4, 1);
    key(w, 'ArrowLeft');
    expect([panelHasKeys(w), cursorAt(w)]).toEqual([true, '']);
    key(w, 'ArrowRight');
    expect(cursorAt(w)).toBe('5');
    w.dispose();
  });

  it("the cursor's row comes into sight, the first row of a card with its heading, and the rows around are drawn", () => {
    const w = up(box(60));
    cut(w, 41, 21, 1);
    const g = layout(w);
    key(w, 'j');
    expect(counted(w)).toBe('40px');
    // Down: each row that is not in sight comes to the lower edge, and the others leave the list as it is.
    let was = g.scrolled();
    for (let i = 0; i < 58; i++) {
      key(w, 'j');
      w.sched.advance(300);
      const n = Number(cursorAt(w));
      const at = g.at(n)!;
      expect([at >= 0, at <= SIGHT - 40, g.scrolled() === was || at === SIGHT - 40 - (n === 1 ? 24 : 0)], String(n)).toEqual([true, true, true]);
      was = g.scrolled();
      // Every row in sight is drawn.
      const drawn = ours(w).filter((r) => r.hasAttribute(NEAR)).map((r) => Number(num(r.getAttribute(ROW))));
      const inSight = Array.from({ length: 60 }, (_, x) => 60 - x).filter((x) => g.at(x)! > -40 && g.at(x)! < SIGHT);
      expect(inSight.filter((x) => !drawn.includes(x)), String(n)).toEqual([]);
      expect(drawn.length, String(n)).toBeLessThan(18);
    }
    expect(cursorAt(w)).toBe('1');
    // And up: the first row of a card has its heading in sight above it.
    for (let i = 0; i < 59; i++) {
      key(w, 'k');
      w.sched.advance(300);
      const n = Number(cursorAt(w));
      expect([g.at(n)! >= ([40, 20, 60].includes(n) ? 44 : 0), g.at(n)! <= SIGHT - 40], String(n)).toEqual([true, true]);
    }
    expect(g.scrolled()).toBe(0);
    // Also when that row was in sight already, right at the top, and only its heading was not.
    for (let i = 0; i < 21; i++) key(w, 'j');
    w.sched.advance(300);
    host(w).querySelector<HTMLElement>('.tf')!.scrollTop = 20 * 40 + 112;
    expect([cursorAt(w), g.at(40)]).toEqual(['39', 0]);
    key(w, 'k');
    expect([cursorAt(w), g.at(40)]).toEqual(['40', 44]);
    w.dispose();
  });

  it('beside an email the row the user is on stays where it stands, and the cards are counted by the height the rows have then', () => {
    const w = up(box(60), { split: true });
    cut(w, 41, 21, 1);
    const g = layout(w);
    const high = (): string => host(w).querySelector<HTMLElement>('.tidings-carded')!.style.getPropertyValue(ROW_HIGH);
    // (No empty pane beside the list while no email is up: the rows are on one line until then.)
    for (let i = 0; i < 40; i++) key(w, 'j');
    for (let i = 0; i < 4; i++) key(w, 'k');
    w.sched.advance(300);
    const at = g.at(24);
    expect([cursorAt(w), narrow(w), high(), at! > 100]).toEqual(['24', false, '40px', true]);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([stage(w), narrow(w), high(), g.at(24)]).toEqual(['read-split', true, '80px', at]);
    key(w, 'u');
    expect([narrow(w), high(), g.at(24)]).toEqual([false, '40px', at]);
    w.dispose();
  });

  it('Gmail draws its rows at another height while the tab is open (another density): the list is counted by that, and the cursor stays where it stands', () => {
    const w = up(box(60));
    cut(w, 41, 21, 1);
    const g = layout(w);
    const high = (): string => host(w).querySelector<HTMLElement>('.tidings-carded')!.style.getPropertyValue(ROW_HIGH);
    // At the top of the list nothing is scrolled: only the rows are others.
    key(w, 'j');
    g.dense(12);
    expect([high(), counted(w), g.scrolled(), near(w)]).toEqual(['28px', '28px', 0, '60 to 45']);
    g.dense(0);
    expect([high(), g.scrolled(), near(w)]).toEqual(['40px', 0, '60 to 49']);
    // Further down: the row the cursor is on, in sight, stays there.
    for (let i = 0; i < 30; i++) key(w, 'j');
    for (let i = 0; i < 3; i++) key(w, 'k');
    w.sched.advance(300);
    const at = g.at(32);
    expect([cursorAt(w), at! > 40, at! < SIGHT - 40]).toEqual(['32', true, true]);
    g.dense(12);
    expect([high(), g.at(32)]).toEqual(['28px', at]);
    // Scrolled away from the cursor: what is in sight stays, by the first row there.
    host(w).querySelector<HTMLElement>('.tf')!.scrollTop = 44 + 28 * 5;
    expect([g.at(55), g.at(32)! > SIGHT]).toEqual([0, true]);
    g.dense(4);
    expect([high(), g.at(55)]).toEqual(['36px', 0]);
    w.dispose();
  });

  it('after an email the list stands as it did before it, wherever the rows beside the email were scrolled to: with j and k back to the same row too', () => {
    const w = up(box(60), { split: true });
    const g = layout(w);
    const done = quietly(w);
    toInbox(w);
    for (let i = 0; i < 40; i++) key(w, 'j');
    for (let i = 0; i < 4; i++) key(w, 'k');
    w.sched.advance(300);
    // The row under the cursor stands in the lower part of the list: beside the email j has to scroll for the next one.
    for (let i = 0; i < 8; i++) key(w, 'j');
    w.sched.advance(300);
    const [n, at, scrolled] = [Number(cursorAt(w)), g.at(Number(cursorAt(w))), g.scrolled()];
    const read = (...keys: string[]): void => {
      key(w, 'Enter');
      w.sched.advance(3000);
      const before = g.scrolled();
      for (const k of keys) key(w, k), w.sched.advance(1000);
      expect([stage(w), narrow(w), g.scrolled() !== before]).toEqual(['read-split', true, keys.length > 0]);
      key(w, 'Escape');
      w.sched.advance(1000);
    };
    read();
    expect([cursorAt(w), g.at(n), g.scrolled()]).toEqual([String(n), at, scrolled]);
    read('j', 'j', 'j', 'k', 'k', 'k');
    expect([cursorAt(w), g.at(n), g.scrolled()]).toEqual([String(n), at, scrolled]);
    // On to a row that was not in sight then: that one stays where it is.
    for (const k of ['Enter', ...'jjjjjjjj']) key(w, k), w.sched.advance(1000);
    const [on, there] = [cursorAt(w), g.at(Number(cursorAt(w)))];
    key(w, 'Escape');
    w.sched.advance(1000);
    expect([cursorAt(w), g.at(Number(on))]).toEqual([on, there]);
    done();
    w.dispose();
  });
});
