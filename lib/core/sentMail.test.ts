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
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { Runner } from './runner';
import { SENT_MAIL, SentMail } from './sentMail';
import { allView, INBOX, searchOf, sentView, type Facts } from './types';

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
  /** What is due goes to Gmail. */
  const send = () => {
    const what = sent.next()!;
    sent.goes(what);
    return { what, stamp: box.tick() };
  };
  /** And this is its answer. Null: it could not be asked. Returns what was asked for. */
  const answer = (rows: Facts[] | null, total: number | null = null, { what, stamp } = send()): string => {
    const to = (what.page - 1) * 50 + (rows?.length ?? 0);
    const page = { n: what.page, to, total, says: 'many' };
    box.observe(what.list, stamp, rows ?? [], rows !== null, true, sent.after(what.list, page));
    sent.answered(what.list, stamp, rows ?? [], rows !== null, page);
    return `${what.list === OWN ? 'own' : what.list === SENT_MAIL ? 'sent' : what.list} ${what.page}`;
  };
  const rows = (): string => sent.rows(SENT).join(' ');
  sent.come(SENT);
  return { box, sent, send, answer, rows };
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

  it('reads on in all sent mail as long as the user is at the end of the list, until there is no more of it', () => {
    const w = world();
    w.answer(others(50, 'p'), 300);
    w.sent.down(0);
    expect(w.answer([work('a')], 1)).toBe('own 1');
    const asked: string[] = [];
    for (let n = 2; w.sent.down(0) && n < 20; n++) {
      expect([w.sent.more, w.sent.want(), w.sent.count()]).toEqual([true, true, { says: 'many' }]);
      asked.push(w.answer(n === 6 ? [work('deep'), ...others(49, 'p6-')] : others(50, `p${n}-`), 300));
    }
    expect([asked, w.rows(), w.sent.more, w.sent.want(), w.sent.count()]).toEqual([['sent 2', 'sent 3', 'sent 4', 'sent 5', 'sent 6'], 'deep a', false, false, { of: 2 }]);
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

  it('has every page after a Refresh that came while a further one was on its way', () => {
    const w = world();
    const page = (n: number): Facts[] => Array.from({ length: 50 }, (_, i) => work(`m${String((n - 1) * 50 + i).padStart(3, '0')}`));
    const end = (): number => w.sent.rows(SENT).length - 1;
    w.answer(page(1), 400);
    w.sent.down(0);
    w.answer([], 0);
    w.sent.down(end());
    w.answer(page(2), 400);
    w.sent.down(end());
    const third = w.send();
    w.sent.renew(true);
    expect([w.answer(page(3), 400, third), w.sent.rows(SENT).length]).toEqual(['sent 3', 150]);
    const asked: string[] = [];
    while (w.sent.next() || w.sent.down(end())) {
      asked.push(w.answer(w.sent.next()!.list === OWN ? [] : page(w.sent.next()!.page), w.sent.next()!.list === OWN ? 0 : 400));
      expect(w.sent.rows(SENT).length, 'the old rows stand meanwhile').toBeGreaterThanOrEqual(150);
    }
    expect([asked, w.sent.rows(SENT)]).toEqual([['sent 1', 'own 1', ...[2, 3, 4, 5, 6, 7, 8].map((n) => `sent ${n}`)], [1, 2, 3, 4, 5, 6, 7, 8].flatMap(page).map((f) => f.id)]);
  });

  it('reads the first page of all sent mail again as the user comes back, and the others only after a Refresh', () => {
    const w = world({ pinned: ['Work', 'News'] });
    const all = [work('a'), ...others(49, 'p'), ...others(9, 'q'), work('z')];
    /** What is asked for until nothing is due any more. */
    const asked = (): string[] => {
      const out: string[] = [];
      while (w.sent.next() || w.sent.down(0)) {
        const { list, page } = w.sent.next()!;
        out.push(list === SENT_MAIL ? w.answer(all.slice((page - 1) * 50, page * 50), all.length) : w.answer([], 0));
      }
      return out;
    };
    expect([asked(), w.rows(), w.sent.count()]).toEqual([['sent 1', 'own 1', 'sent 2'], 'a z', { of: 2 }]);
    w.sent.come(sentView('News'));
    w.sent.come(SENT);
    expect([w.sent.count(), asked(), w.rows()]).toEqual([{ of: 2 }, ['sent 1'], 'a z']);
    // (Given the label somewhere else, on the second page.)
    all[55] = work('q5');
    w.sent.renew(true);
    expect([w.sent.count(), asked(), w.rows()]).toEqual([{ of: 2 }, ['sent 1', 'own 1', 'sent 2'], 'a q5 z']);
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

  it('looks for a label below it from the moment a row has told of it', () => {
    const w = world({ nested: 'parent' });
    w.answer([work('a', ['Work/Plans']), ...others(49, 'p')], 150);
    w.sent.down(0);
    expect(w.answer([work('a', ['Work/Plans'])], 1)).toBe(`${searchOf('(label:work OR label:work-plans) in:sent')} 1`);
    w.sent.down(0);
    expect(w.answer([work('b', ['Work/Team']), ...others(49, 'q')], 150)).toBe('sent 2');
    w.sent.down(0);
    expect([w.answer([work('z', ['Work/Team'])], 1), w.rows()]).toEqual([`${searchOf('(label:work OR label:work-plans OR label:work-team) in:sent')} 1`, 'a b z']);
  });

  it('keeps nothing of the sent mail that has no label', () => {
    const core = new Core(() => ({ ...DEFAULT_PANEL, ...DEFAULT_GROUPING, pinned: ['Work'] }));
    core.show(SENT);
    const ask = (rows: Facts[], n: number): void => {
      core.allGoes({ list: SENT_MAIL, page: n });
      core.loaded(SENT_MAIL, core.mail.tick(), rows, true, true, { n, to: n * 3, total: 6, says: '' });
    };
    ask([work('a'), work('b'), work('x', [])], 1);
    ask([work('c'), work('y', []), work('d')], 2);
    expect([core.rows(), core.mail.all()]).toEqual([['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']]);
  });
});

describe('what Gmail is asked for "Sent", among all else', () => {
  /** Gmail with `pages` pages of sent mail that has no label at all, and an inbox. */
  function bench(pages: number) {
    const core = new Core(() => ({ ...DEFAULT_PANEL, ...DEFAULT_GROUPING, pinned: ['Work'] }));
    const asked: { list: string; stamp: number; page?: number }[] = [];
    let hurried = 0;
    const nothing = (): void => {};
    const runner = new Runner(core, { near: () => true, kept: () => [], also: () => false, act: nothing, undo: nothing, open: nothing, close: nothing, read: (list, stamp, page) => void asked.push({ list, stamp, page }), hurry: () => void hurried++ });
    /** Gmail answers what it was asked last, and the user is at the end of the list. Returns what it is asked next. */
    const answer = (): string => {
      const { list, stamp, page: n = 1 } = asked.at(-1)!;
      const rows = list === INBOX ? [mail('in', ['Work'])] : list === SENT_MAIL ? others(50, `p${n}-`).map((f) => ({ ...f, labels: [] })) : [];
      runner.handle({ type: 'rows', list, stamp, rows, complete: true, asked: true, ...(list !== INBOX && { page: { n, to: (n - 1) * 50 + rows.length, total: list === SENT_MAIL ? pages * 50 : 0, says: '' } }) });
      core.down(0);
      return last();
    };
    const last = (): string => `${asked.at(-1)!.list === SENT_MAIL ? 'sent' : asked.at(-1)!.list === OWN ? 'own' : asked.at(-1)!.list} ${asked.at(-1)!.page ?? ''}`.trim();
    runner.quiet(true);
    runner.refresh();
    answer();
    core.show(SENT);
    return { core, runner, answer, last, hurried: () => hurried };
  }

  it('goes before the inbox with its first pages, and lets it pass between two of the others', () => {
    const w = bench(9);
    expect([w.last(), w.answer(), w.answer()]).toEqual(['sent 1', 'own 1', 'sent 2']);
    w.runner.refresh();
    expect([w.answer(), w.hurried()]).toEqual(['inbox', 0]);
    // (As the user comes near the end while the inbox is read, and wants it once more.)
    w.core.down(0);
    w.runner.refresh();
    expect([w.hurried(), w.answer(), w.answer(), w.answer()]).toEqual([0, 'inbox', 'sent 3', 'sent 4']);
    w.runner.refresh();
    w.answer();
    w.core.resort();
    expect([w.hurried(), w.last()]).toEqual([1, 'inbox']);
  });

  it('reads on in all sent mail only while the user touches nothing, and looks at the tab', () => {
    const w = bench(9);
    expect([w.answer(), w.answer()]).toEqual(['own 1', 'sent 2']);
    w.runner.quiet(false);
    expect(w.answer()).toBe('sent 2');
    w.runner.quiet(true);
    expect(w.last()).toBe('sent 3');
    w.runner.seen(false);
    expect(w.answer()).toBe('sent 3');
    w.runner.seen(true);
    expect(w.last()).toBe('sent 4');
  });
});
