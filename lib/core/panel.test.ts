/**
 * The bundles the panel lists: which ones, in what order and with what
 * counts, and an order that holds still while the counts change.
 */
import { describe, expect, it } from 'vitest';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { inView } from './bundles';
import { bundlesOf, DEFAULT_PANEL, homeEntry, inboxEntry, keepOrder, orderOf, pinnedAs, pinnedBundles, type BundleInfo, type PanelSettings } from './panel';
import { labelView, NO_LABEL, type Facts } from './types';

/**
 * The panel reckoned in another way, to hold `bundlesOf` against: from the
 * bundles there could be, each with its mail, and not from the mail. (When
 * it was written it gave what the panel of the version before gave, for all
 * of the random cases below.)
 */
function reckoned(rows: readonly Facts[], s: PanelSettings): BundleInfo[] {
  const parent = s.nested === 'parent';
  const top = (l: string) => l.replace(/\/.*/, '');
  /** A label of the bundle `b` that counts. */
  const its = (b: string) => (l: string) => (parent ? top(l) : l) === b && !s.hidden.includes(l) && !s.hidden.includes(b);
  const entry = (b: string | null): BundleInfo => {
    const mails = rows.filter((r) => (b === null ? !r.labels.some((l) => its(parent ? top(l) : l)(l)) : r.labels.some(its(b))));
    const colors = b === null ? [] : mails.flatMap((r) => r.labels.filter(its(b)).map((l) => [l, r.labelColors[l]] as const)).filter(([, c]) => c);
    const [total, unread] = [mails.length, mails.filter((r) => r.unread).length];
    const cut = parent || b === null ? -1 : b.lastIndexOf('/');
    return {
      ...(b === null ? { key: NO_LABEL, kind: 'nolabel', name: 'No label' } : { key: labelView(b), kind: 'label', label: b, name: b.slice(cut + 1), ...(cut < 0 ? {} : { parent: b.slice(0, cut) }) }),
      total,
      unread,
      // The last word its own label had on it, else the first a label under it had.
      color: (colors.findLast(([l]) => l === b) ?? colors[0])?.[1] ?? '',
      pinned: b !== null && s.pinned.some((p) => (parent ? top(p) : p) === b),
      done: !(s.countMode === 'unread' ? unread : total),
    };
  };
  const names = [...new Set([...s.pinned, ...rows.flatMap((r) => r.labels)].map((l) => (parent ? top(l) : l)))];
  const all = names.filter((b) => !s.hidden.includes(b)).map(entry);
  // (The best place first: most unread, then most mail, then by name.)
  const before = (a: BundleInfo, b: BundleInfo) => a.unread > b.unread || (a.unread === b.unread && (a.total > b.total || (a.total === b.total && a.name < b.name)));
  const others = all.filter((b) => !b.pinned && b.total > 0);
  const sorted = others.map((b) => [others.filter((x) => before(x, b)).length, b] as const).sort(([a], [b]) => a - b).map(([, b]) => b);
  return [...all.filter((b) => b.pinned), ...[...sorted, ...(s.showNoLabel ? [entry(null)] : [])].filter((b) => !s.hideDone || !b.done)];
}

const read = (id: string, labels: string[] = []) => mail(id, labels, { unread: false });
const unread = (id: string, labels: string[] = []) => mail(id, labels, { unread: true });

