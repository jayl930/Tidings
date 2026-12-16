import { describe, expect, it } from 'vitest';
import { onlyHover } from './hover';

const rec = (oldValue: string | null, now: string, attributeName = 'class', type: MutationRecordType = 'attributes') => ({
  type,
  attributeName,
  oldValue,
  target: { className: now },
});

describe('onlyHover', () => {
  it('lets a row hover in and out go by', () => {
    expect(onlyHover([rec('zA yO btb', 'zA yO btb aqw')])).toBe(true);
    expect(onlyHover([rec('zA yO btb aqw', 'zA yO btb')])).toBe(true);
    // Both in one batch: the first record already sees the final class.
    expect(onlyHover([rec('zA zE', 'zA zE'), rec('zA zE aqw', 'zA zE')])).toBe(true);
  });
  it('lets button, star and checkbox hovers go by', () => {
    expect(onlyHover([rec('T-I J-J5-Ji', 'T-I J-J5-Ji T-I-JW')])).toBe(true);
    expect(onlyHover([rec('T-KT', 'T-KT T-KT-JW'), rec('T-Jo J-J5-Ji T-Jo-JW', 'T-Jo J-J5-Ji')])).toBe(true);
  });
  it('reads the page for anything else', () => {
    expect(onlyHover([])).toBe(false);
    expect(onlyHover([rec('zA yO aqw', 'zA yO x7 aqw')])).toBe(false); // a tick
    expect(onlyHover([rec('zA yO', 'zA yO btb')])).toBe(false); // Gmail's cursor
    expect(onlyHover([rec('zA zE', 'zA yO aqw')])).toBe(false); // read
    expect(onlyHover([rec('zA', 'zA aqw'), rec(null, '', 'class', 'childList')])).toBe(false);
    expect(onlyHover([rec('a', 'b', 'style')])).toBe(false);
    expect(onlyHover([rec(null, 'zA aqw')])).toBe(false);
  });
});
