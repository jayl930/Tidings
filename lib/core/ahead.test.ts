/** Which list of Gmail's has the mail the user is most likely to open next (ahead.ts). */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { lookedAt, NEAR, placeFor, type Screen } from './ahead';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { allView, HOME, INBOX, labelView, NO_LABEL, SEARCH, type ThreadId } from './types';

const t = (n: number): ThreadId => 'thread-f:' + n;
const ids = (from: number, to: number): ThreadId[] => Array.from({ length: from - to + 1 }, (_, i) => t(from - i));
/** 100 mails, newest first, on pages of 20. */
const ALL = ids(100, 1);
const SIZE = 20;
const first = (id: ThreadId): boolean => ALL.slice(0, SIZE).includes(id);
const none = (): boolean => false;

const screen = (o: Partial<Screen>): Screen => ({
  key: INBOX,
  rows: ALL,
  cursor: null,
  inbox: ALL,
  home: null,
  labels: () => ['Work', 'Work/Plans', 'Bills'],
  grouping: { pinned: [], hidden: [], nested: 'parent' } as unknown as Screen['grouping'],
  ...o,
});

describe('the whole inbox', () => {
  it('has Gmail at its first page as long as the mail near the cursor is there', () => {
    expect(placeFor(screen({}), first, SIZE)).toBeNull();
    expect(placeFor(screen({ cursor: t(100 - SIZE + NEAR) }), first, SIZE)).toBeNull();
  });
  it('has it at the page of the first of them that is not', () => {
    expect(placeFor(screen({ cursor: t(100 - SIZE + NEAR - 1) }), first, SIZE)).toEqual({ list: INBOX, page: 2 });
    expect(placeFor(screen({ cursor: t(41) }), first, SIZE)).toEqual({ list: INBOX, page: 3 });
    expect(placeFor(screen({ cursor: t(40) }), first, SIZE)).toEqual({ list: INBOX, page: 4 });
  });
  it('never at a page for mail of the first one, whether Gmail has loaded that yet or not', () => {
    expect(placeFor(screen({}), none, SIZE)).toBeNull();
  });
});

describe('a bundle', () => {
  it('has it at the search for its mail, with the labels below it as our list has them', () => {
    const s = { key: labelView('Work'), rows: ids(50, 41) };
    expect(placeFor(screen(s), first, SIZE)).toEqual({ list: SEARCH + 'in:inbox (label:work OR label:work-plans)', page: 1 });
    expect(placeFor(screen({ ...s, key: NO_LABEL }), first, SIZE)).toEqual({ list: SEARCH + 'in:inbox has:nouserlabels', page: 1 });
  });
  it('at the page of that where the mail is, in the order Gmail has it in', () => {
    const rows = ids(70, 31);
    expect(placeFor(screen({ key: labelView('Bills'), rows, cursor: t(50) }), first, SIZE)).toEqual({ list: SEARCH + 'in:inbox label:bills', page: 2 });
    expect(placeFor(screen({ key: labelView('Bills'), rows: [t(31), ...ids(70, 32)], cursor: t(31) }), first, SIZE)?.page).toBe(2);
  });
  it('leaves it where it is with all of the next ones known: loaded with the first page, or opened before', () => {
    expect(placeFor(screen({ key: labelView('Bills'), rows: ids(95, 86) }), first, SIZE)).toBeNull();
    expect(placeFor(screen({ key: labelView('Bills'), rows: ids(50, 41) }), () => true, SIZE)).toBeNull();
    // (One that is not among the next ones is no reason to go.)
    expect(placeFor(screen({ key: labelView('Bills'), rows: [...ids(95, 95 - NEAR + 1), t(30)] }), first, SIZE)).toBeNull();
    expect(placeFor(screen({ key: labelView('Bills'), rows: [...ids(95, 95 - NEAR + 2), t(30)] }), first, SIZE)).not.toBeNull();
  });
  it('that has no list of its own in Gmail leaves it there, too', () => {
    expect(placeFor(screen({ key: 'something else', rows: ids(50, 41) }), first, SIZE)).toBeNull();
  });
});

describe('Home, and "View all"', () => {
  it("has it at Home's own search, and at the page of the inbox where there is none", () => {
    expect(placeFor(screen({ key: HOME, rows: ids(60, 51), home: SEARCH + 'is:starred' }), first, SIZE)).toEqual({ list: SEARCH + 'is:starred', page: 1 });
    expect(placeFor(screen({ key: HOME, rows: ids(60, 51) }), first, SIZE)).toEqual({ list: INBOX, page: 3 });
  });
  it('has it at the search "View all" is made of, at the page of the row', () => {
    const rows = ids(400, 351);
    expect(placeFor(screen({ key: allView('Bills'), rows }), first, SIZE)).toEqual({ list: SEARCH + 'label:bills', page: 1 });
    expect(placeFor(screen({ key: allView('Bills'), rows, cursor: t(380) }), first, SIZE)).toEqual({ list: SEARCH + 'label:bills', page: 2 });
  });
});

describe('what the user looks at', () => {
  it('is no matter of loading ahead as long as anything they did is owed, though nothing may be with Gmail this moment', () => {
    const core = new Core(() => DEFAULT_PANEL);
    core.loaded(INBOX, core.mail.tick(), ALL.map((id) => mail(id, [], { unread: false })), true);
    core.show(INBOX, 'list');
    core.point(t(41));
    const asks = lookedAt(core, { idle: () => true }, () => DEFAULT_PANEL);
    expect([core.owes(), asks(first, SIZE)?.place]).toEqual([false, { list: INBOX, page: 3 }]);
    const c = core.act({ type: 'star', on: true })!;
    expect([core.owes(), asks(first, SIZE)]).toEqual([true, null]);
    core.update(() => core.commands.start(c, c.ids));
    core.update(() => core.commands.told(c));
    expect([core.owes(), asks(first, SIZE)]).toEqual([true, null]);
    core.update(() => core.commands.acked(c));
    expect([core.owes(), asks(first, SIZE)?.place]).toEqual([false, { list: INBOX, page: 3 }]);
  });
});
