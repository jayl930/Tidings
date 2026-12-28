import { describe, expect, it } from 'vitest';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { bundleLabels, DEFAULT_GROUPING, inView, type Grouping } from './bundles';
import { bundlesOf, DEFAULT_PANEL } from './panel';
import { INBOX, labelView, NO_LABEL } from './types';

describe('inView', () => {
  it('the inbox holds every conversation in it, a bundle those with its label, No label the rest', () => {
    const a = mail('a', ['A']);
    const none = mail('n');
    expect(inView(INBOX, a, DEFAULT_GROUPING)).toBe(true);
    expect(inView(labelView('A'), a, DEFAULT_GROUPING)).toBe(true);
    expect(inView(labelView('B'), a, DEFAULT_GROUPING)).toBe(false);
    expect(inView(NO_LABEL, a, DEFAULT_GROUPING)).toBe(false);
    expect(inView(NO_LABEL, none, DEFAULT_GROUPING)).toBe(true);
  });

  it('archived mail is in no bundle', () => {
    const gone = mail('a', ['A'], { inbox: false });
    for (const v of [INBOX, NO_LABEL, labelView('A')]) expect(inView(v, gone, DEFAULT_GROUPING)).toBe(false);
  });

  it('a conversation with two labels is in both bundles', () => {
    const ab = mail('x', ['A', 'B']);
    expect(inView(labelView('A'), ab, DEFAULT_GROUPING)).toBe(true);
    expect(inView(labelView('B'), ab, DEFAULT_GROUPING)).toBe(true);
  });

  it('a hidden label makes no bundle: mail with only that label is in No label', () => {
    const g: Grouping = { hidden: ['A'], nested: 'leaf' };
    expect(bundleLabels(mail('a', ['A', 'B']), g)).toEqual(['B']);
    expect(inView(NO_LABEL, mail('a', ['A']), g)).toBe(true);
    expect(inView(labelView('A'), mail('a', ['A']), g)).toBe(false);
  });

  it('parent mode: sublabels fall in their top-level bundle', () => {
    const g: Grouping = { hidden: [], nested: 'parent' };
    expect(bundleLabels(mail('a', ['P/x', 'P/y', 'Q']), g)).toEqual(['P', 'Q']);
    expect(inView(labelView('P'), mail('a', ['P/x']), g)).toBe(true);
    expect(inView(labelView('P/x'), mail('a', ['P/x']), g)).toBe(false);
  });
});

describe('the panel and the list agree', () => {
  /** How much mail each bundle has, counted conversation by conversation. */
  const counted = (rows: readonly { labels: string[] }[], g: Grouping): Map<string, number> => {
    const of = new Map<string, number>();
    for (const { labels } of rows) {
      const names = labels.flatMap((l) => {
        const name = g.nested === 'parent' ? /^[^/]*/.exec(l)![0] : l;
        return g.hidden.some((h) => h === l || h === name) ? [] : [labelView(name)];
      });
      for (const key of names.length ? new Set(names) : [NO_LABEL]) of.set(key, (of.get(key) ?? 0) + 1);
    }
    return of;
  };

  it("every bundle's list holds exactly the mail the panel counts for it, for any labels and settings", () => {
    const rand = rng(7);
    const labels = ['A', 'B', 'P/x', 'P/y', 'P', 'Q/z'];
    for (let round = 0; round < 200; round++) {
      const g: Grouping = { hidden: rand() < 0.3 ? [labels[Math.floor(rand() * labels.length)]!] : [], nested: rand() < 0.5 ? 'parent' : 'leaf' };
      const rows = Array.from({ length: 1 + Math.floor(rand() * 12) }, (_, i) =>
        mail(
          't' + i,
          labels.filter(() => rand() < 0.25),
        ),
      );
      const want = counted(rows, g);
      // Every bundle there could be, those with nothing in them too.
      for (const key of [NO_LABEL, ...labels.map(labelView), labelView('Q')]) {
        expect(
          rows.filter((r) => inView(key, r, g)).length,
          `${key} with ${JSON.stringify(g)}`,
        ).toBe(want.get(key) ?? 0);
      }
      // And the panel lists those that have something, with that count: every conversation is in one of them.
      const bundles = bundlesOf(rows, { ...DEFAULT_PANEL, ...g, hideDone: false });
      expect(new Map(bundles.map((b) => [b.key, b.total]))).toEqual(new Map([[NO_LABEL, 0], ...want]));
      for (const r of rows) expect(bundles.some((b) => inView(b.key, r, g))).toBe(true);
    }
  });
});
