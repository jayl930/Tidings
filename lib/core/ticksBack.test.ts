/**
 * z after a bundle was cleared of which rows were ticked (ticks.ts): the key
 * used the ticks up, so they are there again, and the cursor is where it was.
 * Without ticks it is on the bundle's first row, new mail and all. (Random use,
 * "1009,paged": its rule knew only of the second.)
 */
import { expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { INBOX, labelView } from './types';

it.each([
  { ticked: ['a1', 'a3'], cursor: 'a2' },
  { ticked: [], cursor: 'a1' },
])('z after a bundle was cleared with $ticked ticked: the cursor is on $cursor', ({ ticked, cursor }) => {
  const c = new Core(() => DEFAULT_PANEL);
  c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B']), mail('a2', ['A']), mail('a3', ['A'])], true, true);
  c.show(labelView('A'), 'panel');
  for (const id of ticked) c.pick(id);
  c.move(1);
  c.zone('panel');
  expect(c.view.cursor).toBe('a2');
  c.clear({ type: 'archive' });
  expect(c.view.key).toBe(labelView('B'));
  c.undo();
  expect([c.view.key, c.view.picked, c.view.cursor]).toEqual([labelView('A'), ticked, cursor]);
});
