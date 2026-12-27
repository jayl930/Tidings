/**
 * The core wired to the model of Gmail, for tests: one call builds a
 * mailbox, the model, the core and the runner that keeps them in step.
 */
import { DEFAULT_GROUPING, type Grouping } from '../core/bundles';
import { Core } from '../core/core';
import { DEFAULT_PANEL, type PanelSettings } from '../core/panel';
import type { Port } from '../core/port';
import { Runner } from '../core/runner';
import type { Facts, ListKey, Op, ThreadId } from '../core/types';
import { FakeGmail, NO_HABITS, type Habits } from './fakeGmail';
import { rng, Sched } from './sched';

/** A conversation in the inbox, unread, with these labels. */
export const mail = (id: ThreadId, labels: string[] = [], more: Partial<Facts> = {}): Facts => ({
  id,
  inbox: true,
  unread: true,
  starred: false,
  important: false,
  attachment: false,
  labels,
  labelColors: {},
  senders: ['Sender'],
  subject: 'Subject ' + id,
  ...more,
});

/** One request the runner made of Gmail. */
export type Call =
  | { type: 'act'; cmd: number; op: Op; ids: ThreadId[]; among?: ListKey }
  | { type: 'undo'; cmd: number; of: number }
  | { type: 'read'; list: ListKey; page?: number }
  | { type: 'open'; id: ThreadId }
  | { type: 'close' };

export interface World {
  sched: Sched;
  gmail: FakeGmail;
  core: Core;
  runner: Runner;
  /** Every request made of Gmail, in order. */
  calls: Call[];
  /** How often a read that was with Gmail was hurried. */
  hurried: number;
  /** The user sets something about the bundles or about Home. */
  set(change: Partial<PanelSettings>): void;
}

export interface WorldOptions {
  seed?: number;
  habits?: Partial<Habits>;
  /** Rows of the inbox on one page of Gmail's. All of them when left out. */
  page?: number;
  /** What is a bundle, and anything else the user set about the bundles. */
  grouping?: Grouping & Partial<PanelSettings>;
  /** Gmail is set to show no importance markers: no row says whether its mail is important. */
  unmarked?: boolean;
  /** After a bundle is emptied the screen goes on to the next one. It does when left out. */
  goesOn?: boolean;
  /** Many conversations are changed by way of a search that has them together (lib/core/gather.ts). */
  gathers?: boolean;
  /** Runs before each request reaches Gmail: where a test checks the rules at the door. */
  before?: (call: Call, w: World) => void;
}

/** `mails` newest first. Nothing has been read yet: `runner.refresh()` starts it. */
export function world(mails: readonly Facts[], o: WorldOptions = {}): World {
  const sched = new Sched();
  const grouping = o.grouping ?? DEFAULT_GROUPING;
  const habits = { ...NO_HABITS, ...o.habits };
  const gmail = new FakeGmail(sched, rng(o.seed ?? 1), habits, grouping, o.page);
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  let settings: PanelSettings = { ...DEFAULT_PANEL, ...grouping };
  const core = new Core(
    () => settings,
    () => o.goesOn ?? true,
  );
  // The number of a conversation's last message counts up with the time.
  const numbers = new Map(mails.map((f, i) => [f.id, mails.length - i]));
  const newer = (id: ThreadId) => numbers.set(id, Math.max(0, ...numbers.values()) + 1);
  gmail.arrive = (f) => (newer(f.id), FakeGmail.prototype.arrive.call(gmail, f));
  gmail.bump = (id) => (newer(id), FakeGmail.prototype.bump.call(gmail, id));
  core.lastMessage = (id) => numbers.get(id)?.toString(16) ?? null;
  const calls: Call[] = [];
  const note = (call: Call) => {
    o.before?.(call, w);
    calls.push(call);
  };
  const port: Port = {
    near: (ids, op) => gmail.near(ids, op),
    kept: (ids) => gmail.kept(ids),
    also: (cmd, op, id) => gmail.also(cmd, op, id) && (note({ type: 'act', cmd, op, ids: [id] }), true),
    act: (cmd, op, ids, stamp, among) => (note({ type: 'act', cmd, op, ids: [...ids], ...(among === undefined ? {} : { among }) }), gmail.act(cmd, op, ids, stamp, among)),
    undo: (cmd, of) => (note({ type: 'undo', cmd, of }), gmail.undo(cmd, of)),
    read: (list, stamp, page) => (note({ type: 'read', list, ...(page === undefined ? {} : { page }) }), gmail.read(list, stamp, page)),
    hurry: () => {
      w.hurried++;
      gmail.hurry();
    },
    open: (id) => (note({ type: 'open', id }), gmail.open(id)),
    close: () => (note({ type: 'close' }), gmail.close()),
  };
  const runner = new Runner(core, port);
  if (o.gathers !== undefined) runner.gathers = o.gathers;
  const bare = (f: Facts): Facts => ({ ...f, important: null });
  gmail.emit = (ev) => runner.handle(o.unmarked && 'rows' in ev ? { ...ev, rows: ev.rows.map(bare) } : ev);
  const set = (change: Partial<PanelSettings>): void => {
    settings = { ...settings, ...change };
    core.regroup();
  };
  const w: World = { sched, gmail, core, runner, calls, hurried: 0, set };
  return w;
}

/** A world where the inbox has been read and everything has come to rest. */
export function started(mails: readonly Facts[], o: WorldOptions = {}): World {
  const w = world(mails, o);
  w.runner.refresh();
  w.sched.drain();
  return w;
}
