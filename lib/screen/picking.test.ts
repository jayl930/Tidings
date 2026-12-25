/** What the label picker is about and what it does: which labels, in what order, and what picking one tells the core. */
import { describe, expect, it } from 'vitest';
import { Core } from '../core/core';
import { DEFAULT_PANEL, type PanelSettings } from '../core/panel';
import { INBOX, labelView, NO_LABEL, type Facts, type Op, type ThreadId } from '../core/types';
import { targetsOf, type Then } from '../core/view';
import { mail } from '../sim/world';
import { matching, Picking, type LabelInfo, type LabelSource } from './picking';

/** t1 and t2 have A, t1 has B too; t3 has nothing, t4 has Projects/Atlas. */
const INBOX_MAIL = (): Facts[] => [
  mail('t1', ['A', 'B'], { labelColors: { A: 'rgb(1, 1, 1)', B: '' } }),
  mail('t2', ['A']),
  mail('t3', [], { subject: 'Lunch', senders: ['Someone', 'me'] }),
  mail('t4', ['Projects/Atlas'], { labelColors: { 'Projects/Atlas': 'rgb(4, 4, 4)' } }),
];

/** Gmail's list of labels, as the engine will have it. */
class Labels implements LabelSource {
  onLabels: (() => void) | null = null;
  constructor(private known: LabelInfo[] | null = null) {}
  labels(): LabelInfo[] | null {
    return this.known;
  }
  readLabels(): void {}
  quiet(): void {}
  /** How they stand on the picker's conversations, once they were read for those. */
  said: Record<string, 'on' | 'off' | 'some'> | null = null;
  checks() {
    return this.said && new Map(Object.entries(this.said));
  }
  /** They are read, and these are what there is. */
  come(...names: string[]): void {
    this.known = names.map((label) => ({ label, color: '' }));
  }
}

interface Set {
  key?: string;
  mails?: Facts[];
  settings?: Partial<PanelSettings>;
  known?: LabelInfo[];
  then?: Then;
  /** What the user does before the picker opens. */
  first?: (c: Core) => void;
}

/** The picker for what is under the keys. */
function opened(o: Set = {}): { core: Core; labels: Labels; p: Picking; told: () => string[] } {
  const core = new Core(() => ({ ...DEFAULT_PANEL, ...o.settings }));
  core.observed(INBOX, core.mail.tick(), o.mails ?? INBOX_MAIL(), true);
  if (o.key) core.show(o.key);
  o.first?.(core);
  const labels = new Labels(o.known ?? null);
  const p = new Picking(core, labels, targetsOf(core.view, core.rows()), () => o.then ?? 'next');
  const said = (op: Op): string => (op.type === 'label' ? `${op.on ? '+' : '-'}${op.label}` : op.type);
  return { core, labels, p, told: () => core.commands.open().map((c) => `${said(c.op)} ${c.ids.join(',')}`) };
}
const on = (id: ThreadId) => (c: Core) => c.point(id);
const tick = (...ids: ThreadId[]) => (c: Core) => ids.forEach((id) => c.pick(id));
/** The rows as they are listed, each with how it stands. */
const listed = (p: Picking): string => (p.rows() ?? [{ label: 'none known', check: 'off' }]).map((r) => r.label + ({ on: '+', some: '~', off: '' } as Record<string, string>)[r.check]).join(' ');
const row = (p: Picking, label: string) => p.rows()!.find((r) => r.label === label)!;
const search = (p: Picking, text: string): string => (p.type(text), listed(p));

describe('what the picker is about', () => {
  it('says the subject of one conversation and who it is from, or how many conversations there are', () => {
    const one = opened({ first: on('t3') }).p;
    expect([one.ids, one.about, one.from]).toEqual([['t3'], 'Lunch', 'Someone']);
    const many = opened({ first: tick('t1', 't2', 't3') }).p;
    expect([many.ids, many.about, many.from]).toEqual([['t1', 't2', 't3'], '3 conversations', '']);
    // The email that is open says itself who it is from.
    const open = opened({ first: (c) => c.open('t3') }).p;
    expect([open.ids, open.about, open.from]).toEqual([['t3'], 'Lunch', '']);
  });

  it('stays about them, wherever the cursor goes and whatever is ticked afterwards', () => {
    const { core, p, told } = opened({ first: on('t3') });
    core.move(-2);
    core.pick('t4');
    p.pick('A');
    expect(told()).toEqual(['+A t3']);
  });
});

