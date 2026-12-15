import { describe, expect, it } from 'vitest';
import { countFromLabel, filterId } from './protocol';

describe('sort protocol', () => {
  it('reads the count in Gmail\'s "Also apply" line', () => {
    expect(countFromLabel('Also apply filter to 1,284 matching conversations.')).toBe(1284);
    expect(countFromLabel('Also apply filter to 3 matching conversations.')).toBe(3);
    expect(countFromLabel('Also apply filter to matching conversations.')).toBeUndefined();
  });
  it('gives a filter the same id while its row is unchanged', () => {
    expect(filterId(0, 'from:(a@b.c)', 'Apply label "X"')).toBe(filterId(0, 'from:(a@b.c)', 'Apply label "X"'));
    expect(filterId(0, 'from:(a@b.c)', 'Apply label "X"')).not.toBe(filterId(1, 'from:(a@b.c)', 'Apply label "X"'));
    expect(filterId(0, 'from:(a@b.c)', 'Apply label "X"')).not.toBe(filterId(0, 'from:(a@b.c)', 'Apply label "Y"'));
  });
});
