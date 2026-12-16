import { describe, expect, it } from 'vitest';
import { hintText } from './searchHint';

describe('hintText', () => {
  it('shows the text Gmail settled on last time while Gmail still shows its first one', () => {
    expect(hintText('Search mail', 'Ask Gmail', 1200, false)).toBe('Ask Gmail');
  });
  it('follows Gmail once its placeholder changes', () => {
    expect(hintText('Ask Gmail', 'Ask Gmail', 4600, true)).toBe('Ask Gmail');
    expect(hintText('Search mail', 'Ask Gmail', 4600, true)).toBe('Search mail');
  });
  it('uses Gmail\'s text when nothing is saved or Gmail never changed it', () => {
    expect(hintText('Search mail', null, 500, false)).toBe('Search mail');
    expect(hintText('Gmail 검색', 'Ask Gmail', 9000, false)).toBe('Gmail 검색');
  });
});
