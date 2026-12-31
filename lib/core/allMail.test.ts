/**
 * "View all" of a pinned bundle in the core, against the model of Gmail:
 * which mail is on it and in what order, when Gmail is asked for which page,
 * and what becomes of it as the user changes mail there. (On the screen it is
 * tried in lib/screen/viewAll.test.ts, on Gmail's page in
 * lib/engine/search.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { mail, started, type World, type WorldOptions } from '../sim/world';
import { queryFor } from './allMail';
import { allView, HOME, INBOX, labelView, SEARCH, type Facts } from './types';

const WORK = labelView('Work');
const ALL = allView('Work');
const old = (id: string, labels: string[] = ['Work'], more: Partial<Facts> = {}): Facts => mail(id, labels, { inbox: false, unread: false, ...more });
/** In the inbox a and c have the label. The rest of it was archived long ago, but for t, which is in Trash. */
const some = (): Facts[] => [mail('a', ['Work']), mail('b'), old('o1'), mail('c', ['Work']), old('o2'), mail('d', ['News']), old('t', ['Work'], { trash: true }), old('o3'), old('n', ['News'])];
const pinned = (more: WorldOptions['grouping'] = { hidden: [], nested: 'leaf' }): WorldOptions => ({ grouping: { pinned: ['Work'], ...more } });

/** Everything at rest, and the bundle on screen. */
function up(mails = some(), o: WorldOptions = {}): World {
  const w = started(mails, { ...pinned(), ...o });
  w.core.show(WORK, 'list');
  w.calls.length = 0;
  return w;
}
const asked = (w: World): string[] => w.calls.map((c) => (c.type === 'read' ? (c.list === INBOX ? 'the inbox' : `${c.list.slice(SEARCH.length)}${c.page ? ' ' + c.page : ''}`) : c.type));
/** So many conversations with the label, the newest `inbox` of them in the inbox. */
const many = (n: number, inbox = 2): Facts[] => Array.from({ length: n }, (_, i) => (i < inbox ? mail(`m${i + 1}`, ['Work']) : old(`m${i + 1}`)));
const ids = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `m${from + i}`);

