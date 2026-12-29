/**
 * Gmail opens the last email of its split pane again by itself
 * (lib/fakepage/paneAgain.ts), and our list stands in front of it: the user
 * read an email in plain Gmail, and has switched bundles on since.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Op, type ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { pressKey } from '../engine/press';
import { switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { mail } from '../sim/world';
import { ON_KEY } from './onOff';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** The email that was read in Gmail's pane. */
const IT = t(6);
const ARCHIVE: Op = { type: 'archive' };
const LABEL: Op = { type: 'label', label: 'Work', on: false };
const STAR: Op = { type: 'star', on: true };

let w: SwitchWorld;
afterEach(() => w.dispose());

/** It was opened with a click in plain Gmail, and closed there or not. Bundles are on by now, the whole inbox is shown, and it was marked as unread in our list. */
function read(closed: boolean): void {
  w = switchWorld([8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : [])), { split: true, off: true, page: 5, first: (gmail) => ((gmail.keys = true), (gmail.paneAgain.on = true)) });
  const { gmail, sched } = w;
  sched.advance(8000);
  gmail.doc.querySelector(`[data-thread-id="#${IT}"]`)!.dispatchEvent(new (gmail.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
  sched.advance(3000);
  expect(pane()).toBe(IT);
  if (closed) pressKey(gmail.doc, 'u');
  sched.advance(1000);
  expect(pane()).toBe(closed ? null : IT);
  w.kept.set(ON_KEY, true);
  sched.advance(8000);
  w.app.core.show(INBOX);
  act(IT, { type: 'read', on: false });
  sched.advance(10_000);
  expect(unread()).toEqual([true, true]);
  gmail.did.length = gmail.paneAgain.opened.length = 0;
}
const pane = (): string | null => w.gmail.doc.querySelector('div[role="main"] .Nu.S3 h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
const act = (id: ThreadId, op: Op): void => {
  w.app.core.pick(id);
  w.app.core.act(op);
};
/** Whether it is unread: in Gmail, and on our screen. */
const unread = (): (boolean | undefined)[] => [w.gmail.box.get(IT)!.unread, w.app.core.facts(IT)?.unread];
/** What was on show over the next 15 seconds, each once: the stage, and the email that is up for us and for Gmail's reader. */
function over(): string[] {
  const seen = new Set<string>();
  for (let ms = 0; ms < 15_000; ms += 10) {
    w.sched.advance(10);
    seen.add([w.gmail.doc.documentElement.getAttribute(STAGE), w.app.core.view.open, w.app.engine.showing()].join(' '));
  }
  return [...seen];
}
const OURS = ['list  '];
const did = (): unknown[] => w.gmail.did.map((d) => [d.op.type, ...d.ids]);

describe("the last email of Gmail's pane, with our list on show", () => {
  it.each([['archived', ARCHIVE], ['starred', STAR]] as const)('was closed, and another one is %s: that ticks nothing, so it does not come back, and stays unread', (_, op) => {
    read(true);
    act(t(5), op);
    expect(over()).toEqual(OURS);
    expect(w.gmail.paneAgain.opened).toEqual([]);
    expect([did(), unread()]).toEqual([[[op.type, t(5)]], [true, true]]);
  });

  it.each([
    ['another one is labelled, which ticks its row', t(5), LABEL],
    ['it is archived itself', IT, ARCHIVE],
  ] as const)('was closed, and %s: Gmail opens it again, and nothing of that is seen or taken for the email being read', (_, id, op) => {
    read(true);
    act(id, op);
    expect(over()).toEqual(OURS);
    expect(w.gmail.paneAgain.opened).toEqual([IT]);
    expect(did()).toEqual([[op.type, id]]);
  });

  it.each([['archived', ARCHIVE], ['starred', STAR]] as const)('was left open, and another one is %s: it was closed as our list came, so it does not come back, and stays unread', (_, op) => {
    read(false);
    act(t(5), op);
    expect(over()).toEqual(OURS);
    expect(w.gmail.paneAgain.opened).toEqual([]);
    expect([did(), unread()]).toEqual([[[op.type, t(5)]], [true, true]]);
  });

  it('was left open, and another one is labelled, which ticks its row: Gmail opens it again as one that was closed, and nothing of that is seen, nor is it told of the change', () => {
    read(false);
    act(t(5), LABEL);
    expect(over()).toEqual(OURS);
    expect(w.gmail.paneAgain.opened).toEqual([IT]);
    expect(did()).toEqual([['label', t(5)]]);
  });

  it('was left open, and another one is read in our list, and closed: it stays unread', () => {
    read(false);
    w.app.core.open(t(5));
    w.sched.advance(4000);
    w.app.core.close();
    over();
    expect([w.gmail.paneAgain.opened, unread()]).toEqual([[], [true, true]]);
  });

  it('was left open: our list stays through a Refresh, for which Gmail has no button beside an email', () => {
    w = switchWorld([8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, off: true, first: (gmail) => ((gmail.keys = true), (gmail.paneAgain.on = true)) });
    w.sched.advance(8000);
    w.gmail.doc.querySelector(`[data-thread-id="#${IT}"]`)!.dispatchEvent(new (w.gmail.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
    w.sched.advance(3000);
    w.kept.set(ON_KEY, true);
    w.sched.advance(8000);
    w.app.runner.refresh();
    expect(over()).toEqual(OURS);
  });
});
