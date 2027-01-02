import { expect, it } from 'vitest';
import { started, mail } from '../sim/world';
import { AllMail } from './allMail';
import { inView } from './bundles';
import { Kept } from './kept';
import { Mail } from './mail';
import { OnHome } from './onHome';
import { DEFAULT_PANEL } from './panel';
import { SentMail } from './sentMail';
import { allView, HOME, INBOX, sentView, type Facts } from './types';

it('is worked out again when one of the things it goes by is another one, and not before', () => {
  const kept = new Kept<number[]>();
  let times = 0;
  const of = (...from: [unknown, ...unknown[]]) => kept.of(from, () => [++times]);
  const list = {};
  const first = of(1, list);
  expect(of(1, list)).toBe(first);
  expect([of(2, list), of(2, {}), of(2)]).toEqual([[2], [3], [4]]);
});

/** How often a conversation was asked how it is, while `fn` runs. */
function looks(w: ReturnType<typeof started>, fn: () => void): number {
  const { mail: m } = w.core;
  const { shown } = m;
  let n = 0;
  m.shown = (id) => (n++, shown.call(m, id));
  fn();
  m.shown = shown;
  return n;
}

it('a move of the cursor asks nothing of the mail that is known, however much that is: every list is as it was', () => {
  const w = started(Array.from({ length: 300 }, (_, i) => mail('t' + i, i % 2 ? ['A'] : [], { starred: i < 10 })));
  const { core } = w;
  core.watch(() => void [core.rows(), core.rows(INBOX), core.rows(HOME), core.groups(HOME), core.bundles(), core.inbox(), core.homeShape(), core.homeUnsure, core.homeSearch(), core.runsLow]);
  for (const key of ['label:A', HOME, INBOX]) {
    core.show(key, 'list');
    core.move(1);
    expect([key, looks(w, () => core.move(1))]).toEqual([key, 0]);
    expect(looks(w, () => core.pick(core.view.cursor!))).toBe(0);
    core.pickOnly([]);
  }
  // (And a change of the mail does.)
  expect(looks(w, () => core.act({ type: 'star', on: false }))).toBeGreaterThan(300);
});

it('Gmail being told of one change, or that change being off, looks at its own mail alone', () => {
  const w = started(Array.from({ length: 300 }, (_, i) => mail('t' + i, [])));
  const m = w.core.mail;
  const recs = (m as unknown as { recs: Map<string, unknown> }).recs;
  let n = 0;
  const { get } = recs;
  recs.get = (id) => (n++, get.call(recs, id));
  recs[Symbol.iterator] = () => {
    throw new Error('all mail is walked');
  };
  m.change(99, { type: 'archive' }, ['t7']);
  m.told(99, ['t7']);
  m.drop(99, ['t7']);
  expect(n).toBe(3);
});

it('each list goes by its own answers as well, also where somebody asks for it between the mail of an answer and the answer', () => {
  const box = (): Mail => new Mail((view, f) => inView(view, f, DEFAULT_PANEL));
  const page = { n: 1, to: 2, total: 2, says: '' };
  const away = ['a', 'b'].map((id) => mail(id, ['A'], { inbox: false, trash: false }));
  for (const [Of, key] of [[AllMail, allView('A')], [SentMail, sentView('A')]] as const) {
    const m = box();
    const all = new Of(m, () => DEFAULT_PANEL);
    all.come(key);
    const what = all.next()!;
    all.goes(what);
    m.observe(what.list, m.tick(), away, true, true);
    expect(all.rows(key)).toEqual([]);
    all.answered(what.list, m.now(), away, true, page);
    expect(all.rows(key)).toEqual(['a', 'b']);
  }
  // Home's search was made before the inbox was read, and speaks for its further pages too.
  const m = box();
  const home = new OnHome(m, () => DEFAULT_PANEL);
  const bare = (id: string): Facts => mail(id, [], { important: null });
  m.observe(INBOX, m.tick(), [bare('a')], false);
  home.answered(home.search()!, m.tick(), [], true);
  m.observe(INBOX, m.now() - 1, [bare('a'), bare('b')], true);
  expect(home.unsure()).toBe(true);
  home.inboxRead(true);
  expect(home.unsure()).toBe(false);
});