describe('the labels it offers', () => {
  it("lists the conversation's own first, then the rest, each in the order of the list", () => {
    const { labels, p } = opened({ first: on('t1') });
    labels.come('Zeta', 'B', 'Projects/Atlas', 'A', 'C');
    p.labelsRead();
    expect(listed(p)).toBe('B+ A+ Zeta Projects/Atlas C');
    expect(p.first).toBe(2);
  });

  it('shows a label that only some of several conversations have as that, among their own', () => {
    const { p } = opened({ first: tick('t1', 't2') });
    expect(listed(p)).toBe('A+ B~ Projects/Atlas');
    expect(p.first).toBe(2);
  });

  it("goes by the labels of the inbox and the bundles while Gmail's were never read, by name", () => {
    const { p } = opened({ first: on('t3'), settings: { pinned: ['Empty'] } });
    expect(listed(p)).toBe('A B Empty Projects/Atlas');
    // Not a single one is known.
    const none = opened({ mails: [mail('t1')] }).p;
    expect(none.rows()).toBeNull();
    none.type('x');
    expect(none.rows()).toBeNull();
  });

  it("goes by Gmail's list as it was last read until it is read again, and says that a name is not there only after that", () => {
    const { labels, p } = opened({ first: on('t3'), known: [{ label: 'Old', color: '' }] });
    expect(listed(p)).toBe('Old');
    expect(p.whole).toBe(false);
    labels.come('Old', 'New');
    // (The list does not change under the keys before the picker is told.)
    expect(listed(p)).toBe('Old');
    p.labelsRead();
    expect(listed(p)).toBe('Old New');
    expect(p.whole).toBe(true);
  });

  it("does not lose a label of the conversation that Gmail's list does not have yet", () => {
    const { labels, p } = opened({ first: on('t1') });
    labels.come('A', 'C');
    p.labelsRead();
    expect(listed(p)).toBe('A+ B+ C');
  });

  it("has Gmail's colours: those read with the list, else those of the rows and the bundles", () => {
    const { p } = opened({ first: on('t3') });
    expect(p.rows()!.map((r) => r.color)).toEqual(['rgb(1, 1, 1)', '', 'rgb(4, 4, 4)']);
    const read = opened({ first: on('t3'), known: [{ label: 'A', color: 'rgb(9, 9, 9)' }, { label: 'Projects/Atlas', color: '' }] }).p;
    expect(read.rows()!.map((r) => r.color)).toEqual(['rgb(9, 9, 9)', 'rgb(4, 4, 4)']);
  });
});

describe('finding a label', () => {
  const all = ['Archive/Receipts', 'Prereq', 'Receipts', 'Projects/Recall', 'Misc'].map((label) => ({ label }));
  const found = (text: string): string => matching(all, text).map((l) => l.label).join(' ');

  it('shows every label with the text in its path, those with a part that starts with it first, big and small letters alike', () => {
    expect(found('rec')).toBe('Archive/Receipts Receipts Projects/Recall');
    expect(found('REQ')).toBe('Prereq');
    expect(found('re')).toBe('Archive/Receipts Receipts Projects/Recall Prereq');
    expect(found('projects/r')).toBe('Projects/Recall');
    expect(found('zzz')).toBe('');
  });

  it('is one list, in which the own labels have no place of their own, with the keys on the first', () => {
    const { p } = opened({ first: on('t1') });
    p.move(2);
    expect(search(p, 'a')).toBe('A+ Projects/Atlas');
    expect([p.first, p.lit]).toEqual([null, 0]);
    p.move(1);
    expect(search(p, '')).toBe('A+ B+ Projects/Atlas');
    expect([p.first, p.lit]).toEqual([2, 0]);
  });
});

