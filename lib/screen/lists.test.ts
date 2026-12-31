/**
 * Beside Gmail's own lists (Sent, a label, a search, Trash): the way from
 * them into our panel and back, what our few keys do there, and Gmail's g
 * and a letter from everywhere. On the page made for tests, with Gmail's
 * own keys turned on in its settings (lib/fakepage/ownLists.ts has them).
 */
import { describe, expect, it } from 'vitest';
import { labelView, type Facts, type ThreadId } from '../core/types';
import { PANEL_ID, STAGE } from '../engine/column';
import { cleanHash } from '../engine/dom';
import { inTrashOrSpam } from '../engine/theirs';
import { longId } from '../engine/token';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const WORK = 'label:Work';
const NEWS = 'label:News';
const m = (n: number, more: Partial<Facts> = {}, ...labels: string[]): Facts => mail(t(n), labels, more);
/** Six in the inbox, three under Work, two under News, and three that are not in it (what Sent has first). */
const MAILS = [m(9, { inbox: false }), m(8, { inbox: false }), m(7, { inbox: false }), m(6, {}, 'Work'), m(5, {}, 'Work'), m(4), m(3, {}, 'News'), m(2, {}, 'News'), m(1, {}, 'Work')];

/** The app with Gmail's keys turned on, its inbox read. */
function up(o: AppWorldOptions & { off?: boolean } = {}, mails: readonly Facts[] = MAILS): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.gmail.keys = !o.off;
  w.sched.advance(10_000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
const shown = (w: AppWorld): string => [...doc(w).querySelectorAll(`#tidings-list [${ROW}]`)].map((r) => r.getAttribute(ROW)!.replace('thread-f:', '')).join(' ');
const root = (w: AppWorld): ShadowRoot => doc(w).getElementById(PANEL_ID)!.shadowRoot!;
const hasKeys = (w: AppWorld): boolean => root(w).querySelector('aside')!.classList.contains('focused');
/** The bundle that is lit in the panel, and has the keys. */
const lit = (w: AppWorld): string => [...root(w).querySelectorAll('.bun.on, .bun.cur')].map((r) => r.getAttribute('data-key') + (r.classList.contains('cur') ? '' : ' (no keys)')).join(', ');
const view = (w: AppWorld): HTMLElement => doc(w).querySelector<HTMLElement>('div[role="main"]')!;
/** Gmail's own list on show: its rows, the one under its cursor in brackets, a ticked one with a star. */
const theirs = (w: AppWorld): string => w.gmail.own.says(view(w));
/** What was done to mail in Gmail, by its own keys or ours. */
const asked = (w: AppWorld): string[] => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => id.replace('thread-f:', '')).join(' ')}`);

/**
 * The user presses a key and lets go of it, with the numbers the browser
 * gives it, by the clock of the test. Returns whether Gmail heard of it:
 * all of a key, or none.
 */
function key(w: AppWorld, k: string, o: { shift?: boolean; on?: Element; held?: number; code?: string } = {}): boolean {
  const win = doc(w).defaultView!;
  const letter = /^[a-z]$/i.test(k);
  const n = letter ? k.toUpperCase().charCodeAt(0) : k === '#' ? 51 : 0;
  const types = ['keydown', 'keypress', ...Array.from({ length: o.held ?? 0 }, () => ['keydown', 'keypress']).flat(), 'keyup'];
  let heard = 0;
  // (What our side presses for Gmail is not the user's: another key, always.)
  const hear = (e: Event): void => void ((e as KeyboardEvent).key === k && heard++);
  for (const type of new Set(types)) doc(w).addEventListener(type, hear);
  types.forEach((type, i) => {
    const num = type === 'keypress' ? k.charCodeAt(0) : n;
    const e = new win.KeyboardEvent(type, { key: k, code: o.code ?? (letter ? 'Key' + k.toUpperCase() : k), keyCode: num, shiftKey: !!o.shift, repeat: i > 1 && type !== 'keyup', bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(e, 'timeStamp', { value: w.sched.now });
    (o.on ?? doc(w).body).dispatchEvent(e as unknown as Event);
  });
  for (const type of new Set(types)) doc(w).removeEventListener(type, hear);
  expect([0, types.length], `${k}: Gmail heard ${heard} of it`).toContain(heard);
  return heard > 0;
}
const keys = (w: AppWorld, ...all: string[]): boolean[] => all.map((k) => key(w, k));
/** Gmail goes to a view of its own and has it on show. */
function goTo(w: AppWorld, hash: string): void {
  w.gmail.visit(hash);
  w.sched.advance(3000);
  expect(stage(w)).toBe('native');
}
function mouse(w: AppWorld, at: Element, type: string): void {
  const win = doc(w).defaultView!;
  at.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
}
/** Something of Gmail's that can be seen: the page has no layout here. */
function put(w: AppWorld, html: string, into: Element = doc(w).body): HTMLElement {
  into.insertAdjacentHTML('beforeend', html);
  const el = into.lastElementChild as HTMLElement;
  el.getBoundingClientRect = () => ({ height: 100, width: 100 }) as DOMRect;
  el.style.visibility = 'visible';
  return el;
}

describe('g and a letter', () => {
  it.each([
    ['our list', false],
    ['the panel', false],
    ['an email', false],
    ['our list', true],
    ['the panel', true],
    ['an email', true],
  ])('goes where Gmail goes by them, from %s (split layout: %s)', (from, split) => {
    for (const [letter, to] of [['t', 'sent'], ['d', 'drafts'], ['s', 'starred'], ['a', 'all']] as const) {
      const w = up({ split });
      if (from === 'the panel') key(w, 'ArrowLeft');
      if (from === 'an email') keys(w, 'j', 'Enter');
      w.sched.advance(3000);
      expect(keys(w, 'g', letter)).toEqual([true, true]);
      w.sched.advance(3000);
      expect([w.gmail.address, stage(w)], `g ${letter}`).toEqual([to, 'native']);
      // Nothing was deleted, starred or ticked on the way, and the keys are with what Gmail shows now.
      expect([asked(w), w.app.core.view.picked, hasKeys(w)], `g ${letter}`).toEqual([[], [], false]);
      w.dispose();
    }
  });

  it('i is the whole inbox, from our list, from an email and from a view of its own, and also with its keys turned off', () => {
    for (const off of [false, true])
      for (const from of ['bundle', 'email', 'sent']) {
        const w = up({ off });
        w.app.core.show(NEWS, 'list');
        if (from === 'email') key(w, 'Enter');
        if (from === 'sent') goTo(w, 'sent');
        w.sched.advance(3000);
        const steps = w.gmail.history.length;
        expect(keys(w, 'g', 'i')).toEqual([true, true]);
        w.sched.advance(3000);
        expect([w.gmail.address, stage(w), shown(w)], `${from}, ${off ? 'keys off' : 'keys on'}`).toEqual(['inbox', 'list', '6 5 4 3 2 1']);
        // The browser's Back leads to where the user was.
        if (from === 'sent') expect([w.gmail.history.length, w.gmail.history[w.gmail.step - 1]!.hash]).toEqual([steps + 1, 'sent']);
        w.dispose();
      }
  });

  it("i from a view of Gmail's own is a step of the tab's by itself: the browser's Back leads from an email to our list first, and from there to that view", () => {
    const w = up();
    goTo(w, 'sent');
    keys(w, 'g', 'i');
    w.sched.advance(3000);
    // Two emails, one after the other: the step of the first is the second's too.
    for (const _ of [1, 2]) {
      key(w, 'Enter');
      w.sched.advance(3000);
      key(w, 'Escape');
      w.sched.advance(3000);
    }
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([stage(w), w.gmail.history.slice(-3).map((h) => h.hash)]).toEqual(['read', ['sent', 'inbox', w.gmail.address]]);
    // Also from the next email, opened after that way back.
    for (const _ of [1, 2]) {
      w.gmail.browserBack();
      w.sched.advance(3000);
      expect([stage(w), w.app.core.view.open, w.gmail.address]).toEqual(['list', null, 'inbox']);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w)).toBe('read');
    }
    for (const at of ['inbox', 'sent']) {
      w.gmail.browserBack();
      w.sched.advance(3000);
      expect([stage(w), w.gmail.address]).toEqual([at === 'inbox' ? 'list' : 'native', at]);
    }
    w.dispose();
  });

  it("after a view of Gmail's own from the menu of our panel, too, the browser's Back leads from an email to our list, not to the email read before", () => {
    const w = up();
    key(w, 'Enter');
    w.sched.advance(3000);
    mouse(w, root(w).querySelector('.dots')!, 'click');
    mouse(w, root(w).querySelector('.mi')!, 'click');
    w.sched.advance(3000);
    expect([stage(w), w.gmail.address]).toEqual(['native', 'starred']);
    mouse(w, root(w).querySelector(`[data-key="${NEWS}"]`)!, 'click');
    w.sched.advance(3000);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([stage(w), w.app.core.view.open]).toEqual(['read', t(3)]);
    w.gmail.browserBack();
    w.sched.advance(3000);
    expect([stage(w), w.app.core.view.open, w.gmail.address]).toEqual(['list', null, 'inbox']);
    w.dispose();
  });

  it("i calls off Gmail's way to something it does not get to: our list stands there all the while, and what is done on it is told again", () => {
    const w = up({ off: true, quirks: { stalls: 1 } });
    w.gmail.visit('search/in%3Asent');
    w.sched.advance(2000);
    expect([w.gmail.address, stage(w)]).toEqual(['search/in%3Asent', 'list']);
    key(w, 'e');
    w.sched.advance(2000);
    expect(asked(w)).toEqual([]);
    keys(w, 'g', 'i');
    w.sched.advance(2000);
    expect([w.gmail.address, stage(w), asked(w)]).toEqual(['inbox', 'list', ['archive 6']]);
    w.dispose();
  });

  it("a is Gmail's list of all mail from an email that is not in the inbox too: nobody is taken home from there, as they are after Gmail's own Back", () => {
    const w = up({ home: true }, [m(4), m(3), m(2, { inbox: false, starred: true })]);
    w.sched.advance(10_000);
    // The keys first: the way back after the next time is home again.
    for (const [how, to] of [['g a', 'all'], ["Gmail's Back", 'inbox']] as const) {
      w.gmail.wanted = t(2);
      w.app.core.open(t(2));
      w.sched.advance(5000);
      expect([w.gmail.address, stage(w)], how).toEqual(['all/' + longId(t(2)), 'read']);
      if (how === 'g a') expect(keys(w, 'g', 'a')).toEqual([true, true]);
      else for (const type of ['mousedown', 'mouseup']) mouse(w, doc(w).querySelector('div.aeH [act="19"]')!, type);
      w.sched.advance(5000);
      expect([w.gmail.address, stage(w), w.app.core.view.open], how).toEqual([to, to === 'all' ? 'native' : 'list', null]);
      w.gmail.visit('inbox');
      w.sched.advance(5000);
    }
    w.dispose();
  });

  it('is never one of our keys: a letter that leads nowhere does nothing at all, and l does not open our label picker', () => {
    for (const from of ['list', 'panel', 'email']) {
      const w = up();
      w.app.core.show(WORK, 'list');
      if (from === 'panel') key(w, 'ArrowLeft');
      if (from === 'email') key(w, 'Enter');
      w.sched.advance(3000);
      const was = [stage(w), shown(w), w.app.core.view.open, w.app.core.view.cursor, hasKeys(w)];
      for (const letter of ['e', '#', 'x', 'j', 'u', 'z', 'r', 'p']) expect(keys(w, 'g', letter), `${from}, g ${letter}`).toEqual([true, false]);
      expect(keys(w, 'g', 'l')).toEqual([true, true]);
      w.sched.advance(3000);
      expect([stage(w), shown(w), w.app.core.view.open, w.app.core.view.cursor, hasKeys(w)], from).toEqual(was);
      expect([asked(w), w.gmail.own.heard], from).toEqual([[], ['g l']]);
      expect(doc(w).getElementById('tidings-picker')).toBeNull();
      w.dispose();
    }
  });

  it('counts for a second: after that, after another key, or typed with Shift, the letter is ours again', () => {
    const w = up();
    key(w, 'g');
    w.sched.advance(990);
    expect(key(w, 'x')).toBe(false);
    expect(w.app.core.view.picked).toEqual([]);
    key(w, 'g');
    w.sched.advance(1010);
    expect(key(w, 'x')).toBe(false);
    expect(w.app.core.view.picked).toEqual([t(6)]);
    // An arrow ends it, and moves as ever.
    keys(w, 'g', 'ArrowDown', 'x');
    expect([w.app.core.view.cursor, w.app.core.view.picked]).toEqual([t(5), [t(6), t(5)]]);
    // (Shift+G is no g.)
    key(w, 'G', { shift: true });
    key(w, 'x');
    expect(w.app.core.view.picked).toEqual([t(6)]);
    w.dispose();
  });

  it('is taken back by Escape, which does nothing else then: the email stays, the keys stay with the panel', () => {
    const w = up();
    key(w, 'Enter');
    w.sched.advance(3000);
    keys(w, 'g', 'Escape');
    w.sched.advance(1000);
    expect([stage(w), w.app.core.view.open]).toEqual(['read', t(6)]);
    // The next one closes it.
    key(w, 'Escape');
    expect(stage(w)).toBe('list');
    keys(w, 'ArrowLeft', 'g', 'Escape');
    expect(hasKeys(w)).toBe(true);
    key(w, 'Escape');
    expect(hasKeys(w)).toBe(false);
    w.dispose();
  });

  it('stays what it was when it went down for as long as it is held', () => {
    const w = up();
    key(w, 'j');
    // k is Gmail's Tasks after a g, and our cursor does not move by it, however often it comes.
    key(w, 'g');
    expect(key(w, 'k', { held: 3 })).toBe(true);
    expect(w.app.core.view.cursor).toBe(t(5));
    // j leads nowhere.
    key(w, 'g');
    expect(key(w, 'j', { held: 3 })).toBe(false);
    expect(w.app.core.view.cursor).toBe(t(5));
    w.dispose();
  });

  it('is typed as any letters are where something is typed', () => {
    const w = up();
    const box = doc(w).querySelector('input')!;
    expect(['g', 'x', 'g'].map((k) => key(w, k, { on: box }))).toEqual([true, true, true]);
    // (And a g typed there is none for the list.)
    expect(key(w, 'x')).toBe(false);
    expect(w.app.core.view.picked).toEqual([t(6)]);
    w.dispose();
  });
});

describe("from Gmail's own list into our panel, and back", () => {
  it('the left arrow gives our panel the keys, with the bundle that was on screen last lit, and the right arrow and Escape give them back', () => {
    const w = up();
    w.app.core.show(NEWS, 'list');
    goTo(w, 'sent');
    expect([lit(w), hasKeys(w), theirs(w)]).toEqual(['', false, '[9] 8 7 6 3']);
    for (const back of ['ArrowRight', 'Escape']) {
      expect(key(w, 'ArrowLeft')).toBe(false);
      expect([lit(w), hasKeys(w), stage(w), w.gmail.address]).toEqual([NEWS, true, 'native', 'sent']);
      expect(key(w, back)).toBe(false);
      expect([lit(w), hasKeys(w), stage(w), w.gmail.address]).toEqual(['', false, 'native', 'sent']);
      // Its own keys are its own again.
      expect(key(w, 'j')).toBe(true);
    }
    expect(theirs(w)).toBe('9 8 [7] 6 3');
    w.dispose();
  });

  it('the arrows there bring the bundles on screen in the place of its list, at once', () => {
    for (const [k, on, rows] of [['ArrowDown', 'nolabel', '4'], ['j', 'nolabel', '4'], ['ArrowUp', WORK, '6 5 1'], ['k', WORK, '6 5 1'], ['End', 'nolabel', '4'], ['Home', 'home', '']] as const) {
      const w = up();
      w.app.core.show(NEWS, 'list');
      goTo(w, 'sent');
      key(w, 'ArrowLeft');
      expect(key(w, k), k).toBe(false);
      expect([lit(w), hasKeys(w), w.gmail.address], k).toEqual([on, true, 'inbox']);
      if (rows) expect([stage(w), shown(w)], k).toEqual(['list', rows]);
      w.dispose();
    }
  });

  it('Enter there brings the lit one on screen, with the keys in its list', () => {
    const w = up();
    w.app.core.show(NEWS, 'list');
    goTo(w, 'sent');
    keys(w, 'ArrowLeft', 'Enter');
    expect([stage(w), shown(w), hasKeys(w), w.gmail.address]).toEqual(['list', '3 2', false, 'inbox']);
    key(w, 'j');
    expect(w.app.core.view.cursor).toBe(t(2));
    w.dispose();
  });

  it('unfolds a panel that is folded, and takes no key that is about a row', () => {
    const w = up({ prefs: { collapsed: true } });
    goTo(w, 'sent');
    key(w, 'ArrowLeft');
    expect(doc(w).documentElement.getAttribute('data-tidings-panel')).toBe('wide');
    for (const k of ['x', 's', '#']) expect(key(w, k), k).toBe(false);
    for (const k of ['E', 'D']) expect(key(w, k, { shift: true }), k).toBe(false);
    w.sched.advance(2000);
    expect([theirs(w), asked(w), w.gmail.own.heard]).toEqual(['[9] 8 7 6 3', [], []]);
    w.dispose();
  });

  it('e and d there are about the whole bundle that is lit, on screen in the place of its list', () => {
    for (const [k, op] of [['e', 'archive'], ['d', 'trash']] as const) {
      const w = up();
      w.app.core.show(NEWS, 'list');
      goTo(w, 'sent');
      keys(w, 'ArrowLeft', k);
      expect([stage(w), lit(w)], k).toEqual(['list', 'nolabel']);
      w.sched.advance(10_000);
      expect(asked(w), k).toEqual([`${op} 3 2`]);
      w.dispose();
    }
    // Turned off, they do nothing, and Gmail's list does not hear of them either.
    const w = up({ prefs: { keysOff: ['archiveBundle', 'trashBundle'] } });
    goTo(w, 'sent');
    expect(keys(w, 'ArrowLeft', 'e', 'd')).toEqual([false, false, false]);
    w.sched.advance(3000);
    expect([stage(w), asked(w)]).toEqual(['native', []]);
    w.dispose();
  });

  it('the keys are Gmail\'s again when it shows another view, and when the mouse goes down in it', () => {
    const w = up();
    goTo(w, 'sent');
    key(w, 'ArrowLeft');
    // (Of a mouse on something in our panel the page sees the panel.)
    mouse(w, doc(w).getElementById(PANEL_ID)!, 'mousedown');
    expect(hasKeys(w)).toBe(true);
    mouse(w, view(w), 'mousedown');
    expect(hasKeys(w)).toBe(false);
    key(w, 'ArrowLeft');
    goTo(w, 'starred');
    expect(hasKeys(w)).toBe(false);
    // From the panel in our own list too.
    w.gmail.visit('inbox');
    w.sched.advance(3000);
    key(w, 'ArrowLeft');
    expect(hasKeys(w)).toBe(true);
    goTo(w, 'sent');
    expect([hasKeys(w), lit(w)]).toEqual([false, '']);
    w.dispose();
  });

  it('a list of Gmail\'s with nothing in it: the arrows down and up go on in the panel', () => {
    const w = up();
    w.app.core.show(NEWS, 'list');
    goTo(w, 'label/Nothing');
    expect(key(w, 'ArrowDown')).toBe(false);
    expect([lit(w), hasKeys(w), stage(w), shown(w)]).toEqual(['nolabel', true, 'list', '4']);
    w.dispose();
  });

  it('is not taken from Gmail\'s own menu at the left', () => {
    const w = up();
    goTo(w, 'sent');
    const link = doc(w).querySelector<HTMLElement>('.aeN a')!;
    link.focus();
    for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'e', '#']) expect(key(w, k, { on: link }), k).toBe(true);
    w.sched.advance(500);
    expect([hasKeys(w), asked(w)]).toEqual([false, []]);
    w.dispose();
  });
});

describe("what is in Gmail's own lists", () => {
  it('the arrows down and up move its cursor from the page itself, the right arrow opens its email, and the left arrow, Escape and u close that for the list it came from', () => {
    for (const back of ['ArrowLeft', 'Escape', 'u']) {
      const w = up();
      goTo(w, 'sent');
      expect(keys(w, 'ArrowDown', 'ArrowDown', 'ArrowUp')).toEqual([false, false, false]);
      expect(theirs(w)).toBe('9 [8] 7 6 3');
      expect(key(w, 'ArrowRight')).toBe(false);
      w.sched.advance(3000);
      expect([stage(w), w.gmail.address.replace(/\/.*/, ''), w.gmail.opened]).toEqual(['native', 'sent', t(8)]);
      expect(key(w, back)).toBe(false);
      w.sched.advance(3000);
      expect([stage(w), w.gmail.address, theirs(w)], back).toEqual(['native', 'sent', '9 [8] 7 6 3']);
      // From the list the left arrow goes on into the panel.
      key(w, 'ArrowLeft');
      expect(hasKeys(w)).toBe(true);
      w.dispose();
    }
  });

  it.each(['Escape', 'u'])('closes an email also with Gmail\'s keys turned off: %s', (back) => {
    const w = up({ off: true });
    goTo(w, 'sent');
    mouse(w, view(w).querySelector('tr.zA .bog')!, 'click');
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(9));
    key(w, back);
    w.sched.advance(3000);
    expect([stage(w), w.gmail.address, w.gmail.opened]).toEqual(['native', 'sent', null]);
    w.dispose();
  });

  it.each(['sent', 'drafts', 'starred', 'search/lunch', 'label/Work'])("in the list of %s u is Gmail's own, and there is nothing it could go back from", (hash) => {
    const w = up();
    goTo(w, hash);
    const was = theirs(w);
    expect(key(w, 'u')).toBe(true);
    w.sched.advance(3000);
    expect([theirs(w), asked(w), w.gmail.address, hasKeys(w)]).toEqual([was, [], hash, false]);
    w.dispose();
  });

  it('in the split layout: down and up bring the next email into the pane, the left arrow empties it', () => {
    const w = up({ split: true });
    goTo(w, 'sent');
    const inPane = (): string | null => view(w).querySelector('h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
    key(w, 'ArrowRight');
    w.sched.advance(500);
    expect(inPane()).toBe(t(9));
    expect(keys(w, 'ArrowDown', 'ArrowDown', 'ArrowUp')).toEqual([false, false, false]);
    w.sched.advance(500);
    expect([inPane(), theirs(w)]).toEqual([t(8), '9 [8] 7 6 3']);
    key(w, 'ArrowLeft');
    w.sched.advance(500);
    expect([inPane(), hasKeys(w), stage(w)]).toEqual([null, false, 'native']);
    key(w, 'ArrowLeft');
    expect(hasKeys(w)).toBe(true);
    w.dispose();
  });

  it("x, s, l and z are Gmail's own there, and so are e and # with rows ticked", () => {
    const w = up();
    goTo(w, 'label/Work');
    expect(keys(w, 'x', 'j', 'x', 'e')).toEqual([true, true, true, true]);
    expect(asked(w)).toEqual(['archive 6 5']);
    expect(keys(w, 's', 'l', 'z', 'j', 'x', '#')).toEqual([true, true, true, true, true, true]);
    w.sched.advance(500);
    expect([asked(w), theirs(w)]).toEqual([['archive 6 5', 'trash 1'], '6 [5]']);
    // (Nothing of it went through the core: it is Gmail's own doing.)
    expect(w.gmail.own.heard).toEqual(['x', 'j', 'x', 'e', 'j', 'x', '#']);
    w.dispose();
  });

  it("e and # are about the row under Gmail's cursor where none is ticked: its own keys do nothing with it", () => {
    const w = up();
    goTo(w, 'label/Work');
    // (A label's list keeps what is archived. Held down it is done once.)
    expect(key(w, 'e', { held: 3 })).toBe(false);
    w.sched.advance(500);
    expect([asked(w), theirs(w)]).toEqual([['archive 6'], '[6] 5 1']);
    key(w, 'j');
    expect(key(w, '#', { shift: true })).toBe(false);
    w.sched.advance(500);
    expect([asked(w), theirs(w), w.gmail.own.heard]).toEqual([['archive 6', 'trash 5'], '6 [1]', ['j']]);
    w.dispose();
    // Turned off they are Gmail's.
    const off = up({ prefs: { keysOff: ['archiveRow', 'deleteRow'] } });
    goTo(off, 'label/Work');
    expect(keys(off, 'e', '#')).toEqual([true, true]);
    off.sched.advance(500);
    expect(asked(off)).toEqual([]);
    off.dispose();
  });

  it('what e did there is a change like any other for us: the mail is gone from our list and its bundle at once, and z brings it back', () => {
    const w = up();
    goTo(w, 'label/Work');
    key(w, 'e');
    w.sched.advance(1);
    // (Its bundle in the panel beside it counts one less at once.)
    expect(w.app.core.rows(labelView('Work'))).toEqual([t(5), t(1)]);
    w.sched.advance(500);
    w.gmail.visit('inbox');
    w.sched.advance(3000);
    expect([asked(w), shown(w)]).toEqual([['archive 6'], '5 4 3 2 1']);
    expect(key(w, 'z')).toBe(false);
    w.sched.advance(8000);
    expect([shown(w), w.gmail.box.get(t(6))!.inbox]).toEqual(['6 5 4 3 2 1', true]);
    w.dispose();
  });

  it('d deletes what Gmail\'s own keys are about: the row under its cursor, the ticked rows, the email that is up', () => {
    const w = up();
    goTo(w, 'sent');
    expect(key(w, 'd')).toBe(false);
    w.sched.advance(500);
    expect([asked(w), theirs(w)]).toEqual([['trash 9'], '[8] 7 6 3']);
    keys(w, 'x', 'j', 'x');
    expect(theirs(w)).toBe('8* [7*] 6 3');
    // Held down it does it once.
    key(w, 'd', { held: 3 });
    w.sched.advance(500);
    expect([asked(w), theirs(w)]).toEqual([['trash 9', 'trash 8 7'], '[6] 3']);
    key(w, 'ArrowRight');
    w.sched.advance(3000);
    key(w, 'd');
    w.sched.advance(3000);
    expect([asked(w), w.gmail.address, theirs(w)]).toEqual([['trash 9', 'trash 8 7', 'trash 6'], 'sent', '[3]']);
    expect(w.gmail.own.forever).toEqual([]);
    w.dispose();
  });

  it('d deletes in a label\'s list, and is Gmail\'s own again once the user turned it off', () => {
    const w = up();
    goTo(w, 'label/Work');
    expect(theirs(w)).toBe('[6] 5 1');
    key(w, 'd');
    w.sched.advance(500);
    expect([asked(w), theirs(w)]).toEqual([['trash 6'], '[5] 1']);
    w.dispose();
    const off = up({ prefs: { keysOff: ['deleteRow'] } });
    goTo(off, 'label/Work');
    expect(key(off, 'd')).toBe(true);
    off.sched.advance(500);
    expect(asked(off)).toEqual([]);
    off.dispose();
  });

  it('deletes nothing for good: neither d nor # does anything in Trash and Spam and in a search of them, and d discards no draft', () => {
    for (const hash of ['trash', 'spam', 'search/in%3Atrash+report', 'search/in:spam']) {
      const w = up({}, [...MAILS, m(20, { inbox: false, trash: true }), m(21, { inbox: false, trash: true })]);
      goTo(w, hash);
      for (const tick of [false, true]) {
        if (tick) key(w, 'x');
        expect([key(w, 'd'), key(w, '#', { shift: true })], hash).toEqual([false, false]);
      }
      key(w, 'ArrowRight');
      w.sched.advance(3000);
      expect([key(w, 'd'), key(w, '#')], hash).toEqual([false, false]);
      w.sched.advance(3000);
      expect([w.gmail.own.forever, asked(w)], hash).toEqual([[], []]);
      w.dispose();
    }
    const w = up();
    goTo(w, 'drafts');
    keys(w, 'd', 'x', 'd');
    expect(theirs(w)).toBe('[9*] 8 7 6 3');
    w.sched.advance(1000);
    expect([w.gmail.own.forever, asked(w)]).toEqual([[], []]);
    w.dispose();
  });

  it('e on the row under the cursor of Trash or Spam, with nothing ticked, changes nothing and leaves no tick', () => {
    // (A search of them is empty on this page.)
    for (const hash of ['trash', 'spam']) {
      const w = up({}, [...MAILS, m(20, { inbox: false, trash: true }), m(21, { inbox: false, trash: true })]);
      goTo(w, hash);
      const before = theirs(w);
      expect(before, hash).toMatch(/^\[\d+\]/);
      key(w, 'e');
      // (Not on the way there either: a row is ticked for a moment where a button of Gmail's is pressed for it.)
      for (let ms = 0; ms < 3000; ms += 50) {
        expect([theirs(w), w.gmail.ticks()], `${hash}, ${ms} ms`).toEqual([before, []]);
        w.sched.advance(50);
      }
      expect([asked(w), w.gmail.own.forever], hash).toEqual([[], []]);
      w.dispose();
    }
  });

  it('presses no Delete for mail that says it is in Trash, wherever it is shown', () => {
    const w = up();
    goTo(w, 'label/Work');
    view(w).querySelector('tr.zA .xT')!.insertAdjacentHTML('afterbegin', '<div class="at" title="Trash"></div>');
    key(w, 'd');
    key(w, 'x');
    key(w, 'd');
    w.sched.advance(1000);
    expect(asked(w)).toEqual([]);
    w.dispose();
  });

  it('knows a search of Trash or Spam however it is written', () => {
    for (const hash of ['trash', '#trash/p2', '#trash/FMfcgzGwJRvfKLMnopQRstuv', 'spam', '#search/in%3Atrash', '#search/from%3Ame+in%3Aspam', '#search/in:trash+x/p2', '#search/in%3A%22trash%22', '#advanced-search/subset=trash&within=1d', '#search/%E0%A4%A+in:trash']) expect(inTrashOrSpam(hash), hash).toBe(true);
    for (const hash of ['', 'inbox', '#label/Trash', '#label/trash+stuff', '#search/trash', '#search/in%3Aanywhere', '#search/begin:trashy', '#sent']) expect(inTrashOrSpam(hash), hash).toBe(false);
  });
});

describe("while something of Gmail's has the keys", () => {
  const FIELDS = ['<input>', '<div role="combobox" tabindex="0"></div>', '<div role="searchbox" tabindex="0"></div>', '<div role="menu"><div role="menuitem" tabindex="0"></div></div>', '<div role="alertdialog"><button></button></div>', '<div role="slider" tabindex="0"></div>', '<div role="spinbutton" tabindex="0"></div>', '<div class="M9"><div role="button" tabindex="0"></div></div>'];

  it('no key of ours does anything, in our list, in the panel, with an email up and beside a list of its own', () => {
    for (const from of ['list', 'panel', 'email', 'sent', 'sent panel']) {
      const w = up();
      if (from.startsWith('sent')) goTo(w, 'sent');
      if (from.endsWith('panel')) key(w, 'ArrowLeft');
      if (from === 'email') key(w, 'Enter');
      w.sched.advance(3000);
      const was = JSON.stringify([w.app.core.view, stage(w), w.gmail.address]);
      for (const html of FIELDS) {
        const el = put(w, html);
        const at = el.querySelector<HTMLElement>('[tabindex], button') ?? el;
        for (const k of ['e', 'd', '#', 'j', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'l', 'x', '\\', 'Home']) expect(key(w, k, { on: at }), `${from}, ${html}, ${k}`).toBe(true);
        el.remove();
      }
      w.sched.advance(3000);
      expect(JSON.stringify([w.app.core.view, stage(w), w.gmail.address]), from).toBe(was);
      // (Beside a list of its own it is Gmail that got them, and here it does something for some.)
      if (!from.startsWith('sent')) expect(asked(w), from).toEqual([]);
      w.dispose();
    }
  });

  it('every key is the attachment viewer\'s while it is up, whatever has the focus', () => {
    const w = up();
    key(w, 'Enter');
    w.sched.advance(3000);
    const viewer = put(w, '<div role="dialog" class="aLF-aPX"></div>');
    for (const k of ['e', 'd', 'j', 'ArrowDown', 'Escape', 'ArrowLeft', 'l', 'x']) expect(key(w, k), k).toBe(true);
    expect([stage(w), asked(w)]).toEqual(['read', []]);
    // Gmail keeps it in the page once it is closed, out of sight.
    viewer.style.visibility = 'hidden';
    expect(key(w, 'Escape')).toBe(false);
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('Escape closes what is open over the email, and the email with the next one', () => {
    for (const from of ['ours', 'sent']) {
      for (const [html, into] of [['<div role="menu"></div>', 'body'], ['<div role="dialog"></div>', 'body'], ['<div class="ajA"></div>', 'div[role="main"]']] as const) {
        const w = up();
        if (from === 'sent') goTo(w, 'sent');
        key(w, from === 'sent' ? 'ArrowRight' : 'Enter');
        w.sched.advance(3000);
        const el = put(w, html, doc(w).querySelector(into)!);
        const was = w.gmail.address;
        expect(key(w, 'Escape'), html).toBe(true);
        w.sched.advance(3000);
        expect(w.gmail.address, html).toBe(was);
        el.style.visibility = 'hidden';
        expect(key(w, 'Escape'), html).toBe(false);
        w.sched.advance(3000);
        expect(w.gmail.address, html).toBe(from === 'sent' ? 'sent' : 'inbox');
        w.dispose();
      }
    }
  });
});

describe("the button that empties Gmail's search box", () => {
  const cross = (w: AppWorld): HTMLElement => doc(w).querySelector<HTMLElement>('[aria-label="Clear search"]')!;
  const input = (w: AppWorld): HTMLInputElement => doc(w).querySelector<HTMLInputElement>('input[name="q"]')!;
  /** Bundle, cursor, the rows of our list. */
  const ours = (w: AppWorld): unknown[] => [stage(w), w.app.core.view.key, w.app.core.view.cursor, shown(w)];
  /** Work is on show with the cursor on its second row, and the user searches from there. */
  function searched(o: AppWorldOptions = {}): { w: AppWorld; was: unknown[] } {
    const w = up(o);
    w.app.core.show(WORK, 'list');
    w.app.core.point(t(5));
    w.sched.advance(2000);
    const was = ours(w);
    goTo(w, 'search/lunch');
    expect(input(w).value).toBe('lunch');
    return { w, was };
  }

  it.each([[false], [true]])('with its results on show brings our list back, as it was before the search (split layout: %s): the bundle, the cursor, one step on in the history, and nothing stays open below the box', (split) => {
    const { w, was } = searched({ split });
    expect(was).toEqual(['list', WORK, t(5), '6 5 1']);
    const { step } = w.gmail;
    cross(w).click();
    // The searches made lately are open by now, and gone before anyone saw them.
    w.sched.advance(20);
    expect([w.gmail.search.suggests, doc(w).activeElement === input(w)]).toEqual([false, false]);
    w.sched.advance(2000);
    expect([ours(w), input(w).value, w.gmail.search.suggests]).toEqual([was, '', false]);
    expect([cleanHash(w.gmail.address), w.gmail.step - step]).toEqual(['inbox', 1]);
    // The keys are the list's again, and the browser's Back leads to the results.
    key(w, 'k');
    expect(w.app.core.view.cursor).toBe(t(6));
    w.gmail.browserBack();
    w.sched.advance(3000);
    expect([stage(w), cleanHash(w.gmail.address)]).toEqual(['native', 'search/lunch']);
    w.dispose();
  });

  it('does so too where Gmail empties the box a moment after the click, and puts the caret there once more later on', () => {
    const { w, was } = searched();
    const late = (ms: number, fn: () => void): unknown => w.sched.after(ms, fn);
    // (Gmail's own hand on the button is kept from it: it does the same, later.)
    cross(w).addEventListener('click', (e) => e.stopImmediatePropagation(), true);
    late(120, () => w.gmail.search.write(''));
    late(350, () => input(w).focus());
    cross(w).click();
    w.sched.advance(100);
    expect(stage(w)).toBe('native');
    w.sched.advance(260);
    expect([w.gmail.search.suggests, doc(w).activeElement === input(w)]).toEqual([false, false]);
    w.sched.advance(2000);
    expect(ours(w)).toEqual(was);
    // Whoever goes to the box after that by themselves is left in it.
    const win = doc(w).defaultView!;
    input(w).dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    input(w).focus();
    w.sched.advance(2000);
    expect(doc(w).activeElement === input(w)).toBe(true);
    w.dispose();
  });

  it('the user who goes back into the box right after it stays there', () => {
    const { w } = searched();
    cross(w).click();
    w.sched.advance(60);
    const win = doc(w).defaultView!;
    input(w).dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    input(w).focus();
    w.sched.advance(400);
    expect(doc(w).activeElement === input(w)).toBe(true);
    w.dispose();
  });

  it('only empties the box where nothing was searched for, and another button of the box, or one that finds it empty, does nothing', () => {
    const w = up();
    goTo(w, 'sent');
    w.gmail.search.write('lun');
    cross(w).click();
    w.sched.advance(2000);
    expect([cleanHash(w.gmail.address), stage(w), input(w).value, doc(w).activeElement === input(w)]).toEqual(['sent', 'native', '', true]);
    goTo(w, 'search/lunch');
    doc(w).querySelector<HTMLElement>('[aria-label="Advanced search options"]')!.click();
    w.sched.advance(2000);
    expect(stage(w)).toBe('native');
    // The user takes the words out by hand, letter by letter: they are about to write others.
    w.gmail.search.write('');
    doc(w).querySelector<HTMLElement>('[aria-label="Advanced search options"]')!.click();
    w.sched.advance(2000);
    expect([stage(w), cleanHash(w.gmail.address)]).toEqual(['native', 'search/lunch']);
    w.dispose();
  });

  it('on our own list does no more than empty it', () => {
    const w = up();
    w.gmail.search.write('lun');
    const was = [ours(w), w.gmail.step];
    cross(w).click();
    w.sched.advance(2000);
    expect([[ours(w), w.gmail.step], input(w).value]).toEqual([was, '']);
    w.dispose();
  });
});
