// @vitest-environment happy-dom
/**
 * Both structures write one label log: the same changes to the same mail
 * make the same entries in it, whichever of the two the tab runs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyOp } from '../core/ops';
import { labelLog, LOG_MAX, sawLabels } from '../labelLog';
import { mail } from '../sim/world';
import { prefs, DEFAULT_PREFS as OLD_PREFS } from '../state';
import { withChange, type LabelChange } from './labelLog';
import { browserClock } from './outside';
import { asPrefs, DEFAULT_PREFS } from './stored';

const NOON = Date.UTC(2026, 11, 25, 12);
const MINUTE = 60_000;

/** One change to a conversation, `min` minutes after noon. */
type Step = [min: number, id: string, label: string, on: boolean];

describe('side by side with the structure in use', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    history.replaceState(null, '', '/mail/u/1/#inbox');
    prefs.value = OLD_PREFS;
    labelLog.value = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Both logs after these changes, made to mail that had these labels at first. (The rows are read once before, as in a tab.) */
  function both(start: Record<string, string[]>, steps: Step[], max?: number): [LabelChange[], LabelChange[]] {
    const run = String(Math.random());
    const mails = new Map(Object.entries(start).map(([id, labels]) => [id, mail(id, labels, { subject: 'About ' + id })]));
    const see = (id: string): void => sawLabels({ id: '#' + id + run, labels: mails.get(id)!.labels, subject: 'About ' + id, from: 'Someone <someone@example.com>', legacyId: 'ab' });
    if (max) prefs.value = { ...OLD_PREFS, logMax: max };
    vi.setSystemTime(NOON);
    for (const id of mails.keys()) see(id);
    let ours: LabelChange[] = [];
    for (const [min, id, label, on] of steps) {
      const at = NOON + min * MINUTE;
      vi.setSystemTime(at);
      const before = mails.get(id)!;
      mails.set(id, applyOp({ type: 'label', label, on }, before));
      see(id);
      ours = withChange(ours, { id: id + run, label, on, before: before.labels, undo: false }, { subject: 'About ' + id, from: 'Someone <someone@example.com>', link: 'https://mail.google.com/mail/u/1/#all/ab' }, at, asPrefs({ logMax: max }).logMax, browserClock(globalThis));
    }
    return [ours, labelLog.peek()];
  }

  it.each<[string, Record<string, string[]>, Step[], number?]>([
    ['one label on', { a: [] }, [[1, 'a', 'Work', true]]],
    ['one label off', { a: ['Work', 'Home'] }, [[1, 'a', 'Work', false]]],
    ['A to B, within five minutes', { a: ['A'] }, [[1, 'a', 'A', false], [4, 'a', 'B', true]]],
    ['the second part later than that', { a: ['A'] }, [[1, 'a', 'A', false], [6, 'a', 'B', true]]],
    ['a third part, five minutes after the second', { a: ['A'] }, [[1, 'a', 'A', false], [5, 'a', 'B', true], [9, 'a', 'C', true]]],
    ['put on and taken off again', { a: ['A'] }, [[1, 'a', 'B', true], [2, 'a', 'B', false]]],
    ['two conversations in turns', { a: ['A'], b: ['Z', 'C'] }, [[1, 'a', 'B', true], [2, 'b', 'A', true], [3, 'a', 'A', false], [4, 'b', 'Z', false]]],
    ['more than are kept', { a: [], b: [], c: [], d: [] }, [[1, 'a', 'X', true], [2, 'b', 'X', true], [3, 'c', 'X', true], [4, 'd', 'X', true]], 3],
  ])('%s: the same entries', (_name, start, steps, max) => {
    const [ours, theirs] = both(start, steps, max);
    expect(theirs.length + (max ?? 0)).toBeGreaterThanOrEqual(0);
    expect(ours).toEqual(theirs);
  });

  it('as many are kept as there', () => {
    expect(DEFAULT_PREFS.logMax).toBe(LOG_MAX);
    expect(DEFAULT_PREFS.logOn).toBe(true);
  });
});
