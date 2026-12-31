/**
 * "Sent" of a pinned bundle in the core, with Gmail's answers given by hand:
 * which mail is on it and in what order, and which page Gmail is asked for
 * when. (With everything behind it: lib/screen/viewAll.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Mail } from './mail';
import { DEFAULT_GROUPING, inView } from './bundles';
import type { PanelSettings } from './panel';
import { PAGES, SENT_MAIL, SentMail } from './sentMail';
import { allView, searchOf, sentView, type Facts } from './types';

const SENT = sentView('Work');
const OWN = searchOf('label:work in:sent');
const work = (id: string, labels = ['Work'], more: Partial<Facts> = {}): Facts => mail(id, labels, { inbox: false, unread: false, ...more });
const other = (id: string): Facts => work(id, ['News']);
/** So many of all sent mail that have another label. */
const others = (n: number, from: string): Facts[] => Array.from({ length: n }, (_, i) => other(`${from}${i}`));

function world(settings: Partial<PanelSettings> = {}) {
  const all: PanelSettings = { ...DEFAULT_GROUPING, pinned: ['Work'], homeLayout: 'sections', home: [], ...settings } as PanelSettings;
  const box = new Mail((view, f) => inView(view, f, all));
  const sent = new SentMail(box, () => all);
  /** What is due goes to Gmail, and this is its answer. Null: it could not be asked. Returns what was asked for. */
  const answer = (rows: Facts[] | null, total: number | null = null): string => {
    const what = sent.next()!;
    sent.goes(what);
    const stamp = box.tick();
    const to = (what.page - 1) * 50 + (rows?.length ?? 0);
    const page = { n: what.page, to, total, says: 'many' };
    box.observe(what.list, stamp, rows ?? [], rows !== null, true, sent.after(what.list, page));
    sent.answered(what.list, stamp, rows ?? [], rows !== null, page);
    return `${what.list === OWN ? 'own' : what.list === SENT_MAIL ? 'sent' : what.list} ${what.page}`;
  };
  const rows = (): string => sent.rows(SENT).join(' ');
  sent.come(SENT);
  return { box, sent, answer, rows };
}

describe('"Sent" of a bundle', () => {
  it('is what all sent mail has of the label as far as it was read, and below that, in its order, what the search for the label finds', () => {
    const w = world();
    expect([w.rows(), w.sent.count()]).toEqual(['', null]);
    expect([w.answer([work('a'), other('n'), work('b'), work('c'), work('d'), work('e')], 9), w.rows(), w.sent.count()]).toEqual(['sent 1', 'a b c d e', { says: 'many' }]);
    expect(w.sent.down(0)).toBe(true);
    expect([w.answer([work('b'), work('d'), work('z')], 3), w.rows(), w.sent.count()]).toEqual(['own 1', 'a b c d e z', { says: 'many' }]);
    expect(w.sent.down(0)).toBe(true);
    expect([w.answer([other('o'), work('y'), work('z')], 53), w.rows(), w.sent.count()]).toEqual(['sent 2', 'a b c d e y z', { of: 7 }]);
  });

  it('has nothing that no page has shown: mail of the bundle in the inbox may be from others alone', () => {
    const w = world();
    w.box.observe('inbox', w.box.tick(), [mail('in', ['Work'])], true, true);
    expect([w.rows(), w.sent.rows(allView('Work'))]).toEqual(['', []]);
  });

  it('reads a few pages of all sent mail whatever they have, and more only as the user goes down', () => {
    const w = world();
    w.answer(others(50, 'p'), 5000);
    w.sent.down(0);
    expect(w.answer([work('a')], 1)).toBe('own 1');
    const asked: string[] = [];
    for (let i = 0; w.sent.down(0) && i < 20; i++) asked.push(w.answer(others(50, `p${i}-`), 5000));
    expect([asked, w.sent.more, w.sent.want(), w.sent.count()]).toEqual([Array.from({ length: PAGES - 1 }, (_, i) => `sent ${i + 2}`), false, false, { says: 'many' }]);
  });

  it('goes on in both as the user comes near the end of what each gave, and in neither before', () => {
    const w = world();
    const many = (n: number, from: number): Facts[] => Array.from({ length: n }, (_, i) => work(`m${String(from + i).padStart(3, '0')}`));
    w.answer(many(50, 0), 200);
    expect([w.sent.down(0), w.answer(many(50, 0).map((f, i) => ({ ...f, id: `m${String(i * 2).padStart(3, '0')}` })), 100)]).toEqual([true, 'own 1']);
    expect([w.sent.rows(SENT).length, w.sent.down(20), w.sent.down(40)]).toEqual([75, false, true]);
    expect([w.answer(many(50, 50), 200), w.sent.rows(SENT).length]).toEqual(['sent 2', 100]);
    expect([w.sent.down(60), w.sent.down(90)]).toEqual([false, true]);
    expect([w.answer(many(50, 100), 200), w.sent.down(90)]).toEqual(['sent 3', false]);
  });

  it('counts as it ends, and wants no more then', () => {
    const w = world();
    w.answer([work('a'), work('b'), other('n')], 3);
    expect([w.sent.count(), w.sent.down(1), w.sent.want(), w.sent.more]).toEqual([{ of: 2 }, false, false, false]);
  });

  it('loses what a page read again has not any more, and only between its own rows', () => {
    const w = world();
    w.answer([work('a'), work('b'), work('c'), work('d')], 200);
    w.sent.renew(false);
    // (Deleted somewhere else: b. New: x.)
    expect([w.answer([work('x'), work('a'), work('c')], 200), w.rows()]).toEqual(['sent 1', 'x a c d']);
  });

  it('keeps what is known while everything is read again, also for another label', () => {
    const w = world({ pinned: ['Work', 'News'] });
    w.answer([work('a'), other('n'), work('b')], 3);
    w.sent.come(sentView('News'));
    expect(w.sent.rows(sentView('News'))).toEqual(['n']);
    w.sent.come(SENT);
    expect([w.rows(), w.sent.next()]).toEqual(['a b', { list: SENT_MAIL, page: 1 }]);
  });

  it('has what the user deleted back when they take that back, though a page did without it meanwhile', () => {
    const w = world();
    w.answer([work('a'), work('b'), work('c')], 3);
    w.box.change(1, { type: 'trash' }, ['b']);
    w.sent.renew(false);
    w.answer([work('a'), work('c')], 2);
    expect(w.rows()).toBe('a c');
    w.box.change(2, { type: 'inbox', from: 'trash' }, ['b']);
    expect(w.rows()).toBe('a b c');
  });

  it('asks again what was cut short, and nothing by itself after a search that could not be made', () => {
    const w = world();
    const what = w.sent.next()!;
    w.sent.goes(what);
    expect([w.sent.next(), w.sent.more]).toEqual([null, true]);
    w.sent.again(what.list);
    expect(w.sent.next()).toEqual(what);
    w.answer(null);
    expect([w.sent.failed, w.sent.down(0), w.sent.count(), w.sent.more]).toEqual([true, false, null, false]);
    expect([w.sent.want(), w.sent.next()]).toEqual([true, what]);
  });

  it('of a bundle for a top-level label looks for those below it too', () => {
    const w = world({ nested: 'parent', pinned: ['Work', 'Work/Plans'] });
    w.answer([work('a')], 90);
    w.sent.down(0);
    expect(w.sent.next()).toEqual({ list: searchOf('(label:work OR label:work-plans) in:sent'), page: 1 });
  });
});
