import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, groupRows } from '../bundles/group';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { bundleLabels, DEFAULT_GROUPING, inView, isBundleList, type Grouping } from './bundles';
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

  it('knows which lists it has rules for', () => {
    expect([INBOX, NO_LABEL, labelView('A')].map(isBundleList)).toEqual([true, true, true]);
    expect(['home', 'id:t1', 'sent'].map(isBundleList)).toEqual([false, false, false]);
  });
});

describe('the panel and the list agree', () => {
  it("every bundle's list holds exactly the mail groupRows counts for it, for any labels and settings", () => {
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
      const bundles = groupRows(rows, { ...DEFAULT_SETTINGS, hidden: [...g.hidden], nested: g.nested, hideDone: false, showNoLabel: true });
      for (const b of bundles) {
        expect(
          rows.filter((r) => inView(b.key, r, g)).length,
          `${b.key} with ${JSON.stringify(g)}`,
        ).toBe(b.total);
      }
      // And no bundle is missing from the panel: every conversation is in one that groupRows lists.
      const keys = bundles.map((b) => b.key);
      for (const r of rows) expect(keys.some((k) => inView(k, r, g))).toBe(true);
    }
  });
});
