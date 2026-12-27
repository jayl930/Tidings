/**
 * What Gmail does itself (Snooze, Move to, More, Report spam, Mute, Tasks, its
 * menu for a row) to mail that is not on the page of the inbox Gmail has on
 * show: far.ts takes Gmail to a list that has it, behind ours.
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../../core/types';
import { HOST_ID } from '../column';
import { AWAY, isTicked, mainView, menusOf, readRows, rowsOnShow } from '../dom';
import { PLACING } from '../menu';
import { menuItem } from '../../fakepage/hands';
import { shutBy } from '../../fakepage/shut';
import { appWorld, gmailRests, type AppWorld, type AppWorldOptions } from '../../fakepage/world';
import { ROW } from '../../screen/list';
import { mail } from '../../sim/world';
import { wordsFor } from './gmails';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? '').replace('thread-f:', '');
const nums = (ids: readonly string[]): string => ids.map(num).join(' ');
/** 9 to 1: three on each of Gmail's pages. */
const box = (labels: string[] = ['A'], n = 9): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), labels, { unread: false }));
const doc = (w: AppWorld): Document => w.gmail.doc;
const SEEDS = [1, 2, 3];

interface Watched extends AppWorld {
  /** What the user was told. */
  said: string[];
  /** Where Gmail was sent, but for the list it stands on with nothing asked of it (lib/engine/ahead.ts). */
  went: string[];
}
function up(mails: readonly Facts[], o: AppWorldOptions = {}): Watched {
  const w = Object.assign(appWorld(mails, { page: 3, ...o, quirks: { bySelf: 0, ...o.quirks } }), { said: [] as string[], went: [] as string[] });
  w.gmail.keys = w.gmail.moves = true;
  shutBy(doc(w), 'seen');
  w.sched.advance(20_000);
  const tell = w.app.engine.onWords;
  w.app.engine.onWords = (words) => (w.said.push(words), tell?.(words));
  const { ahead } = w.app.engine;
  const tells = ahead.tells;
  /** The address of the list it stands on. */
  let stands: string | null = null;
  w.gmail.env.onHash(() => void (at(w) !== stands && w.went.push(at(w))));
  // (The browser says of an address in the very call that writes it, and a moment later once more.)
  ahead.tells = (to) => {
    stands = to === null ? null : at(w);
    if (to !== null) w.went.pop();
    tells(to);
  };
  return w;
}
const at = (w: AppWorld): string => decodeURIComponent(w.gmail.env.hash().replace(/\+/g, ' '));
function key(w: AppWorld, k: string): void {
  const win = doc(w).defaultView!;
  w.gmail.byUser(() => {
    for (const type of ['keydown', 'keypress', 'keyup'] as const) {
      if (type === 'keypress' && k.length > 1) continue;
      const n = k === 'Escape' ? 27 : k === 'Enter' ? 13 : k === '!' && type !== 'keypress' ? 49 : type === 'keypress' ? k.charCodeAt(0) : k.toUpperCase().charCodeAt(0);
      (doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k, keyCode: n, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
    }
  });
}
const keys = (w: AppWorld, ks: string): void => {
  for (const k of ks) {
    key(w, k);
    w.sched.advance(30);
  }
};
function click(w: AppWorld, el: Element | null): void {
  if (!el) throw new Error('there is nothing to press');
  const win = doc(w).defaultView!;
  w.gmail.byUser(() => {
    for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
  });
}
const rowOf = (w: AppWorld, n: number): HTMLElement => doc(w).getElementById(HOST_ID)!.querySelector<HTMLElement>(`[${ROW}="${t(n)}"]`)!;
/** The user right-clicks the row, and Gmail's menu for it comes up. */
function right(w: AppWorld, n: number): void {
  const win = doc(w).defaultView!;
  for (const type of ['mousedown', 'mouseup', 'contextmenu']) rowOf(w, n).dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, button: 2, clientX: 300, clientY: 200 }) as unknown as Event);
}
const menu = (w: AppWorld): HTMLElement | null =>
  doc(w).documentElement.hasAttribute(PLACING) ? null : ([...doc(w).querySelectorAll<HTMLElement>('body > [role="menu"]')].find((m) => m.style.display !== 'none' && m.style.visibility !== 'hidden' && !m.hasAttribute(AWAY)) ?? null);