describe('"View all" of a bundle', () => {
  it('has every conversation with the label, wherever it is but in Trash, newest first. What is known of it shows until Gmail has said the rest', () => {
    const w = up();
    expect([w.core.rows(), w.core.viewsAll]).toEqual([['a', 'c'], { on: 'inbox' }]);
    expect(w.core.viewAll()).toBe(true);
    expect([w.core.view.key, w.core.rows(), w.core.view.cursor, w.core.viewsAll, w.core.allCount()]).toEqual([ALL, ['a', 'c'], 'a', { on: 'all' }, null]);
    w.sched.drain();
    expect([asked(w), w.core.rows(), w.core.allCount()]).toEqual([['label:work 1'], ['a', 'o1', 'c', 'o2', 'o3'], { of: 5 }]);
    expect(w.core.bundles().find((b) => b.key === WORK)?.total, 'the panel counts what is in the inbox, as ever').toBe(2);
    expect(w.core.viewAll()).toBe(true);
    expect([w.core.view.key, w.core.rows()]).toEqual([WORK, ['a', 'c']]);
  });

  it('is there for a pinned label alone: not for a bundle that is not pinned, Home, "No label" or the whole inbox', () => {
    const w = up();
    for (const key of [labelView('News'), 'home', 'nolabel', INBOX]) {
      w.core.show(key);
      expect([w.core.viewsAll, w.core.viewAll(), w.core.view.key]).toEqual([null, false, key]);
    }
  });

  it('of a label with nothing in the inbox has its archived mail, and of one with no mail at all nothing. The screen stays there', () => {
    const w = up([mail('b'), old('o1')]);
    w.core.viewAll();
    w.sched.drain();
    expect([w.core.rows(), w.core.view.cursor, w.core.allCount()]).toEqual([['o1'], 'o1', { of: 1 }]);
    const v = up([mail('b')]);
    v.core.viewAll();
    v.sched.drain();
    expect([v.core.view.key, v.core.rows(), v.core.allCount(), v.core.allFailed]).toEqual([ALL, [], { of: 0 }, false]);
  });

  it('shows what it had the last time as soon as the user comes back to it, and nothing of that for another label', () => {
    const w = up(some(), pinned({ hidden: [], nested: 'leaf', pinned: ['Work', 'News'] }));
    w.core.viewAll();
    w.sched.drain();
    w.core.viewAll();
    w.core.viewAll();
    expect([w.core.rows(), w.core.allCount()]).toEqual([['a', 'o1', 'c', 'o2', 'o3'], { of: 5 }]);
    w.sched.drain();
    w.core.show(labelView('News'));
    w.core.viewAll();
    expect([w.core.rows(), w.core.allCount()]).toEqual([['d'], null]);
    w.sched.drain();
    expect([w.core.rows(), w.core.allCount()]).toEqual([['d', 'n'], { of: 2 }]);
    // Each time the user came, Gmail was asked anew.
    expect(asked(w)).toEqual(['label:work 1', 'label:work 1', 'label:news 1']);
  });

  it('is one and the same mail as in the inbox: archived it stays, unlabelled or deleted it goes, and z brings it back', () => {
    const w = up();
    w.core.viewAll();
    w.sched.drain();
    w.core.act({ type: 'archive' });
    expect([w.core.rows(), w.core.facts('a')?.inbox, w.core.rows(WORK), w.core.rows(INBOX)]).toEqual([['a', 'o1', 'c', 'o2', 'o3'], false, ['c'], ['b', 'c', 'd']]);
    w.core.point('o2');
    w.core.act({ type: 'trash' });
    expect([w.core.rows(), w.core.view.cursor, w.core.allCount()]).toEqual([['a', 'o1', 'c', 'o3'], 'o3', { of: 4 }]);
    w.core.act({ type: 'label', label: 'Work', on: false });
    expect([w.core.rows(), w.core.view.cursor]).toEqual([['a', 'o1', 'c'], 'c']);
    w.sched.drain();
    expect(['a', 'o2', 'o3'].map((id) => [w.gmail.box.get(id)!.inbox, !!w.gmail.box.get(id)!.trash, w.gmail.box.get(id)!.labels])).toEqual([[false, false, ['Work']], [false, true, ['Work']], [false, false, []]]);
    // (Also after Gmail was asked once more, and has shown neither.)
    w.core.freshen();
    w.sched.drain();
    expect([w.core.rows(), w.core.allCount()]).toEqual([['a', 'o1', 'c'], { of: 3 }]);
    w.core.undo();
    expect([w.core.rows(), w.core.view.cursor]).toEqual([['a', 'o1', 'c', 'o3'], 'o3']);
    w.core.undo();
    expect(w.core.rows()).toEqual(['a', 'o1', 'c', 'o2', 'o3']);
    w.sched.drain();
    w.core.freshen();
    w.sched.drain();
    expect([w.core.rows(), w.gmail.box.get('o3')!.labels, !!w.gmail.box.get('o2')!.trash]).toEqual([['a', 'o1', 'c', 'o2', 'o3'], ['Work'], false]);
  });

  it('opens its mail, of the inbox and archived alike, and goes on from one to the next', () => {
    const w = up();
    w.core.viewAll();
    w.sched.drain();
    w.core.open('o1');
    w.sched.drain();
    expect(w.runner.showing()).toBe('o1');
    w.core.move(1);
    w.sched.drain();
    expect([w.runner.showing(), w.core.view.key]).toEqual(['c', ALL]);
  });

  it('archived out of the reader the list is back with the cursor on it, and beside the list it stays up, as on Home', () => {
    const w = up();
    w.core.viewAll();
    w.sched.drain();
    w.core.open('c');
    w.core.act({ type: 'archive' }, 'next');
    expect([w.core.view.open, w.core.view.cursor]).toEqual(['c', 'c']);
    w.core.undo();
    w.core.act({ type: 'archive' }, 'list');
    expect([w.core.view.open, w.core.view.cursor, w.core.rows().includes('c')]).toEqual([null, 'c', true]);
  });

  it('stays when its last mail is gone, where a bundle goes on to the next one', () => {
    const w = up([mail('b', ['News']), old('o1')]);
    w.core.viewAll();
    w.sched.drain();
    w.core.act({ type: 'trash' });
    expect([w.core.view.key, w.core.rows(), w.core.view.cursor]).toEqual([ALL, [], null]);
  });

  it('takes in new mail with the label, and what was given the label', () => {
    const w = up();
    w.core.viewAll();
    w.sched.drain();
    w.gmail.arrive(mail('z', ['Work']));
    w.sched.drain();
    expect([w.core.rows(), w.core.allCount()]).toEqual([['z', 'a', 'o1', 'c', 'o2', 'o3'], { of: 6 }]);
    w.core.show(INBOX);
    w.core.point('b');
    w.core.act({ type: 'label', label: 'Work', on: true });
    w.core.show(ALL);
    expect(w.core.rows()).toEqual(['z', 'a', 'b', 'o1', 'c', 'o2', 'o3']);
  });

  it('has what got a new message since its pages were read, or came in since, above them, also with nothing else of it in the inbox', () => {
    const w = up([mail('b'), mail('a', ['Work']), old('o1'), old('o2'), mail('c', ['Work']), mail('d', ['News'])]);
    w.core.viewAll();
    w.sched.drain();
    expect(w.core.rows()).toEqual(['a', 'o1', 'o2', 'c']);
    // A search moves neither, whatever it finds next to them.
    w.gmail.bump('c');
    w.sched.drain();
    expect(w.core.rows()).toEqual(['c', 'a', 'o1', 'o2']);
    const v = up([mail('b'), old('o1'), old('o2'), mail('d', ['News'])]);
    v.core.viewAll();
    v.sched.drain();
    v.gmail.arrive(mail('z', ['Work']));
    v.sched.drain();
    expect(v.core.rows()).toEqual(['z', 'o1', 'o2']);
  });

  it('read again shows what became of its mail somewhere else', () => {
    const w = up();
    w.core.viewAll();
    w.sched.drain();
    w.gmail.elsewhere('o2', { type: 'label', label: 'Work', on: false });
    w.gmail.elsewhere('o3', { type: 'read', on: false });
    w.gmail.elsewhere('n', { type: 'label', label: 'Work', on: true });
    w.sched.drain();
    expect(w.core.rows()).toEqual(['a', 'o1', 'c', 'o2', 'o3']);
    // (The user's own refresh reads the inbox too.)
    w.calls.length = 0;
    w.core.resort();
    w.runner.refresh();
    w.sched.drain();
    expect([asked(w), w.core.rows(), w.core.facts('o3')?.unread]).toEqual([['label:work 1', 'the inbox'], ['a', 'o1', 'c', 'o3', 'n'], true]);
  });
});

