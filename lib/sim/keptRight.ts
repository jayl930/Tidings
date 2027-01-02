/**
 * For random use (randomRun.ts): what the core keeps of the lists it works out
 * from the mail (lib/core/kept.ts) is what they would be worked out anew, every
 * single time one of them is asked for. A change of the mail that does not say
 * so, or something a list goes by that is not named, shows here in the step
 * in which the user would have seen old rows.
 */
import { Kept } from '../core/kept';

/** They say the same. (Lists, maps, sets and plain objects of those.) */
export function alike(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (a instanceof Map && b instanceof Map) return alike([...a], [...b]);
  if (a instanceof Set && b instanceof Set) return alike([...a], [...b]);
  const [x, y] = [Object.entries(a), Object.entries(b)];
  return x.length === y.length && x.every(([k, v], i) => k === y[i]![0] && alike(v, y[i]![1]));
}

/** `fn` runs with that looked at. */
export function keptRight<T>(fn: () => T): T {
  const { of } = Kept.prototype;
  Kept.prototype.of = function (this: Kept<unknown>, from, work) {
    let made = false;
    const is = of.call(this, from, () => ((made = true), work()));
    const now = made ? is : work();
    if (!alike(is, now)) throw new Error(`what is kept is ${JSON.stringify(is)}, and would be ${JSON.stringify(now)}`);
    return is;
  } as typeof of;
  try {
    return fn();
  } finally {
    Kept.prototype.of = of;
  }
}
