/**
 * What the options page goes by of the inbox: which accounts there are, and
 * which labels with their colours. Browsers of today have such a note: its
 * name and its shape stay as they are.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Core } from '../core/core';
import { DEFAULT_PANEL } from '../core/panel';
import { INBOX, type Facts } from '../core/types';
import { ACCOUNT, appWorld, TestKept, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { asNoted, DUE_MS, InboxNote, NOTE_MS, noteKey } from './inboxNote';

/** A conversation as it is noted. */
interface NotedRow {
  id: string;
  unread: boolean;
  important: boolean;
  senders: string[];
  labels: string[];
  labelColors: Record<string, string>;
  subject: string;
}

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, labels, more);

function start(mails: readonly Facts[], o: AppWorldOptions = {}) {
  const w = (world = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } }));
  return {
    w,
    note: () => w.kept.get(noteKey(ACCOUNT)) as { at: number; rows: NotedRow[] } | null,
    writes: () => w.kept.written.filter(([key]) => key === noteKey(ACCOUNT)).length,
  };
}

describe("Gmail's list of labels in the note", () => {
  /** The label picker is opened by its key, reads Gmail's labels, and is closed. */
  const pick = (w: AppWorld): void => {
    for (const key of ['l', 'Escape']) {
      w.gmail.doc.body.dispatchEvent(new (w.gmail.doc.defaultView!.KeyboardEvent)('keydown', { key, bubbles: true, cancelable: true }) as unknown as Event);
      w.sched.advance(2_000);
    }
    w.sched.advance(NOTE_MS * 3);
  };
  const MAILS = [m(3, ['Work']), m(2, ['News']), m(1)];
  const names = (note: () => object | null) => (note() as { labels?: string[] }).labels;

  it('is in it once the picker has read it, all but the categories, and written once', () => {
    const { w, note, writes } = start(MAILS);
    w.gmail.labels = ['Quiet/Later'];
    w.sched.advance(10_000);
    expect(Object.keys(note()!)).toEqual(['at', 'rows']);
    const before = writes();
    pick(w);
    expect([names(note), note()!.rows.length, writes()]).toEqual([['News', 'Quiet/Later', 'Work'], 3, before + 1]);
    // Read again and the same, nothing is written.
    pick(w);
    expect(writes()).toBe(before + 1);
  });

  it('stays in it when the inbox is another, and in the next tab, and so does a newer one that another tab has written', () => {
    const { w, note } = start(MAILS);
    w.kept.set(noteKey(ACCOUNT), { at: 1, rows: [], labels: ['Old/Name'] });
    w.sched.advance(10_000);
    expect([names(note), note()!.rows.length]).toEqual([['Old/Name'], 3]);
    pick(w);
    expect(names(note)).toEqual(['News', 'Work']);
    w.kept.set(noteKey(ACCOUNT), { ...note()!, labels: ['News', 'Newer', 'Work'] });
    w.app.core.act({ type: 'archive' });
    w.sched.advance(NOTE_MS * 5);
    expect([names(note), note()!.rows.length]).toEqual([['News', 'Newer', 'Work'], 2]);
  });

  it('is not taken back by what was asked for before the picker had read it, where the browser takes long to answer', () => {
    const sched = new Sched();
    const core = new Core(() => DEFAULT_PANEL);
    const kept = new TestKept(sched, { [noteKey(ACCOUNT)]: { at: 1, rows: [], labels: ['Old'] } });
    kept.delay = NOTE_MS * 3;
    const note = new InboxNote({ after: (ms, fn) => (sched.after(ms, fn), () => {}) }, core, kept, () => 5);
    note.use(ACCOUNT);
    core.loaded(INBOX, core.mail.tick(), MAILS, true, true);
    sched.advance(NOTE_MS + 1);
    note.labelsRead(['News', 'Work']);
    sched.advance(NOTE_MS * 20);
    expect(names(() => kept.get(noteKey(ACCOUNT)) as object)).toEqual(['News', 'Work']);
    note.stop();
  });
});