describe('the pages of "View all"', () => {
  it('are read as the user comes near the end of what is there, one at a time, and no more once there are none', () => {
    const w = up(many(120));
    w.core.viewAll();
    w.sched.drain();
    expect([w.core.rows(), w.core.allCount()]).toEqual([ids(1, 50), { of: 120 }]);
    w.core.down(20);
    w.sched.drain();
    expect(asked(w)).toEqual(['label:work 1']);
    for (const i of [40, 41, 49]) w.core.down(i);
    w.sched.drain();
    expect([asked(w), w.core.rows(), w.core.allCount()]).toEqual([['label:work 1', 'label:work 2'], ids(1, 100), { of: 120 }]);
    w.core.down(60);
    w.core.down(99);
    w.sched.drain();
    expect([asked(w).slice(2), w.core.rows(), w.core.allCount()]).toEqual([['label:work 3'], ids(1, 120), { of: 120 }]);
    w.core.down(119);
    w.sched.drain();
    expect(asked(w).length).toBe(3);
  });

  it('miss nothing where mail left the list since, and Gmail says how many are left', () => {
    const w = up(many(120));
    w.core.viewAll();
    w.sched.drain();
    w.core.pickOnly(['m3', 'm4', 'm5']);
    w.core.act({ type: 'trash' });
    expect(w.core.allCount()).toEqual({ of: 117 });
    w.sched.drain();
    w.calls.length = 0;
    w.core.down(46);
    w.sched.drain();
    // Gmail's second page begins with m54 now. What lies between is on its first.
    expect([asked(w), w.core.rows(), w.core.allCount()]).toEqual([['label:work 1'], [...ids(1, 2), ...ids(6, 53)], { of: 117 }]);
    w.core.down(49);
    w.sched.drain();
    expect([asked(w).slice(1), w.core.rows()]).toEqual([['label:work 2'], [...ids(1, 2), ...ids(6, 103)]]);
  });

  it('go on where a page had nothing new', () => {
    const w = up(many(120));
    w.core.viewAll();
    w.sched.drain();
    // A page of new mail: Gmail's second page is what the first was.
    for (let i = 0; i < 50; i++) w.gmail.box.set(`x${i}`, old(`x${i}`));
    w.gmail.order.unshift(...Array.from({ length: 50 }, (_, i) => `x${i}`));
    w.core.down(49);
    w.sched.drain();
    expect(w.core.rows()).toEqual(ids(1, 50));
    w.core.down(49);
    w.sched.drain();
    expect([asked(w), w.core.rows()]).toEqual([['label:work 1', 'label:work 2', 'label:work 3'], ids(1, 100)]);
  });

  it('stand below what was read before them, however old mail is that is known already', () => {
    // Home has shown m110, which has a star: it is no part of the first page, and not taken for one.
    const w = up(many(120).map((f) => (f.id === 'm110' ? { ...f, starred: true } : f)));
    w.runner.search();
    w.sched.drain();
    expect(w.core.facts('m110')).toBeDefined();
    w.core.viewAll();
    w.sched.drain();
    expect(w.core.rows()).toEqual(ids(1, 50));
    for (const i of [49, 99]) w.core.down(i), w.sched.drain();
    expect(w.core.rows()).toEqual(ids(1, 120));
  });

  it('and above old mail from Home that is given the label then: it is not between two pages, where it was when only the first was read', () => {
    // (No page has shown m110: where it stands goes by the order of the mail alone.)
    const w = up(many(120).map((f) => (f.id === 'm110' ? { ...f, starred: true, labels: ['News'] } : f)));
    w.runner.search();
    w.sched.drain();
    w.core.viewAll();
    w.sched.drain();
    w.core.down(49);
    w.sched.drain();
    expect(w.core.rows()).toEqual(ids(1, 100));
    w.core.show(HOME, 'list');
    w.core.point('m110');
    w.core.act({ type: 'label', label: 'Work', on: true });
    w.sched.drain();
    w.core.show(ALL, 'list');
    expect(w.core.rows()).toEqual([...ids(1, 100), 'm110']);
  });

  it('show what was deleted somewhere else as gone also where it stood between two of them, or below the last', () => {
    for (const [gone, n] of [['m51', 120], ['m101', 101], ['m120', 120]] as const) {
      const w = up(many(n));
      w.core.viewAll();
      w.sched.drain();
      for (const i of [49, 99]) w.core.down(i), w.sched.drain();
      expect(w.core.rows()).toEqual(ids(1, n));
      w.gmail.elsewhere(gone, { type: 'trash' });
      w.core.resort();
      w.runner.refresh();
      w.sched.drain();
      for (const i of [49, 99]) w.core.down(i), w.sched.drain();
      expect(w.core.rows(), gone).toEqual(ids(1, n).filter((id) => id !== gone));
    }
  });

  it('and mail of the inbox that no page has shown yet: with the page that would have it, or with the last one', () => {
    const w = up(many(120).map((f) => (f.id === 'm110' ? { ...f, inbox: true } : f)));
    w.core.viewAll();
    w.sched.drain();
    w.gmail.arrive(mail('z', ['Work']));
    w.sched.drain();
    expect(w.core.rows()).toEqual(['z', ...ids(1, 50), 'm110']);
    for (const id of ['z', 'm110']) w.gmail.elsewhere(id, { type: 'trash' });
    w.runner.refresh();
    w.sched.drain();
    // (That they left the inbox is known, and not where to: the label they have still.)
    expect(w.core.rows()).toEqual(['z', ...ids(1, 50), 'm110']);
    w.core.freshen();
    w.sched.drain();
    expect(w.core.rows()).toEqual([...ids(1, 50), 'm110']);
    for (const i of [49, 99]) w.core.down(i), w.sched.drain();
    expect(w.core.rows()).toEqual([...ids(1, 109), ...ids(111, 120)]);
  });

  it('and nothing of the first page as gone, wherever the search for Home has put it among the mail since', () => {
    // As Gmail has it o1 is below b. Nobody knows that before Home has shown both: from then on it stands below o3, the last of the first page.
    const w = up([mail('a', ['Work']), mail('b', ['News'], { starred: true }), old('o1', ['Work'], { starred: true }), old('o2'), old('o3'), old('o4'), old('o5')], { ...pinned(), page: 4 });
    w.core.viewAll();
    w.sched.drain();
    expect(w.core.rows()).toEqual(['a', 'o1', 'o2', 'o3']);
    w.runner.search();
    w.sched.drain();
    expect(w.core.rows()).toEqual(['a', 'o1', 'o2', 'o3']);
    w.core.down(3);
    w.sched.drain();
    expect(w.core.rows()).toEqual(['a', 'o1', 'o2', 'o3', 'o4', 'o5']);
    expect(w.core.allCount()).toEqual({ of: 6 });
  });

  it('and below the last one also where Gmail does not say how many there are, and only a page with nothing on it is the end', () => {
    const w = up(many(101));
    const { emit } = w.gmail;
    w.gmail.emit = (ev) => emit(ev.type === 'rows' && ev.page ? { ...ev, page: { ...ev.page, total: null, says: 'many' } } : ev);
    w.core.viewAll();
    w.sched.drain();
    for (const i of [49, 99]) w.core.down(i), w.sched.drain();
    expect(w.core.rows()).toEqual(ids(1, 101));
    w.gmail.elsewhere('m101', { type: 'trash' });
    w.core.resort();
    w.runner.refresh();
    w.sched.drain();
    for (const i of [49, 99]) w.core.down(i), w.sched.drain();
    expect([asked(w).at(-1), w.core.rows()]).toEqual(['label:work 3', ids(1, 100)]);
  });

  it('hold mail of the inbox further down than they reach, and what lies between comes with the next one', () => {
    const w = up(many(120, 60).map((f, i) => (i % 2 && f.inbox ? { ...f, inbox: false } : f)));
    w.core.viewAll();
    w.sched.drain();
    expect([w.core.rows(), w.core.allCount()]).toEqual([[...ids(1, 50), 'm51', 'm53', 'm55', 'm57', 'm59'], { of: 120 }]);
    w.core.down(40);
    w.sched.drain();
    expect(w.core.rows()).toEqual(ids(1, 100));
  });
});