describe('the bundles of the panel', () => {
  it('are the pinned ones in the order they were pinned, then the others by most unread, then No label', () => {
    const rows = [unread('1', ['Work']), read('2', ['Work']), unread('3', ['News']), unread('4', ['News']), read('5', ['Bills']), read('6')];
    const list = bundlesOf(rows, { ...DEFAULT_PANEL, pinned: ['Bills'] });
    expect(list.map((b) => [b.key, b.total, b.unread, b.pinned])).toEqual([
      [labelView('Bills'), 1, 0, true],
      [labelView('News'), 2, 2, false],
      [labelView('Work'), 2, 1, false],
      [NO_LABEL, 1, 0, false],
    ]);
  });

  it('a pinned bundle is listed with nothing in it, any other with nothing left is not', () => {
    const rows = [read('1', ['Read']), unread('2', ['New'])];
    const s: PanelSettings = { ...DEFAULT_PANEL, pinned: ['Gone', 'Read'], countMode: 'unread' };
    expect(bundlesOf(rows, s).map((b) => [b.key, b.done])).toEqual([
      [labelView('Gone'), true],
      [labelView('Read'), true],
      [labelView('New'), false],
    ]);
    // With nothing unread a bundle that is not pinned is not listed, and No label neither.
    expect(bundlesOf([read('1', ['Read']), read('2')], { ...s, pinned: [] })).toEqual([]);
    // Told to keep them, they stay.
    expect(bundlesOf([read('1', ['Read']), read('2')], { ...s, pinned: [], hideDone: false }).map((b) => b.key)).toEqual([labelView('Read'), NO_LABEL]);
    // And No label is not listed at all when it is turned off.
    expect(bundlesOf([unread('2')], { ...DEFAULT_PANEL, showNoLabel: false })).toEqual([]);
  });

  it('a nested label is called by its last part, and in parent mode it is one bundle with the labels beside it', () => {
    const rows = [read('1', ['Team/Ops']), unread('2', ['Team/Dev']), read('3', ['Team'])];
    expect(bundlesOf(rows, DEFAULT_PANEL).map((b) => [b.label, b.name, b.parent])).toEqual([
      ['Team/Dev', 'Dev', 'Team'],
      ['Team/Ops', 'Ops', 'Team'],
      ['Team', 'Team', undefined],
    ]);
    const parent = bundlesOf(rows, { ...DEFAULT_PANEL, nested: 'parent', pinned: ['Team/Ops'] });
    expect(parent.map((b) => [b.key, b.name, b.parent, b.total, b.unread, b.pinned])).toEqual([[labelView('Team'), 'Team', undefined, 3, 1, true]]);
  });

  it("takes the bundle's colour from its own label, and from a label under it until that one shows", () => {
    const sub = mail('1', ['Team/Ops']);
    sub.labelColors = { 'Team/Ops': 'rgb(1, 2, 3)' };
    const own = mail('2', ['Team']);
    own.labelColors = { Team: 'rgb(9, 9, 9)' };
    const s: PanelSettings = { ...DEFAULT_PANEL, nested: 'parent' };
    expect(bundlesOf([sub], s)[0]!.color).toBe('rgb(1, 2, 3)');
    expect(bundlesOf([sub, own], s)[0]!.color).toBe('rgb(9, 9, 9)');
    expect(bundlesOf([mail('3', ['Plain'])], s)[0]!.color).toBe('');
  });

  it('are those one comes to by another way of counting, for any labels and settings', () => {
    const rand = rng(11);
    const labels = ['A', 'B', 'P/x', 'P/y', 'P', 'Q/z', 'R'];
    const some = (p: number) => labels.filter(() => rand() < p);
    for (let round = 0; round < 300; round++) {
      const s: PanelSettings = {
        ...DEFAULT_PANEL,
        hidden: rand() < 0.3 ? some(0.2) : [],
        nested: rand() < 0.5 ? 'parent' : 'leaf',
        pinned: rand() < 0.6 ? some(0.3) : [],
        countMode: rand() < 0.5 ? 'unread' : 'all',
        showNoLabel: rand() < 0.8,
        hideDone: rand() < 0.7,
      };
      const rows = Array.from({ length: Math.floor(rand() * 14) }, (_, i) => {
        const m = mail('t' + i, some(0.25), { unread: rand() < 0.4 });
        for (const l of m.labels) if (rand() < 0.5) m.labelColors[l] = `rgb(${Math.floor(rand() * 255)}, 0, 0)`;
        return m;
      });
      const ours = bundlesOf(rows, s);
      expect(ours, JSON.stringify(s)).toEqual(reckoned(rows, s));
      // And each one's list is the mail counted for it.
      for (const b of ours) expect(rows.filter((r) => inView(b.key, r, s)).length, b.key).toBe(b.total);
    }
  });
});

