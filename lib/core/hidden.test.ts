/** A star Gmail was told of twice, with no word on it, as requests to a port that answers what the test says: the inbox is read until a row shows that mail (Commands.recheck; its limits are in commands.test.ts). */
import { expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { MAX_READS } from './commands';
import { DEFAULT_PANEL } from './panel';
import type { Port, PortEvent } from './port';
import { Runner } from './runner';
import { INBOX, type Facts } from './types';

/** Gmail said nothing the first time, and there was nothing to press the second. `shows`: what each read of the inbox after that brings. */
function reads(shows: (n: number) => Facts[]) {
  const core = new Core(() => DEFAULT_PANEL);
  const asked: string[] = [];
  const says = (what: string) => (): void => void asked.push(what);
  const port = { act: says('act'), undo: says('undo'), read: (list: string) => void asked.push(`read ${list}`), open: says('open'), close: says('close'), hurry: says('hurry'), near: () => true, kept: () => [] } as unknown as Port;
  const runner = new Runner(core, port);
  const say = (ev: PortEvent): void => runner.handle(ev);
  const rows = (some: Facts[], complete: boolean): void => say({ type: 'rows', list: INBOX, stamp: core.mail.tick(), rows: some, complete, asked: true });
  runner.refresh();
  rows([mail('t1'), mail('t2')], true);
  const c = core.actOn(['t1'], { type: 'star', on: true })!;
  say({ type: 'told', cmd: c.id });
  say({ type: 'silent', cmd: c.id });
  // (All of the inbox was read, and that row is not to be gone by: Gmail keeps one that is behind.)
  core.commands.distrust([], true);
  asked.length = 0;
  rows([], false);
  expect(asked).toEqual(['act']);
  asked.length = 0;
  say({ type: 'refused', cmd: c.id });
  let n = 0;
  for (; asked.at(-1) === `read ${INBOX}` && n < 20; n++) asked.length = 0, rows(shows(n), false);
  return { c, n, failures: core.commands.failures };
}

it('the inbox is read once more where a read did not show the mail, and the star is done once one does', () => {
  const { c, n, failures } = reads((n) => (n < 2 ? [] : [{ ...mail('t1'), starred: true }]));
  expect([c.state, n, failures]).toEqual(['done', 3, []]);
});

it('and not without end', () => {
  const { c, n, failures } = reads(() => [mail('t2')]);
  expect([c.state, n, failures]).toEqual(['failed', MAX_READS, [c]]);
});