describe('the row the keys are on', () => {
  it('goes up and down, stops at the ends, and goes where the pointer is', () => {
    const { p } = opened({ first: on('t3') });
    expect(p.lit).toBe(0);
    p.move(-1);
    expect(p.lit).toBe(0);
    p.move(1);
    p.move(1);
    p.move(1);
    expect(p.lit).toBe(2);
    p.point('B');
    expect(p.lit).toBe(1);
    // Nothing is found: there is no row, and back with all the labels it is the first.
    p.type('zzz');
    p.move(1);
    expect([p.lit, p.enter()]).toEqual([0, false]);
  });

  it("stays on its label when Gmail's list takes over, and on the first row when nothing was typed or moved yet", () => {
    const { labels, p } = opened({ first: on('t3') });
    labels.come('Aa', 'A', 'B', 'Projects/Atlas');
    p.labelsRead();
    expect([p.lit, p.rows()![0]!.label]).toEqual([0, 'Aa']);
    const moved = opened({ first: on('t3') });
    moved.p.move(1);
    moved.labels.come('Aa', 'A', 'Ab', 'B');
    moved.p.labelsRead();
    expect(moved.p.rows()![moved.p.lit]!.label).toBe('B');
    const typed = opened({ first: on('t3') });
    typed.p.type('at');
    typed.labels.come('Atom', 'Projects/Atlas');
    typed.p.labelsRead();
    expect(typed.p.rows()![typed.p.lit]!.label).toBe('Projects/Atlas');
  });
});

describe('picking a label', () => {
  it('puts it on or takes it off, shows at once, and leaves the row where it is', () => {
    const { p, told } = opened({ first: on('t1') });
    p.pick('Projects/Atlas');
    p.pick('A');
    expect(listed(p)).toBe('A B+ Projects/Atlas+');
    expect(told()).toEqual(['+Projects/Atlas t1', '-A t1']);
  });

  it('is what Enter does to the label the keys are on', () => {
    const { p, told } = opened({ first: on('t3') });
    p.type('atl');
    expect(p.enter()).toBe(true);
    // The text stays, and so does the row: once more, and it is off again.
    expect([p.text, listed(p)]).toEqual(['atl', 'Projects/Atlas+']);
    p.enter();
    expect(told()).toEqual(['+Projects/Atlas t3', '-Projects/Atlas t3']);
  });

  it('puts a label only some of the conversations have on all of them, and then takes it off all', () => {
    const { core, p, told } = opened({ first: tick('t1', 't2', 't3') });
    expect(listed(p)).toBe('A~ B~ Projects/Atlas');
    p.pick('A');
    expect(row(p, 'A').check).toBe('on');
    // (Told only for the one that did not have it.)
    expect(told()).toEqual(['+A t3']);
    p.pick('A');
    expect(row(p, 'A').check).toBe('off');
    expect(core.facts('t1')!.labels).toEqual(['B']);
  });

  it('is one change each: z takes back the last one', () => {
    const { core, p } = opened({ first: on('t3') });
    p.pick('A');
    p.pick('B');
    core.undo();
    expect(core.facts('t3')!.labels).toEqual(['A']);
    expect(listed(p)).toBe('A+ B Projects/Atlas');
    core.undo();
    expect(core.facts('t3')!.labels).toEqual([]);
  });

  it('shows a change that came from somewhere else too, with every label in its place', () => {
    const { core, p } = opened({ first: on('t1') });
    core.news(INBOX, [mail('t1', ['B', 'Projects/Atlas'])]);
    expect(listed(p)).toBe('A B+ Projects/Atlas+');
    expect(p.first).toBe(2);
  });

  it('is on its way until Gmail made the change, and says so when Gmail did not', () => {
    const { core, p } = opened({ first: on('t3') });
    expect(row(p, 'A').pending).toBe(false);
    p.pick('A');
    const c = core.commands.open()[0]!;
    expect(row(p, 'A')).toMatchObject({ check: 'on', pending: true, failed: false });
    core.update((cs) => {
      cs.start(c, c.ids);
      cs.told(c);
    });
    expect(row(p, 'A').pending).toBe(true);
    core.update((cs) => cs.acked(c));
    expect(row(p, 'A')).toMatchObject({ check: 'on', pending: false, failed: false });
    // Told twice, and Gmail shows it without the label each time.
    p.pick('B');
    const d = core.commands.open()[0]!;
    for (let i = 0; i < 2; i++) {
      core.update((cs) => {
        cs.start(d, d.ids);
        cs.told(d);
      });
      core.news(INBOX, [mail('t3', ['A'])]);
    }
    expect(row(p, 'B')).toMatchObject({ check: 'off', pending: false, failed: true });
    // Tried again, it is on its way like any other.
    p.pick('B');
    expect(row(p, 'B')).toMatchObject({ check: 'on', pending: true, failed: false });
  });
});