describe('mail far down on "View all"', () => {
  /** 160 of them, the first two and the 150th in the inbox. */
  const far = (): World => {
    const w = up(many(160).map((f) => (f.id === 'm150' ? { ...f, inbox: true } : f)));
    w.core.viewAll();
    w.sched.drain();
    return w;
  };

  it('has the further pages above it that belong there', () => {
    const w = far();
    expect(w.core.rows()).toEqual([...ids(1, 50), 'm150']);
    w.core.down(40);
    w.sched.drain();
    expect(w.core.rows()).toEqual([...ids(1, 100), 'm150']);
  });

  it('stays when it is archived, also once the first page is read again, which does not reach it', () => {
    const w = far();
    w.core.actOn(['m150'], { type: 'archive' });
    w.sched.drain();
    w.sched.advance(60_000);
    w.core.freshen();
    w.sched.drain();
    expect([w.gmail.box.get('m150')?.inbox, w.core.rows().at(-1), w.core.allCount()]).toEqual([false, 'm150', { of: 160 }]);
  });

  it('that got the label somewhere else since is there once the user has pressed Refresh and is down there again', () => {
    const w = up(many(160).map((f) => (f.id === 'm70' ? { ...f, labels: [] } : f)));
    w.core.viewAll();
    w.sched.drain();
    w.core.down(40);
    w.sched.drain();
    expect(w.core.rows()).toEqual([...ids(1, 69), ...ids(71, 101)]);
    w.gmail.elsewhere('m70', { type: 'label', label: 'Work', on: true });
    // The tab is looked at again: the first page alone is, wherever the user is.
    w.calls.length = 0;
    w.core.freshen();
    w.sched.drain();
    expect([w.core.down(60), w.sched.drain(), asked(w), w.core.rows().includes('m70')]).toEqual([undefined, undefined, ['label:work 1'], false]);
    w.core.resort();
    w.runner.refresh();
    w.sched.drain();
    w.core.down(60);
    w.sched.drain();
    expect([asked(w).filter((a) => a !== 'the inbox').slice(1), w.core.rows(), w.core.allCount()]).toEqual([['label:work 1', 'label:work 2'], ids(1, 101), { of: 160 }]);
  });

  it('is counted once where it was deleted as Gmail was asked, and brought back before the answer', () => {
    const w = far();
    w.core.actOn(['m3'], { type: 'trash' });
    w.sched.drain();
    w.core.freshen();
    w.core.undo();
    expect(w.core.rows()).toContain('m3');
    w.sched.drain();
    expect([w.core.rows().slice(0, 4), w.core.allCount()]).toEqual([ids(1, 4), { of: 160 }]);
  });
});