/** Until a menu of Gmail's is seen, ms. */
function comes(w: AppWorld, most = 8000): number {
  for (let ms = 0; ms < most; ms++) {
    if (menu(w)) return ms;
    w.sched.advance(1);
  }
  throw new Error('there is no menu');
}
/** The rows that are ticked in the list Gmail has on show, without the copies it keeps of them. */
const ticks = (w: AppWorld): ThreadId[] => readRows(rowsOnShow(mainView(doc(w))!), new Set()).flatMap((r) => (isTicked(r.el) ? [r.id] : []));
const gone = (w: AppWorld): string => nums(w.gmail.order.filter((id) => !w.gmail.box.get(id)!.inbox));
const rows = (w: AppWorld): string => nums(w.app.core.rows());
/** At rest: Gmail on its first page, or on the one the user is on, nothing ticked there, nothing pressed that no user could have pressed. */
const rest = (w: AppWorld): unknown[] => [gmailRests(w), w.gmail.ticks(), w.gmail.outOfSight, w.app.engine.gmails.busy, menu(w)];
const REST = [true, [], [], false, null];
const lists = (w: Watched): string => [...new Set(w.went)].filter((h) => h !== 'inbox').join(', ');

describe('mail on a further page of the inbox', () => {
  it.each([[[] as string[]], [['A']]])('b on its row, a time chosen, z: Gmail does it there and is back, and the menu has the keys (labels: %s)', (labels) => {
    for (const seed of SEEDS) {
      const w = up(box(labels), { seed });
      keys(w, 'jjjj');
      key(w, 'b');
      comes(w);
      expect([at(w), menu(w)!.matches('.brx'), menu(w)!.contains(doc(w).activeElement), w.gmail.ticks()], `seed ${seed}`).toEqual(['inbox/p2', true, true, [t(5)]]);
      // (However long they look at it.)
      w.sched.advance(20_000);
      expect([!!menu(w), at(w)]).toEqual([true, 'inbox/p2']);
      click(w, menuItem(w.gmail, 'Tomorrow'));
      w.sched.advance(6000);
      expect([gone(w), rows(w), w.said, rest(w), lists(w)], `seed ${seed}`).toEqual(['5', '9 8 7 6 4 3 2 1', [], REST, 'inbox/p2']);
      key(w, 'z');
      w.sched.advance(10_000);
      expect([gone(w), rows(w), w.said, rest(w)], `seed ${seed}`).toEqual(['', '9 8 7 6 5 4 3 2 1', [], REST]);
      w.dispose();
    }
  });

  it.each([
    ['v', 'Spam'],
    ['.', 'Mute'],
    ['!', null],
    ['m', null],
  ])('%s for two ticked ones there', (k, item) => {
    for (const seed of SEEDS) {
      const w = up(box([]), { seed });
      keys(w, 'jjjjxjx');
      key(w, k);
      if (item) {
        comes(w);
        expect(w.gmail.ticks()).toEqual([t(5), t(4)]);
        click(w, menuItem(w.gmail, item));
      }
      w.sched.advance(6000);
      expect([gone(w), rows(w), w.said, rest(w)], `seed ${seed}`).toEqual(['5 4', '9 8 7 6 3 2 1', [], REST]);
      key(w, 'z');
      w.sched.advance(10_000);
      expect([gone(w), rows(w), rest(w)], `seed ${seed}`).toEqual(['', '9 8 7 6 5 4 3 2 1', REST]);
      w.dispose();
    }
  });

  it.each([[1, 'jjjjxjx', '5 4'], [2, 'jxjjjx', '8 5']])('v, a word, Enter, for two on %d page(s): nobody hears what is picked by that, and our list shows it all the same', (_pages, ticked, ids) => {
    for (const seed of SEEDS) {
      const w = up(box([]).map((f) => (ids.includes(num(f.id)) ? { ...f, labels: ['A'] } : f)), { seed });
      keys(w, ticked);
      key(w, 'v');
      comes(w);
      const find = menu(w)!.querySelector('input')!;
      find.value = 'spam';
      find.dispatchEvent(new (doc(w).defaultView!.Event)('input', { bubbles: true }) as unknown as Event);
      key(w, 'Enter');
      w.sched.advance(6000);
      expect([gone(w), rows(w), w.said, rest(w)], `seed ${seed}`).toEqual([ids, nums(w.gmail.order).split(' ').filter((n) => !ids.includes(n)).join(' '), [], REST]);
      key(w, 'z');
      w.sched.advance(12_000);
      expect([gone(w), rows(w), rest(w)], `seed ${seed}`).toEqual(['', '9 8 7 6 5 4 3 2 1', REST]);
      w.dispose();
    }
  });

  it("what leaves the mail where it is, by a key of Gmail's (=)", () => {
    const w = up(box([]));
    keys(w, 'jjjjx=');
    // (The inbox is read again after it: the count over the first page of the page made for tests goes up by one then.)
    w.sched.advance(15_000);
    expect([nums(w.gmail.order.filter((id) => w.gmail.box.get(id)!.important)), gone(w), w.said, rest(w)]).toEqual(['5', '', [], REST]);
    w.dispose();
  });

  it('a menu closed with nothing picked changes nothing, and the keys are the list\'s at once', () => {
    const w = up(box());
    keys(w, 'jjjj');
    key(w, 'b');
    comes(w);
    key(w, 'Escape');
    key(w, 'j');
    expect(num(w.app.core.view.cursor)).toBe('4');
    w.sched.advance(3000);
    expect([gone(w), rows(w), w.said, rest(w)]).toEqual(['', '9 8 7 6 5 4 3 2 1', [], REST]);
    w.dispose();
  });

  it('where no notice comes for it, that the row is gone from there tells', () => {
    const w = up(box([]), { quirks: { noNotice: 1 } });
    keys(w, 'jjjjx!');
    w.sched.advance(4000);
    expect([gone(w), rows(w), rest(w)]).toEqual(['5', '9 8 7 6 4 3 2 1', REST]);
    w.dispose();
  });

  it('after that the whole inbox is read as ever, page by page', () => {
    const w = up(box());
    keys(w, 'jjjj');
    key(w, 'b');
    comes(w);
    key(w, 'Escape');
    w.sched.advance(3000);
    w.went.length = 0;
    const [id] = w.gmail.order.splice(8, 1);
    w.gmail.box.delete(id!);
    w.app.runner.refresh();
    w.sched.advance(12_000);
    expect([rows(w), lists(w), rest(w)]).toEqual(['9 8 7 6 5 4 3 2', 'inbox/p2, inbox/p3', REST]);
    w.dispose();
  });
});

