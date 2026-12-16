import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../bundles/group';
import { settings } from '../state';
import { bundleQuery, searchHash } from './nav';

// Which lists may a label fill run in (QA 2026-12-14, D31): taking the label
// off for a moment must not take the conversation out of the list.
// watch.ts reads location.hash when it loads.
(globalThis as { location?: unknown }).location ??= { hash: '' };
const { labelFillSafe } = await import('./watch');

settings.value = { ...DEFAULT_SETTINGS, hideDone: false, pinned: ['3.Projects', 'Work'], include: { '3.Projects': [{ id: '#t1', subject: 'Kickoff' }] } };

describe('labelFillSafe', () => {
  it('allows the inbox', () => {
    expect(labelFillSafe('3.Projects', '#inbox')).toBe(true);
  });
  it("allows the label's bundle while it also finds them by subject", () => {
    expect(labelFillSafe('3.Projects', searchHash(bundleQuery('3.Projects', 'hyphen', ['Kickoff'])))).toBe(true);
  });
  it('allows another bundle and No label', () => {
    expect(labelFillSafe('3.Projects', searchHash(bundleQuery('Work')))).toBe(true);
    expect(labelFillSafe('3.Projects', searchHash('in:inbox has:nouserlabels'))).toBe(true);
  });
  it('refuses the plain label search and View all', () => {
    expect(labelFillSafe('3.Projects', searchHash(bundleQuery('3.Projects')))).toBe(false);
    expect(labelFillSafe('3.Projects', searchHash('label:3.projects'))).toBe(false);
  });
  it("refuses a search of the user's own", () => {
    expect(labelFillSafe('3.Projects', searchHash('label:3.projects from:someone'))).toBe(false);
    expect(labelFillSafe('3.Projects', searchHash('from:someone'))).toBe(false);
    expect(labelFillSafe('3.Projects', '#sent')).toBe(false);
  });
});
