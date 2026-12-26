/** The process a file of tests runs in hears of others between two tests (breathe.ts). */
import { expect, it } from 'vitest';

let heard = false;

it('a test that waits for nothing', () => {
  setImmediate(() => (heard = true));
  expect(heard).toBe(false);
});

it('what came meanwhile is heard before the next one', () => {
  expect(heard).toBe(true);
});