describe('its page is not the one it was thought to be', () => {
  /** Two mails came in on top that this tab has not heard of: every row stands two lower. */
  const later = (labels: string[]): Watched => {
    const w = up(box(labels));
    for (const n of [21, 22]) {
      w.gmail.box.set(t(n), mail(t(n), [], { unread: false }));
      w.gmail.order.unshift(t(n));
    }
    return w;
  };
  it('the page after it has it', () => {
    const w = later([]);
    keys(w, 'jjjj');
    key(w, 'b');
    comes(w, 12_000);
    expect([lists(w), ticks(w)]).toEqual(['inbox/p2, search/in:inbox, inbox/p3', [t(5)]]);
    click(w, menuItem(w.gmail, 'Tomorrow'));
    w.sched.advance(6000);
    expect([gone(w), w.said, rest(w)]).toEqual(['5', [], REST]);
    w.dispose();
  });

  it('or the search for its label, where it has one', () => {
    // (Its label is on a few by now, so that all of them are on one page of that search.)
    const w = later(['A']);
    for (const n of [9, 8, 7, 6, 5, 4]) w.gmail.box.set(t(n), mail(t(n), [], { unread: false }));
    keys(w, 'jjjjjjjx');
    key(w, 'v');
    comes(w, 12_000);
    expect([lists(w), ticks(w)]).toEqual(['inbox/p3, search/in:inbox label:a', [t(2)]]);
    key(w, 'Escape');
    w.sched.advance(3000);
    expect([gone(w), w.said, rest(w)]).toEqual(['', [], REST]);
    w.dispose();
  });

  it('it left the inbox elsewhere: nothing is ticked, the user is told once, and Gmail is back', () => {
    const w = up(box([]));
    w.gmail.box.set(t(5), { ...w.gmail.box.get(t(5))!, inbox: false });
    keys(w, 'jjjj');
    key(w, 'b');
    w.sched.advance(12_000);
    expect([w.said, gone(w), rest(w)]).toEqual([[wordsFor('snooze', 1)], '5', REST]);
    w.dispose();
  });

  it('one of two that are ticked did: nothing is ticked for the other alone', () => {
    const w = up(box([]));
    w.gmail.box.set(t(5), { ...w.gmail.box.get(t(5))!, inbox: false });
    keys(w, 'jjjjxjx!');
    w.sched.advance(12_000);
    expect([w.said, gone(w), rest(w)]).toEqual([[wordsFor('spam', 2)], '5', REST]);
    w.dispose();
  });

  it('the page does not come: the same', () => {
    const w = up(box());
    w.gmail.quirks = { ...w.gmail.quirks, stalls: 1 };
    keys(w, 'jjjjx!');
    w.sched.advance(4000);
    expect(w.said).toEqual([]);
    w.sched.advance(4000);
    expect([w.said, gone(w), w.gmail.ticks()]).toEqual([[wordsFor('spam', 1)], '', []]);
    // (It does not come for Gmail to stand on it either.)
    w.sched.advance(12_000);
    expect([w.said.length, at(w), rest(w)]).toEqual([1, 'inbox', REST]);
    w.dispose();
  });
});

