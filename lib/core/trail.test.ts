/** The way back that z finds, by itself. (core.test.ts has it with the mail and the screen.) */
import { describe, expect, it } from 'vitest';
import { Trail } from './trail';

/** Change 1 emptied the bundle a, and the screen went on to b. */
const cleared = (): Trail => {
  const t = new Trail();
  t.does(1, true);
  t.went('a', 'b');
  t.did();
  return t;
};

describe('the way back', () => {
  it('is that of the change that is taken back, from where it led, and is gone once it was asked for', () => {
    expect(cleared().back(1, 'b')).toEqual({ cmd: 1, whole: true, from: 'a', to: 'b' });
    expect([cleared().back(2, 'b'), cleared().back(1, 'c')]).toEqual([null, null]);
    const t = cleared();
    t.back(1, 'b');
    expect(t.back(1, 'b')).toBeNull();
  });

  it('is gone once the user made a change that emptied nothing: also where Gmail does not do that one, and z is about the one before it', () => {
    const t = cleared();
    t.does(2, false);
    t.did();
    expect(t.back(1, 'b')).toBeNull();
  });

  it('is not touched by what nobody here did', () => {
    const t = cleared();
    t.did();
    expect(t.back(1, 'b')).not.toBeNull();
  });
});
