/**
 * An archive that is kept back while its email is read (the head of runner.ts
 * says why), and what is not. Random use (899, loaded anew): a change to three
 * went in parts, Gmail had made it to the one the user then read, and the
 * other two waited for the end of that all the same, also where Gmail could
 * have been told in a quiet moment.
 */
import { expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING } from './bundles';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import type { Port } from './port';
import { Runner } from './runner';
import { HOME, INBOX, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };

it('the rest of an archive is not kept back for an email of it that Gmail has archived already', () => {
  const core = new Core(() => ({ ...DEFAULT_PANEL, ...DEFAULT_GROUPING }));
  const asked: string[] = [];
  const port: Port = {
    near: () => false,
    // (The row of t2 is on another page.)
    kept: (ids) => ids.filter((id) => id === 't1'),
    also: () => false,
    act: (_cmd, op, ids) => void asked.push(`act ${op.type} ${ids}`),
    undo: () => {},
    read: (list) => void asked.push(`read ${list}`),
    hurry: () => {},
    open: (id) => void asked.push(`open ${id}`),
    close: () => void asked.push('close'),
  };
  const runner = new Runner(core, port);
  core.loaded(INBOX, core.mail.tick(), ['t1', 't2', 't3'].map((id) => mail(id, [], { unread: false, starred: true })), true, true);
  core.show(HOME, 'list');
  const c = core.actOn(['t1', 't2'], ARCHIVE)!;
  core.open('t1');
  runner.handle({ type: 'told', cmd: c.id });
  runner.handle({ type: 'acked', cmd: c.id, undo: true });
  runner.handle({ type: 'opened', id: 't1', asked: true });
  expect([asked, c.state, c.proven]).toEqual([['act archive t1', 'open t1'], 'queued', ['t1']]);
  expect(runner.keeps(c)).toBe(false);
  runner.quiet(true);
  expect(asked.at(-1)).toBe('act archive t2');
});