describe('mail on several pages', () => {
  it('with a label in common: one search has all of it, one menu is for all of it, and one z takes it back', () => {
    for (const seed of SEEDS) {
      const mails = box([]).map((f) => (['8', '5', '1'].includes(num(f.id)) ? { ...f, labels: ['A'] } : f));
      const w = up(mails, { seed });
      keys(w, 'jxjjjxjjjjx');
      key(w, 'v');
      comes(w);
      expect([lists(w), ticks(w)], `seed ${seed}`).toEqual(['search/in:inbox label:a', [t(8), t(5), t(1)]]);
      click(w, menuItem(w.gmail, 'Spam'));
      w.sched.advance(6000);
      expect([gone(w), rows(w), w.said, rest(w)], `seed ${seed}`).toEqual(['8 5 1', '9 7 6 4 3 2', [], REST]);
      key(w, 'z');
      w.sched.advance(12_000);
      expect([gone(w), rows(w), rest(w)], `seed ${seed}`).toEqual(['', '9 8 7 6 5 4 3 2 1', REST]);
      w.dispose();
    }
  });

  it('with no label at all, as under "No label": one search has all of that too', () => {
    for (const [name, item] of [['b', 'Tomorrow'], ['v', 'Spam']] as const) {
      for (const seed of SEEDS) {
        const w = up(box([]).map((f) => (['8', '5', '1'].includes(num(f.id)) ? f : { ...f, labels: ['B'] })), { seed });
        keys(w, 'jxjjjxjjjjx');
        key(w, name);
        comes(w);
        expect([lists(w), ticks(w)], `${name}, seed ${seed}`).toEqual(['search/in:inbox has:nouserlabels', [t(8), t(5), t(1)]]);
        click(w, menuItem(w.gmail, item));
        w.sched.advance(6000);
        expect([gone(w), rows(w), w.said, rest(w)], `${name}, seed ${seed}`).toEqual(['8 5 1', '9 7 6 4 3 2', [], REST]);
        key(w, 'z');
        w.sched.advance(12_000);
        expect([gone(w), rows(w), rest(w)], `${name}, seed ${seed}`).toEqual(['', '9 8 7 6 5 4 3 2 1', REST]);
        w.dispose();
      }
    }
  });

  it('on a further page of that search, and where that is one page off', () => {
    const NONE = 'search/in:inbox has:nouserlabels';
    for (const { labelled, more, ticked, ids, went } of [
      // (Six with no label: 9 8 6 on the first page of the search, 5 3 1 on the second. In the inbox 5 and 1 are on the second and the third.)
      { labelled: '7 4 2', more: '', ticked: 'jjjjxjjjjx', ids: [5, 1], went: `${NONE}/p2` },
      // (As far as we know 4 3 2 are on its first page. Gmail finds three more than we know of, above them.)
      { labelled: '9 8 7 6 5', more: '7 6 5', ticked: 'jjjjjxjx', ids: [4, 3], went: `${NONE}, ${NONE}/p2` },
    ]) {
      const w = up(box([]).map((f) => (labelled.split(' ').includes(num(f.id)) ? { ...f, labels: ['B'] } : f)));
      for (const n of more.split(' ').filter(Boolean)) w.gmail.box.set(t(+n), { ...w.gmail.box.get(t(+n))!, labels: [] });
      keys(w, ticked);
      key(w, 'v');
      comes(w);
      expect([lists(w), ticks(w)]).toEqual([went, ids.map(t)]);
      key(w, 'Escape');
      w.sched.advance(3000);
      expect([went, gone(w), w.said, rest(w)]).toEqual([went, '', [], REST]);
      w.dispose();
    }
  });

  it('with none: there is no menu for any of them, and the user is told of all of them, why, and what they can do', () => {
    // (One came up for those Gmail had on its first page, and the words said that it could not move the others: live 2026-12-26.)
    for (const [name, act] of [['v', 'move'], ['b', 'snooze']] as const) {
      const w = up(box([]));
      keys(w, 'jxjjjxjx');
      key(w, name);
      let menus = 0;
      for (let ms = 0; ms < 5000; ms += 5) {
        w.sched.advance(5);
        menus += menusOf(w.gmail.doc).filter((m) => m.style.display !== 'none' && m.getAttribute('role') === 'menu').length;
      }
      expect([menus, lists(w), w.said, gone(w), rest(w)]).toEqual([0, '', [wordsFor(act, 3, true)], '', REST]);
      w.dispose();
    }
    expect(wordsFor('snooze', 3, true)).toBe("Couldn't snooze 3 conversations: they are on different pages in Gmail. Try fewer at a time.");
  });

  it('the search does not have all of them: nothing is ticked, and the user is told', () => {
    const w = up(box([]).map((f) => (['8', '5'].includes(num(f.id)) ? { ...f, labels: ['A'] } : f)));
    w.gmail.quirks = { ...w.gmail.quirks, missed: 1 };
    keys(w, 'jxjjjx');
    key(w, 'v');
    w.sched.advance(12_000);
    expect([w.said, gone(w), rest(w)]).toEqual([[wordsFor('move', 2)], '', REST]);
    w.dispose();
  });
});