describe('the note of the inbox', () => {
  it('is what the options page goes by', () => {
    const { w, note } = start([m(3, ['Work'], { unread: true }), m(2, ['Home', 'Work'], { unread: false, important: true }), m(1, [], { unread: false })]);
    expect(note()).toBeNull();
    w.sched.advance(10_000);
    expect(noteKey(ACCOUNT)).toBe('local:inbox:' + ACCOUNT);
    expect(note()!.at).toBeGreaterThan(1_000_000_000_000);
    expect(note()!.rows.map((r) => [r.id, r.labels, r.unread, r.important])).toEqual([['#thread-f:3', ['Work'], true, false], ['#thread-f:2', ['Home', 'Work'], false, true], ['#thread-f:1', [], false, false]]);
    expect(Object.keys(note()!.rows[1]!.labelColors).sort()).toEqual(['Home', 'Work']);
    // Every field of it, and no other: what is stored today, and what another version of us may read.
    expect(note()!.rows[1]).toEqual({ id: '#thread-f:2', unread: false, important: true, senders: ['Sender'], labels: ['Home', 'Work'], labelColors: w.app.core.facts('thread-f:2')!.labelColors, subject: 'Subject thread-f:2' });
    expect(Object.values(note()!.rows[1]!.labelColors).every((c) => typeof c === 'string' && c)).toBe(true);
    expect(Object.keys(note()!)).toEqual(['at', 'rows']);
  });

  it('is read as versions before this one wrote it, with a subject or without', () => {
    const row = { id: '#thread-f:18a', unread: true, important: false, senders: ['Ann Lee', 'me'], labels: ['Work'], labelColors: { Work: 'rgb(251, 76, 47)' } };
    const inbox = { unread: true, labels: ['Work'], labelColors: { Work: 'rgb(251, 76, 47)' }, senders: ['Ann Lee', 'me'] };
    expect(asNoted({ at: 1766000000000, rows: [{ ...row, subject: 'Plan' }, { ...row, id: '#thread-f:18b' }] })).toEqual([
      { id: 'thread-f:18a', subject: 'Plan', ...inbox },
      { id: 'thread-f:18b', subject: '', ...inbox },
    ]);
  });

  it('is written again when the inbox is another, once for all that changed together, and not for a step of the cursor', () => {
    const { w, note, writes } = start([m(3, ['Work']), m(2), m(1)]);
    w.sched.advance(10_000);
    const before = writes();
    w.app.core.move(1);
    w.sched.advance(NOTE_MS * 3);
    expect(writes()).toBe(before);
    w.app.core.act({ type: 'archive' });
    w.app.core.act({ type: 'archive' });
    w.sched.advance(NOTE_MS * 5);
    expect([note()!.rows.map((r) => r.id), writes()]).toEqual([['#thread-f:3'], before + 1]);
  });

  it('is left alone by what is none of the mail: for a step of the cursor no write is put off, and nothing is asked of the inbox', () => {
    const sched = new Sched();
    const core = new Core(() => DEFAULT_PANEL);
    const kept = new TestKept(sched);
    let timers = 0;
    const after = (ms: number, fn: () => void): (() => void) => {
      let on = true;
      timers++;
      sched.after(ms, () => on && fn());
      return () => void (on = false);
    };
    const note = new InboxNote({ after }, core, kept, () => 5);
    note.use(ACCOUNT);
    core.loaded(INBOX, core.mail.tick(), [m(3, ['Work']), m(2), m(1)], true, true);
    sched.advance(NOTE_MS * 5);
    expect(kept.written).toHaveLength(1);
    const set = timers;
    const facts = vi.spyOn(core, 'facts');
    const rows = vi.spyOn(core, 'rows');
    for (const by of [1, 1, -1, -1, 1]) core.move(by);
    core.update(() => {});
    expect(core.view.cursor).toBe('thread-f:2');
    facts.mockClear();
    rows.mockClear();
    sched.advance(NOTE_MS * 5);
    expect([timers - set, facts.mock.calls.length, rows.mock.calls.length, kept.written.length]).toEqual([0, 0, 0, 1]);
    // The mail is another: that is written, once.
    core.act({ type: 'archive' });
    sched.advance(NOTE_MS * 5);
    expect([timers - set > 0, (kept.get(noteKey(ACCOUNT)) as { rows: { id: string }[] }).rows.map((r) => r.id)]).toEqual([true, ['#thread-f:3', '#thread-f:1']]);
    note.stop();
  });

  it('stands as it was until the inbox was read: a tab opened on another view of Gmail\'s does not empty it', () => {
    const { w, writes } = start([m(3, ['Work'])], { at: 'sent' });
    w.sched.advance(30_000);
    expect(writes()).toBe(0);
  });

  it('is not written of a part of the inbox: a read that was cut short for an email tells of no more than it saw', () => {
    const sched = new Sched();
    const core = new Core(() => DEFAULT_PANEL);
    const kept = new TestKept(sched);
    const note = new InboxNote({ after: (ms, fn) => (sched.after(ms, fn), () => {}) }, core, kept, () => 5);
    note.use(ACCOUNT);
    const all = [m(3, ['Work']), m(2), m(1)];
    core.loaded(INBOX, core.mail.tick(), all.slice(0, 2), false, true);
    sched.advance(NOTE_MS * 5);
    expect(kept.written).toEqual([]);
    core.loaded(INBOX, core.mail.tick(), all, true, true);
    sched.advance(NOTE_MS * 5);
    expect((kept.get(noteKey(ACCOUNT)) as { rows: unknown[] }).rows).toHaveLength(3);
    note.stop();
  });

  it('holds the panel up only for a moment where the browser takes long to answer, and counts all the same when it comes', () => {
    const sched = new Sched();
    const core = new Core(() => DEFAULT_PANEL);
    const kept = new TestKept(sched, { [noteKey(ACCOUNT)]: { at: 1, rows: [{ id: '#thread-f:1', unread: false, labels: ['Work'], labelColors: {} }] } });
    kept.delay = DUE_MS * 3;
    const note = new InboxNote({ after: (ms, fn) => (sched.after(ms, fn), () => {}) }, core, kept, () => 5);
    core.noteDue = () => note.due;
    expect(note.due).toBe(false);
    note.use(ACCOUNT);
    core.loaded(INBOX, core.mail.tick(), [m(3, ['News'])], false, false);
    expect(core.lists).toBe(false);
    let told = 0;
    core.watch(() => told++);
    sched.advance(DUE_MS);
    expect([core.lists, told, core.remembers]).toEqual([true, 1, false]);
    sched.advance(DUE_MS * 3);
    expect([core.remembers, core.bundles().map((b) => b.name)]).toEqual([true, ['Home', 'News', 'Work']]);
    note.stop();
  });
});