describe('the two screens that are no bundles', () => {
  it('say how much is on them, read or not, and how much of that is unread', () => {
    const rows = [mail('t1', ['A']), mail('t2', [], { unread: false }), mail('t3', [], { unread: false })];
    for (const entry of [inboxEntry(rows), homeEntry(rows)]) expect(entry).toMatchObject({ total: 3, unread: 1, done: false });
  });

  it('are never done, with nothing on them', () => {
    for (const entry of [inboxEntry([]), homeEntry([])]) expect(entry).toMatchObject({ total: 0, unread: 0, done: false });
  });
});

describe('the order the panel keeps', () => {
  const b = (name: string, more: Partial<BundleInfo> = {}): BundleInfo => ({ key: labelView(name), kind: 'label', label: name, name, total: 1, unread: 0, color: '', pinned: false, done: false, ...more });
  const none: BundleInfo = { key: NO_LABEL, kind: 'nolabel', name: 'No label', total: 1, unread: 0, color: '', pinned: false, done: false };
  const keys = (list: BundleInfo[]) => list.map((x) => x.name);

  it('is the live one while nothing is held', () => {
    const live = [b('Pin', { pinned: true }), b('A'), b('B'), none];
    expect(keepOrder(null, live)).toEqual(live);
    expect(orderOf(live)).toEqual([labelView('A'), labelView('B')]);
  });

  it('holds the unpinned bundles where they were when their counts change places', () => {
    const held = [labelView('A'), labelView('B'), labelView('C')];
    const live = [b('Pin', { pinned: true }), b('C'), b('A'), b('B'), none];
    expect(keys(keepOrder(held, live))).toEqual(['Pin', 'A', 'B', 'C', 'No label']);
  });

  it('puts a new bundle after the one it follows, and a bundle that left leaves no gap', () => {
    const held = [labelView('A'), labelView('B'), labelView('C')];
    expect(keys(keepOrder(held, [b('C'), b('New'), b('A')]))).toEqual(['A', 'C', 'New']);
    expect(keys(keepOrder(held, [b('First'), b('B'), b('A')]))).toEqual(['First', 'A', 'B']);
  });

  it('never moves a pinned bundle or No label, whatever is held', () => {
    const live = [b('P1', { pinned: true }), b('P2', { pinned: true }), b('B'), b('A'), none];
    expect(keys(keepOrder([labelView('A'), labelView('B'), labelView('P2'), NO_LABEL], live))).toEqual(['P1', 'P2', 'A', 'B', 'No label']);
    expect(keys(keepOrder([labelView('A')], [b('P1', { pinned: true }), none]))).toEqual(['P1', 'No label']);
  });
});

describe('the pinned bundles, as the settings page lists and moves them', () => {
  const pinned = ['Work', 'Clients/Acme', 'News', 'Clients/Beta'];

  it('are the labels themselves, and with a bundle per top label those, each once', () => {
    expect(pinnedBundles({ pinned, nested: 'leaf' })).toEqual(pinned);
    expect(pinnedBundles({ pinned, nested: 'parent' })).toEqual(['Work', 'Clients', 'News']);
  });

  it('move with every label that is pinned under them', () => {
    expect(pinnedAs({ pinned, nested: 'leaf' }, ['News', 'Work', 'Clients/Beta', 'Clients/Acme'])).toEqual(['News', 'Work', 'Clients/Beta', 'Clients/Acme']);
    expect(pinnedAs({ pinned, nested: 'parent' }, ['News', 'Clients', 'Work'])).toEqual(['News', 'Clients/Acme', 'Clients/Beta', 'Work']);
  });
});