describe('the user goes on while Gmail is on its way there', () => {
  it.each([['Escape', '5'], ['j', '4'], ['k', '6']])('%s: no menu, no words, Gmail comes back, whenever that key comes', (next, cursor) => {
    for (const ms of [0, 50, 700, 1000, 1100, 1300, 1500, 1700, 1900]) {
      const w = up(box([]));
      keys(w, 'jjjj');
      key(w, 'b');
      let seen = false;
      for (let i = 0; i < ms; i++) {
        w.sched.advance(1);
        seen ||= !!menu(w);
      }
      if (!seen) {
        key(w, next);
        expect(num(w.app.core.view.cursor), `${ms}ms`).toBe(cursor);
        for (let i = 0; i < 6000; i++) {
          w.sched.advance(1);
          seen ||= !!menu(w);
        }
        expect([seen, w.said, gone(w), rest(w)], `${ms}ms`).toEqual([false, [], '', REST]);
      }
      w.dispose();
    }
  });

  it('Escape: no words either where the browser tells of the new address in the very call that writes it', () => {
    for (const ms of [50, 400, 700]) {
      const w = up(box([]));
      w.gmail.tellsAtOnce = true;
      keys(w, 'jjjj');
      key(w, 'b');
      // (It stood there already, and goes there from its inbox for this.)
      for (const place of ['inbox', 'inbox/p2']) for (let i = 0; i < 2000 && at(w) !== place; i++) w.sched.advance(1);
      w.sched.advance(ms);
      expect([at(w), menu(w)], `${ms}ms`).toEqual(['inbox/p2', null]);
      key(w, 'Escape');
      w.sched.advance(6000);
      expect([menu(w), w.said, gone(w), rest(w)], `${ms}ms`).toEqual([null, [], '', REST]);
      w.dispose();
    }
  });

  it('v, Escape, then v on a row of the first page: that menu alone, for that row', () => {
    for (const ms of [0, 400, 1200]) {
      const w = up(box([]));
      keys(w, 'jjjjx');
      key(w, 'v');
      w.sched.advance(ms);
      key(w, 'Escape');
      keys(w, 'xkkkx');
      key(w, 'v');
      comes(w);
      expect([at(w), w.gmail.ticks()], `${ms}ms`).toEqual(['inbox', [t(8)]]);
      click(w, menuItem(w.gmail, 'Spam'));
      w.sched.advance(6000);
      expect([gone(w), w.said, rest(w)], `${ms}ms`).toEqual(['8', [], REST]);
      w.dispose();
    }
  });

  it('e right behind it: the mail under the cursor is archived, once Gmail is back', () => {
    const w = up(box([]));
    keys(w, 'jjjj');
    key(w, 'b');
    w.sched.advance(600);
    key(w, 'e');
    w.sched.advance(8000);
    expect([gone(w), rows(w), w.said, rest(w)]).toEqual(['5', '9 8 7 6 4 3 2 1', [], REST]);
    w.dispose();
  });

  it('what is a change and no menu is done all the same, and what comes next after it', () => {
    const w = up(box([]));
    keys(w, 'jjjjx!');
    w.sched.advance(300);
    keys(w, 'xke');
    w.sched.advance(12_000);
    expect([gone(w), w.said, rest(w)]).toEqual(['6 5', [], REST]);
    w.dispose();
  });
});