describe('a change that would take the conversation out of the list on screen', () => {
  it("waits for the picker to close: the bundle's own label shows as off, and the row stays", () => {
    const { core, p, told } = opened({ key: labelView('A'), first: on('t2') });
    p.pick('A');
    expect(row(p, 'A')).toMatchObject({ check: 'off', pending: false, failed: false });
    expect(core.rows()).toEqual(['t1', 't2']);
    // Another label goes at once.
    p.pick('B');
    expect(told()).toEqual(['+B t2']);
    p.finish();
    expect(told()).toEqual(['+B t2', '-A t2']);
    expect(core.rows()).toEqual(['t1']);
    expect(core.view.cursor).toBe('t1');
    // The last one is the one z takes back.
    core.undo();
    expect(core.rows()).toEqual(['t1', 't2']);
  });

  it('picked once more is as if nothing had been: Gmail is told nothing', () => {
    const { core, p, told } = opened({ key: labelView('A'), first: on('t2') });
    p.pick('A');
    p.pick('A');
    expect(row(p, 'A').check).toBe('on');
    p.finish();
    expect(told()).toEqual([]);
    expect(core.rows()).toEqual(['t1', 't2']);
  });

  it('in "No label" is any label put on, and they go on in the order they were picked', () => {
    const { core, p, told } = opened({ key: NO_LABEL });
    expect(core.rows()).toEqual(['t3']);
    p.pick('B');
    p.pick('A');
    p.pick('Projects/Atlas');
    p.pick('A');
    expect(listed(p)).toBe('A B+ Projects/Atlas+');
    expect([told(), core.rows()]).toEqual([[], ['t3']]);
    p.finish();
    expect(told()).toEqual(['+B t3', '+Projects/Atlas t3']);
    expect(core.facts('t3')!.labels).toEqual(['B', 'Projects/Atlas']);
  });

  it('is not one where another label keeps it in the bundle, nor in the whole inbox', () => {
    const nested = opened({ key: labelView('P'), settings: { nested: 'parent' }, mails: [mail('t1', ['P/a', 'P/b'])] });
    nested.p.pick('P/a');
    expect(nested.told()).toEqual(['-P/a t1']);
    const inbox = opened({ first: on('t2') });
    inbox.p.pick('A');
    expect(inbox.told()).toEqual(['-A t2']);
  });

  it('takes the reading along when the picker closes: on to the next email, or back to the list', () => {
    const beside = opened({ key: labelView('A'), first: (c) => c.open('t1') });
    beside.p.pick('A');
    expect(beside.core.view.open).toBe('t1');
    beside.p.finish();
    expect(beside.core.view.open).toBe('t2');
    const alone = opened({ key: labelView('A'), first: (c) => c.open('t1'), then: 'list' });
    alone.p.pick('A');
    alone.p.finish();
    expect([alone.core.view.open, alone.core.view.cursor]).toEqual([null, 't2']);
  });
});

describe("a label entered before Gmail's labels are there", () => {
  it('is picked when they are, if it is among them', () => {
    const { labels, p, told } = opened({ first: on('t3') });
    p.type('rare');
    expect([p.enter(), p.waits]).toEqual([false, true]);
    expect(told()).toEqual([]);
    labels.come('A', 'Rare/One', 'Rare/Two');
    expect(p.labelsRead()).toBe(true);
    expect(told()).toEqual(['+Rare/One t3']);
    // Once.
    expect([p.labelsRead(), p.waits]).toEqual([false, false]);
    expect(told()).toEqual(['+Rare/One t3']);
  });

  it('is nothing when it is not among them, when the text was cleared meanwhile, or when nothing was typed', () => {
    for (const before of [
      (p: Picking) => (p.type('other'), p.enter()),
      (p: Picking) => (p.type('rare'), p.enter(), p.type('')),
      (p: Picking) => (p.enter(), p.type('rare')),
    ]) {
      const { labels, p, told } = opened({ mails: [mail('t3')] });
      before(p);
      labels.come('Rare');
      expect(p.labelsRead()).toBe(false);
      expect(told()).toEqual([]);
    }
  });

  it('is nothing to wait for once they were read: there is no such label', () => {
    const { labels, p } = opened({ first: on('t3') });
    labels.come('A');
    p.labelsRead();
    p.type('zzz');
    expect([p.enter(), p.waits]).toEqual([false, false]);
  });
});

