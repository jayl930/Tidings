/**
 * An email the user went to by one of Gmail's own ways, as the core and the
 * runner have it: the email being read when it is in the inbox, a guest
 * until that is known, and in no case one that is closed or opened by us.
 */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import type { Port } from './port';
import { Runner } from './runner';
import { INBOX, labelView, NO_LABEL, type Facts } from './types';

/** The core and the runner, with whatever they ask of Gmail written down. */
function up(rows: readonly Facts[] = []) {
  const asked: string[] = [];
  const port: Port = {
    near: () => false,
    kept: () => [],
    also: () => false,
    act: (_cmd, op, ids) => void asked.push(`${op.type} ${ids.join(' ')}`),
    undo: () => void asked.push('undo'),
    read: () => void asked.push('read'),
    hurry: () => {},
    open: (id) => void asked.push(`open ${id}`),
    close: () => void asked.push('close'),
  };
  const core = new Core(() => DEFAULT_PANEL);
  const runner = new Runner(core, port);
  const read = (complete = true, facts: readonly Facts[] = rows) => runner.handle({ type: 'rows', list: INBOX, stamp: core.mail.tick(), rows: [...facts], complete, asked: true });
  if (rows.length) {
    runner.refresh();
    read();
    asked.length = 0;
  }
  const says = () => {
    const { key, open, guest, cursor, picked, zone } = core.view;
    return { key, open, guest, cursor, picked, zone };
  };
  return { core, runner, asked, read, says };
}
const ROWS = [mail('c', ['Work'], { unread: true }), mail('b', [], { unread: true }), mail('a', ['Work'], { unread: true })];

describe('an email the user went to in Gmail', () => {
  it('that is in the inbox is the email being read, as if it had been opened here: read, the ticks gone, the keys with the list, nothing asked of Gmail', () => {
    const w = up(ROWS);
    w.core.pick('a');
    w.core.zone('panel');
    w.runner.handle({ type: 'entered', id: 'b' });
    expect(w.says()).toEqual({ key: INBOX, open: 'b', guest: null, cursor: 'b', picked: [], zone: 'list' });
    expect([w.core.facts('b')!.unread, w.core.facts('a')!.unread, w.runner.idle(), w.asked]).toEqual([false, true, true, []]);
    // From there on it is like any other: the next one, and closed.
    w.core.move(1);
    expect(w.asked).toEqual(['open a']);
  });

  it('is on the screen that has its row, else in the whole inbox', () => {
    const w = up(ROWS);
    w.core.show(labelView('Work'));
    w.runner.handle({ type: 'entered', id: 'a' });
    expect(w.says()).toMatchObject({ key: labelView('Work'), open: 'a', cursor: 'a' });
    w.runner.handle({ type: 'entered', id: 'b' });
    expect(w.says()).toMatchObject({ key: INBOX, open: 'b', cursor: 'b' });
  });

  it('that is not in the inbox is a guest: it is not closed, no page is loaded under it, and a change waits until the user has left it', () => {
    const w = up(ROWS);
    w.runner.handle({ type: 'entered', id: 'x' });
    expect([w.says(), w.runner.idle(), w.asked]).toEqual([{ key: INBOX, open: null, guest: 'x', cursor: 'c', picked: [], zone: 'list' }, true, []]);
    w.runner.refresh();
    w.core.act({ type: 'archive' });
    expect(w.asked).toEqual([]);
    w.core.close();
    expect([w.says().guest, w.asked]).toEqual([null, ['archive c']]);
  });

  it('is over when Gmail left it, whoever did that, and is never asked for again', () => {
    for (const ev of [{ type: 'left' }, { type: 'opened', id: null, asked: false }] as const) {
      const w = up(ROWS);
      w.runner.handle({ type: 'entered', id: 'x' });
      w.runner.handle(ev);
      expect([w.says().guest, w.asked, w.runner.idle()]).toEqual([null, [], true]);
    }
  });

  it('gives way to an email opened here, to another bundle, and to the panel', () => {
    for (const go of [(c: Core) => c.open('b'), (c: Core) => c.show(labelView('Work')), (c: Core) => c.step(1), (c: Core) => c.zone('panel')]) {
      const w = up(ROWS);
      w.runner.handle({ type: 'entered', id: 'x' });
      go(w.core);
      expect(w.says().guest).toBeNull();
      expect(w.asked).toEqual([w.core.view.open === null ? 'close' : 'open b']);
    }
  });

  it('stays up when the bundle on screen is emptied, whoever did that, and z does not take the screen away from it', () => {
    const w = up(ROWS);
    w.core.show(labelView('Work'));
    w.runner.handle({ type: 'entered', id: 'x' });
    w.core.clear({ type: 'archive' });
    expect(w.says()).toMatchObject({ key: NO_LABEL, open: null, guest: 'x', cursor: 'b' });
    w.core.undo();
    expect([w.says().key, w.says().guest, w.core.rows(labelView('Work'))]).toEqual([NO_LABEL, 'x', ['c', 'a']]);
    w.core.show(labelView('Work'));
    w.runner.handle({ type: 'opened', id: null, asked: true });
    w.runner.handle({ type: 'entered', id: 'x' });
    w.runner.handle({ type: 'gone', ids: ['c', 'a'] });
    expect(w.says()).toMatchObject({ key: NO_LABEL, open: null, guest: 'x' });
    // Nothing was asked of Gmail in all this but to leave the email when another bundle was picked.
    expect(w.asked).toEqual(['close']);
  });

  it('before the inbox was ever read is a guest until its row comes, and is marked read then, whatever the row says', () => {
    const w = up();
    w.runner.handle({ type: 'entered', id: 'b' });
    expect(w.says()).toMatchObject({ open: null, guest: 'b', cursor: null });
    w.runner.handle({ type: 'page', list: INBOX, stamp: 0, rows: ROWS, complete: true });
    expect([w.says(), w.core.facts('b')!.unread, w.asked]).toEqual([{ key: INBOX, open: 'b', guest: null, cursor: 'b', picked: [], zone: 'list' }, false, []]);
  });

  it('closed before there were any rows, has the cursor when they come; with rows there, the cursor stays where it is', () => {
    const w = up();
    w.runner.handle({ type: 'entered', id: 'b' });
    w.core.close();
    w.runner.handle({ type: 'opened', id: null, asked: true });
    w.runner.handle({ type: 'page', list: INBOX, stamp: 0, rows: ROWS, complete: true });
    expect(w.says()).toMatchObject({ open: null, guest: null, cursor: 'b' });
    w.runner.handle({ type: 'entered', id: 'x' });
    w.core.close();
    w.read(true, ROWS);
    expect(w.says().cursor).toBe('b');
  });

  it('that ended the first read of a tab leaves the order of the bundles to the next one', () => {
    const w = up();
    w.runner.refresh();
    w.runner.handle({ type: 'entered', id: 'x' });
    w.read(false, []);
    expect(w.core.resorting).toBe(true);
    w.read(true, ROWS);
    expect(w.core.resorting).toBe(false);
  });
});