describe("Gmail's menu for a row, by a right click on one of a further page", () => {
  it.each([['Archive'], ['Mute'], ['Snooze']])('%s', (item) => {
    for (const seed of SEEDS) {
      const w = up(box([]), { seed });
      right(w, 5);
      comes(w);
      expect([menu(w)!.style.left, menu(w)!.style.top, w.gmail.ticks()], `seed ${seed}`).toEqual(['300px', '200px', [t(5)]]);
      click(w, menuItem(w.gmail, item));
      if (item === 'Snooze') {
        comes(w);
        w.sched.advance(200);
        expect(menu(w)!.matches('.brx')).toBe(true);
        click(w, menuItem(w.gmail, 'Tomorrow'));
      }
      w.sched.advance(6000);
      expect([gone(w), rows(w), w.said, rest(w)], `seed ${seed}`).toEqual(['5', '9 8 7 6 4 3 2 1', [], REST]);
      key(w, 'z');
      w.sched.advance(12_000);
      expect([gone(w), rows(w), rest(w)], `seed ${seed}`).toEqual(['', '9 8 7 6 5 4 3 2 1', REST]);
      w.dispose();
    }
  });
});

describe('an inbox that Gmail splits', () => {
  it('has no such pages: the search for all of it does', () => {
    const w = up(box([]), { divided: 'tabs', categories: { [t(5)]: 'Promotions', [t(8)]: 'Promotions' } });
    keys(w, 'jjjj');
    expect(num(w.app.core.view.cursor)).toBe('5');
    key(w, 'b');
    comes(w);
    expect([ticks(w)]).toEqual([[t(5)]]);
    click(w, menuItem(w.gmail, 'Tomorrow'));
    w.sched.advance(8000);
    expect([gone(w), w.said, rest(w)]).toEqual(['5', [], REST]);
    w.dispose();
  });
});