describe('the search for "View all"', () => {
  it('goes before a read of the inbox that nobody waits for, and has it cut short', () => {
    const w = up();
    w.runner.refresh();
    w.sched.advance(50);
    w.core.viewAll();
    w.sched.drain();
    expect([asked(w), w.hurried, w.core.rows().length]).toEqual([['the inbox', 'label:work 1', 'the inbox'], 1, 5]);
  });

  it('waits for what the user did, and gives way to an email they open: it is made again once that is closed', () => {
    const w = up();
    w.core.point('a');
    w.core.act({ type: 'star', on: true });
    w.core.viewAll();
    w.sched.advance(100);
    expect(asked(w)).toEqual(['act']);
    w.sched.drain();
    expect(asked(w)).toEqual(['act', 'label:work 1']);
    w.calls.length = 0;
    w.core.freshen();
    w.sched.advance(100);
    w.core.open('c');
    w.sched.drain();
    expect([asked(w), w.runner.idle()]).toEqual([['label:work 1', 'open'], false]);
    w.core.close();
    w.sched.drain();
    expect([asked(w).slice(2), w.runner.idle()]).toEqual([['close', 'label:work 1'], true]);
  });

  it('is not made any more once the user has gone somewhere else', () => {
    const w = up();
    w.core.open('a');
    w.sched.drain();
    w.core.close();
    w.core.viewAll();
    w.core.viewAll();
    w.sched.drain();
    expect(asked(w)).toEqual(['open', 'close']);
  });

  it('that could not be made is said to have failed, and what is there stays', () => {
    const w = up(some(), { habits: { refused: 1 } });
    w.core.viewAll();
    w.sched.drain();
    expect([w.core.allFailed, w.core.rows(), w.core.allCount()]).toEqual([true, ['a', 'c'], null]);
    w.core.freshen();
    w.sched.drain();
    expect([w.core.allFailed, w.core.rows().length]).toEqual([false, 5]);
  });

  it('names the label as Gmail writes it, and with a bundle for each top-level label those below it too', () => {
    expect([['3.Clients/1. Active'], ['To "do" (now)'], ['한글 라벨'], ['Größe & Maß'], ['!!!'], ['A', 'A/b c']].map(queryFor)).toEqual(['label:3.clients-1.-active', 'label:to-do-now', 'label:한글-라벨', 'label:größe-maß', 'label:"!!!"', '(label:a OR label:a-b-c)']);
    const w = up([mail('a', ['Work/One']), old('o1', ['Work/One']), old('o2', ['Work']), old('o3', ['Work/Two'])], pinned({ hidden: [], nested: 'parent', pinned: ['Work/Two'] }));
    w.core.viewAll();
    w.sched.drain();
    expect([asked(w), w.core.rows()]).toEqual([['(label:work OR label:work-one OR label:work-two) 1'], ['a', 'o1', 'o2', 'o3']]);
  });
});

describe('the bundle whose mail is all on screen', () => {
  it('is the one the panel goes on from, and e there clears what it has in the inbox', () => {
    const w = up([mail('a', ['Work']), old('o1'), mail('b', ['News'])]);
    w.core.viewAll();
    w.sched.drain();
    w.core.step(1);
    expect(w.core.view.key).toBe(labelView('News'));
    w.core.step(-1);
    expect(w.core.view.key).toBe(WORK);
    w.core.viewAll();
    w.core.clear({ type: 'archive' });
    expect(w.core.view.key).toBe(labelView('News'));
    w.sched.drain();
    expect([w.gmail.box.get('a')!.inbox, w.gmail.box.get('o1')!.inbox]).toEqual([false, false]);
    w.core.undo();
    expect(w.core.view.key).toBe(WORK);
    // With nothing of it in the inbox there is nothing to clear, and the screen stays.
    w.core.act({ type: 'archive' });
    w.core.show(WORK);
    w.core.viewAll();
    expect([w.core.clear({ type: 'trash' }), w.core.view.key]).toEqual([null, ALL]);
  });
});