describe('the picker has nothing left to be about', () => {
  it('when none of its conversations is in the list any more', () => {
    const { core, p } = opened({ first: tick('t1', 't3') });
    core.left(['t1']);
    expect(p.over).toBe(false);
    core.left(['t3']);
    expect(p.over).toBe(true);
  });

  it('when its email is not being read any more, and not for an email that was open beside ticked rows', () => {
    const { core, p } = opened({ first: (c) => c.open('t1') });
    expect(p.over).toBe(false);
    core.close();
    expect(p.over).toBe(true);
    const ticked = opened({ first: (c) => (c.open('t1'), c.pick('t2')) });
    expect(ticked.p.ids).toEqual(['t2']);
    ticked.core.close();
    expect(ticked.p.over).toBe(false);
  });
});

describe("Gmail's categories", () => {
  const CATS = ['Social', 'Promotions', 'Updates', 'Forums'];
  /** Read for its conversations: they are in `at` (some of them, or all). */
  const read = (o: Set, said: Record<string, 'on' | 'off' | 'some'>) => {
    const w = opened(o);
    w.labels.said = said;
    w.labels.come('A', 'B', 'Projects/Atlas', ...CATS);
    w.p.labelsRead();
    return w;
  };

  it('stand among the labels; the one the conversation is in is with its own', () => {
    const { p } = read({ first: on('t2') }, { A: 'on', Social: 'on' });
    expect([listed(p), p.first]).toEqual(['A+ Social+ B Projects/Atlas Promotions Updates Forums', 2]);
    expect(read({ first: tick('t1', 't2') }, { Social: 'some' }).p.rows()!.find((r) => r.label === 'Social')!.check).toBe('some');
  });

  it('one that is picked takes the conversation out of the one it was in, and stays until another is picked', () => {
    const { core, p, told } = read({ first: on('t3') }, { Social: 'on' });
    p.pick('Social');
    expect([told(), listed(p)]).toEqual([[], 'Social+ A B Projects/Atlas Promotions Updates Forums']);
    p.pick('Forums');
    expect([told(), listed(p), row(p, 'Forums').pending]).toEqual([['+Forums t3'], 'Social A B Projects/Atlas Promotions Updates Forums+', true]);
    p.pick('Forums');
    p.pick('Updates');
    expect([told(), listed(p)]).toEqual([['+Forums t3', '+Updates t3'], 'Social A B Projects/Atlas Promotions Updates+ Forums']);
    // It is no label of the conversation's: nothing on our screen changes for it.
    expect([core.facts('t3')!.labels, core.bundles().map((b) => b.name)]).toEqual([[], ['Inbox', 'A', 'Atlas', 'B', 'No label']]);
  });

  it('one that Gmail did not take is as it was, and says so', () => {
    const { core, p } = read({ first: on('t3') }, { Social: 'on' });
    p.pick('Forums');
    core.commands.open()[0]!.state = 'failed';
    expect([listed(p), row(p, 'Forums').failed]).toEqual(['Social+ A B Projects/Atlas Promotions Updates Forums', true]);
  });

  it('does not wait for the picker to close in "No label": the conversation stays there', () => {
    const { core, p, told } = read({ key: NO_LABEL }, {});
    p.pick('Social');
    expect([told(), core.rows(NO_LABEL)]).toEqual([['+Social t3'], ['t3']]);
    p.pick('A');
    expect([told(), core.rows(NO_LABEL)]).toEqual([['+Social t3'], ['t3']]);
    p.finish();
    expect([told(), core.rows(NO_LABEL)]).toEqual([['+Social t3', '+A t3'], []]);
  });

  it('none is said to be on while that is not known', () => {
    const { labels, p } = opened({ first: on('t3') });
    labels.come('A', ...CATS);
    p.labelsRead();
    expect(listed(p)).toBe('A Social Promotions Updates Forums');
  });
});
