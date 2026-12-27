/**
 * An email archived in the first seconds of a tab, while the inbox is still to
 * be read for the first time (lib/engine/scan.ts): Gmail's notice stays before
 * the user's eyes for as long as Gmail shows it, z goes by the Undo in it, and
 * the inbox is read all the same.
 */
import { describe, expect, it } from 'vitest';
import { INBOX, type ThreadId } from '../core/types';
import { undoLink } from '../engine/dom';
import { noticeUp } from '../engine/notice';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS = Array.from({ length: 9 }, (_, i) => mail(t(9 - i), ['Work']));
/** Gmail's notice stands for 8 to 11s here. */
const STANDS_MS = 7500;

const press = (w: AppWorld, key: string): void => {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
};
const until = (w: AppWorld, is: () => boolean, what: string, limit = 20_000): number => {
  for (let ms = 0; ; ms += 10) {
    if (is()) return ms;
    if (ms > limit) throw new Error(`it never came to that: ${what}`);
    w.sched.advance(10);
  }
};
const undo = (w: AppWorld): boolean => !!undoLink(w.gmail.doc);
const words = (w: AppWorld): string => noticeUp(w.gmail.doc)?.words ?? '';

/** A tab that begins at Home, as every tab does: the user goes to a bundle and presses e there `ms` after its first rows are known. It is the moment at which Gmail's Undo for that has come. */
function archived(ms: number, o: AppWorldOptions): AppWorld {
  const w = appWorld(MAILS, { home: true, ...o, quirks: { bySelf: 0, dropped: 0, noNotice: 0 } });
  until(w, () => w.app.core.rows(INBOX).length > 0, 'our list');
  w.app.core.show('label:Work', 'list');
  w.sched.advance(ms);
  press(w, 'e');
  until(w, () => undo(w), 'the Undo');
  return w;
}

const KINDS = [
  ['an inbox of one page', undefined],
  ['an inbox of three pages', 3],
] as const;
const MOMENTS = [0, 400, 1000, 1600, 2200, 3600];

describe.each(KINDS)('e in the first seconds of a tab, %s', (_, page) => {
  it.each(MOMENTS)('%i ms after its first rows: the notice stays with its Undo, and the inbox is read once that is gone', (ms) => {
    const w = archived(ms, { seed: 1, page });
    for (let at = 0; at < STANDS_MS; at += 10) {
      w.sched.advance(10);
      expect(undo(w), `${at} ms after it came`).toBe(true);
    }
    // (All of its mail is there long before that.)
    expect(w.app.core.rows()).toEqual(MAILS.slice(1).map((f) => f.id));
    until(w, () => !undo(w), 'the end of it');
    until(w, () => w.app.core.readThrough, 'the inbox read in full', 8000);
    w.sched.advance(20_000);
    expect([w.app.core.rows().length, w.gmail.box.get(t(9))!.inbox, w.app.runner.idle()]).toEqual([8, false, true]);
    w.dispose();
  });

  it.each(MOMENTS)("%i ms after it, and z a second behind: that is Gmail's own Undo", (ms) => {
    const w = archived(ms, { seed: 1, page });
    w.sched.advance(1000);
    press(w, 'z');
    until(w, () => words(w).startsWith('Action undone'), "Gmail's own Undo", 6000);
    w.sched.advance(20_000);
    expect([w.app.core.rows().length, w.gmail.box.get(t(9))!.inbox, w.app.core.readThrough]).toEqual([9, true, true]);
    w.dispose();
  });
});
