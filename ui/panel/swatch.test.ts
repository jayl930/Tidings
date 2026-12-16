import { describe, expect, it } from 'vitest';
import { plainChip } from './swatch';

describe('plainChip', () => {
  it('treats Gmail\'s uncoloured light-grey chip as no colour', () => {
    expect(plainChip('rgb(231, 231, 231)')).toBe(true);
    expect(plainChip('rgb(221, 221, 221)')).toBe(true);
  });
  it('keeps real label colours, pastel or dark', () => {
    expect(plainChip('rgb(255, 214, 224)')).toBe(false);
    expect(plainChip('rgb(185, 228, 208)')).toBe(false);
    expect(plainChip('rgb(102, 102, 102)')).toBe(false);
    expect(plainChip('')).toBe(false);
  });
});
