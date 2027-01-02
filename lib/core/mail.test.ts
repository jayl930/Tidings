import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING, inView } from './bundles';
import { Mail } from './mail';
import { byId, INBOX, labelView, searchOf, type Facts, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const A = labelView('A');

/** A Mail that has read an inbox of t1 (A), t2 (A), t3 (no label), newest first. */
function inbox(): { m: Mail; rows: Facts[]; stamp: number } {
  const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
  const rows = [mail('t1', ['A']), mail('t2', ['A']), mail('t3')];
  const stamp = m.tick();
  m.observe(INBOX, stamp, rows, true);
  return { m, rows, stamp };
}

describe('what is on screen', () => {
  it('is what Gmail showed, in its order, sorted into bundles', () => {
    const { m } = inbox();
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    expect(m.list(A)).toEqual(['t1', 't2']);
    expect(m.list('nolabel')).toEqual(['t3']);
  });

  it("has the user's change on it at once, before Gmail hears of it", () => {
    const { m } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
    expect(m.shown('t1')!.inbox).toBe(false);
    // Gmail has not been told: as far as it goes, the mail is still in the inbox.
    expect(m.believed('t1')!.inbox).toBe(true);
    m.told(1, m.all());
    expect(m.believed('t1')!.inbox).toBe(false);
    expect(m.believed('t1', 1)!.inbox).toBe(true);
  });

  it('shows the mail as Gmail has it again when a command is dropped', () => {
    const { m } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.drop(1, m.all());
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });
});

describe('old news', () => {
  it('a row Gmail still shows after it was told to archive does not bring the mail back', () => {
    const { m, rows, stamp } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    // Gmail draws its list again, the archived row still in it: the list was loaded before Gmail was told.
    const found = m.observe(INBOX, stamp, rows, true);
    expect(found).toEqual([]);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it('a row read before the change was told says nothing about it, however late it arrives', () => {
    const { m, rows } = inbox();
    const asked = m.tick(); // a read is on its way
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    expect(m.observe(INBOX, asked, rows, true)).toEqual([]);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it('a list just loaded is the newest there is, whatever Gmail drew while the request was on its way', () => {
    const { m, rows } = inbox();
    // The request goes out, and before its answer is in Gmail draws t1 anew: starred.
    const asked = m.tick();
    m.observe(INBOX, m.tick(), [{ ...rows[0]!, starred: true }], false);
    expect(m.shown('t1')!.starred).toBe(true);
    // The answer was loaded after that: it has the last word, though its request is the older of the two.
    m.observe(INBOX, asked, [{ ...rows[0]!, unread: false }, rows[1]!, rows[2]!], true, true);
    expect(m.shown('t1')).toMatchObject({ starred: false, unread: false });
    // The same rows as a list that has stood since that request would have been old news.
    const again = m.tick();
    m.observe(INBOX, m.tick(), [{ ...rows[0]!, starred: true }], false);
    m.observe(INBOX, again, rows, true);
    expect(m.shown('t1')!.starred).toBe(true);
  });

  it('a list just loaded still says nothing about a change Gmail was told after its request went out', () => {
    const { m, rows } = inbox();
    const asked = m.tick();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    expect(m.observe(INBOX, asked, rows, true, true)).toEqual([]);
    expect(m.list(A)).toEqual(['t2']);
  });

  it('rows older than what is known are ignored', () => {
    const { m, rows, stamp } = inbox();
    const later = m.tick();
    m.observe(INBOX, later, [{ ...rows[0]!, unread: false }, rows[1]!, rows[2]!], true);
    m.observe(INBOX, stamp, rows, true);
    expect(m.shown('t1')!.unread).toBe(false);
  });
});

describe("a search, and a change Gmail's server may not know of yet", () => {
  const FOUND = searchOf('in:inbox label:a');
  const was = mail('t1', ['A']);
  /** What is done to t1, how the search has it from before, and how it is. */
  const CHANGES: [string, Op, Partial<Facts>][] = [
    ['archived', ARCHIVE, { inbox: false }],
    ['given a label', { type: 'label', label: 'B', on: true }, { labels: ['A', 'B'] }],
    ['given a star', { type: 'star', on: true }, { starred: true }],
    ['read', { type: 'read', on: true }, { unread: false }],
  ];

  it.each(CHANGES)('mail that was %s stays so, and a search that knows of it later is believed again', (_, op, is) => {
    const { m } = inbox();
    m.serves(m.now());
    m.change(1, op, ['t1']);
    const told = m.told(1, m.all());
    // Gmail's own list knows at once.
    m.observe(INBOX, m.tick(), 'inbox' in is ? [mail('t2', ['A']), mail('t3')] : [{ ...was, ...is }, mail('t2', ['A']), mail('t3')], true, true);
    expect(m.observe(FOUND, m.tick(), [was, mail('t2', ['A'])], true, true)).toEqual([]);
    expect(m.shown('t1')).toMatchObject(is);
    m.serves(told);
    // (Changed back on the phone since, say.)
    m.observe(FOUND, m.tick(), [was], false, true);
    expect(m.shown('t1')).toMatchObject({ inbox: true, labels: ['A'], starred: false, unread: true });
  });

  it('mail that was brought back is not put out again, and a change made on the phone is seen at once', () => {
    const { m } = inbox();
    m.serves(m.now());
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    m.observe(INBOX, m.tick(), [mail('t2', ['A']), mail('t3')], true, true);
    m.change(2, { type: 'inbox', from: 'archive' }, ['t1']);
    m.told(2, m.all());
    m.observe(INBOX, m.tick(), [was, mail('t2', ['A']), mail('t3')], true, true);
    m.observe(searchOf('label:a'), m.tick(), [{ ...was, inbox: false }], true, true);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    m.observe(INBOX, m.tick(), [{ ...was, starred: true }, mail('t2', ['A']), mail('t3')], true, true);
    expect(m.shown('t1')!.starred).toBe(true);
    m.observe(INBOX, m.tick(), [mail('t2', ['A']), mail('t3')], true, true);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });
});

describe('what Gmail was told for a job of ours', () => {
  it('stands against a search that does not know of it yet, as a change of the user\'s does, also for mail nobody here knew', () => {
    const { m } = inbox();
    m.serves(m.now());
    m.toldOf(['t1', 'far']);
    const told = m.now();
    m.left(['t1'], m.tick());
    const found = [mail('t1', ['A']), mail('t2', ['A']), mail('far', ['A'])];
    m.observe(searchOf('in:inbox label:a'), m.tick(), found, true, true);
    expect([m.list(INBOX), m.all()]).toEqual([['t2', 't3'], ['t1', 't2', 't3']]);
    m.serves(told);
    m.observe(searchOf('in:inbox label:a'), m.tick(), found, true, true);
    expect(m.list(A)).toEqual(['t1', 't2', 'far']);
  });
});

describe('proof', () => {
  it('the inbox read after Gmail was told, without the mail: Gmail did it', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    const found = m.observe(INBOX, m.tick(), rows.slice(1), true);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: true }]);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it('the inbox read after Gmail was told, the mail still in it: Gmail did not, and the mail shows again', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    const found = m.observe(INBOX, m.tick(), rows, true);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: false }]);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it('a row that shows a label proves the label, one that does not disproves it', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'label', label: 'B', on: true }, ['t1', 't2']);
    m.told(1, m.all());
    const found = m.observe(INBOX, m.tick(), [{ ...rows[0]!, labels: ['A', 'B'] }, rows[1]!, rows[2]!], true);
    expect(found).toEqual([
      { cmd: 1, id: 't1', ok: true },
      { cmd: 1, id: 't2', ok: false },
    ]);
  });

  it('archive then back to the inbox: a row in the inbox proves the last of the two', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    m.change(2, { type: 'inbox', from: 'archive' }, ['t1']);
    m.told(2, m.all());
    const found = m.observe(INBOX, m.tick(), rows, true);
    expect(found).toEqual([
      { cmd: 2, id: 't1', ok: true },
      { cmd: 1, id: 't1', ok: true },
    ]);
  });

  it('one page of the inbox without the mail proves nothing: the mail may be on another page', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    // Archived as told, or the archive was lost and new mail pushed the row to the next page: both look like this.
    expect(m.observe(INBOX, m.tick(), [rows[1]!], false)).toEqual([]);
    expect(m.list(A)).toEqual(['t2']);
    // The whole inbox is what proves it.
    expect(m.observe(INBOX, m.tick(), rows.slice(1), true)).toEqual([{ cmd: 1, id: 't1', ok: true }]);
  });

  it('delete: the inbox without the mail does not prove it, a look at the mail itself does', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1, m.all());
    // Gone from the inbox: deleted as told, or only archived somewhere while the delete was lost.
    expect(m.observe(INBOX, m.tick(), rows.slice(1), true)).toEqual([]);
    // Still shown as the user left it.
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: true });
    expect(m.believed('t1', 1)).toMatchObject({ inbox: false });
    expect(m.believed('t1', 1)!.trash).toBeUndefined();
    const found = m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: true }], false);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: true }]);
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: true });
  });

  it('delete that Gmail lost, the mail archived somewhere else meanwhile: the look says it is not in Trash', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1, m.all());
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    const found = m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: false }], false);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: false }]);
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: false });
  });

  it('delete, the mail still in the inbox when it is read again: Gmail did not', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1, m.all());
    expect(m.observe(INBOX, m.tick(), rows, true)).toEqual([{ cmd: 1, id: 't1', ok: false }]);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it('delete, then z that Gmail did not do, then archived somewhere else: it is not taken to be in Trash', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1, m.all());
    m.change(2, { type: 'inbox', from: 'trash' }, ['t1']);
    m.told(2, m.all());
    const found = m.observe(INBOX, m.tick(), rows.slice(1), true);
    // Only the last word on where it is counts: back in the inbox, and it is not.
    expect(found).toEqual([
      { cmd: 2, id: 't1', ok: false },
      { cmd: 1, id: 't1', ok: true },
    ]);
    expect(m.shown('t1')).toMatchObject({ inbox: false });
    expect(m.shown('t1')!.trash).toBeUndefined();
  });

  it('archived, back by z, then deleted: what an old look said about Trash is not held against the delete', () => {
    const { m, rows } = inbox();
    // Seen archived, and not in Trash.
    m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: false }], false);
    m.change(1, { type: 'inbox', from: 'archive' }, ['t1']);
    m.told(1, m.all());
    m.change(2, { type: 'trash' }, ['t1']);
    m.told(2, m.all());
    // Out of the inbox: that settles the z, and says nothing about the delete.
    expect(m.observe(INBOX, m.tick(), rows.slice(1), true)).toEqual([{ cmd: 1, id: 't1', ok: true }]);
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: true });
  });

  it('mail known to be in Trash stays so through reads of the inbox', () => {
    const { m, rows } = inbox();
    m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: true }], false);
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: true });
  });
});

describe("Gmail's own changes", () => {
  it('a row redrawn with other facts shows them, with the user changes still on top', () => {
    const { m, rows, stamp } = inbox();
    m.change(1, { type: 'star', on: true }, ['t1']);
    m.observe(INBOX, stamp, [{ ...rows[0]!, unread: false }, rows[1]!, rows[2]!], true);
    expect(m.shown('t1')).toMatchObject({ unread: false, starred: true });
  });

  it('new mail joins the list at the top', () => {
    const { m, rows, stamp } = inbox();
    m.observe(INBOX, stamp, [mail('t0', ['A']), ...rows], true);
    expect(m.list(A)).toEqual(['t0', 't1', 't2']);
  });

  it('mail gone from the whole inbox is out of every bundle', () => {
    const { m, rows } = inbox();
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    expect(m.list(A)).toEqual(['t2']);
  });

  it('mail missing from one page of the inbox stays as it was: only the whole inbox says that it left', () => {
    const { m, rows } = inbox();
    // New mail pushed t1 off the page, or t1 was archived somewhere else: one page cannot tell which.
    m.observe(INBOX, m.tick(), [rows[1]!, rows[2]!], false);
    expect(m.list(A)).toEqual(['t1', 't2']);
    // Gmail is still believed to have it: a key pressed on it now is not thrown away.
    expect(m.believed('t1')!.inbox).toBe(true);
    m.observe(INBOX, m.tick(), [rows[1]!, rows[2]!], true);
    expect(m.list(A)).toEqual(['t2']);
  });

  it('mail Gmail took off its page of the inbox is out of the inbox, and that proves an archive', () => {
    const { m } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    expect(m.left(['t1', 't2'], m.tick())).toEqual([{ cmd: 1, id: 't1', ok: true }]);
    expect(m.list(A)).toEqual([]);
    expect(m.believed('t2')!.inbox).toBe(false);
  });

  it('mail Gmail took off its page does not prove a delete: it does not say where the mail went', () => {
    const { m } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1, m.all());
    expect(m.left(['t1'], m.tick())).toEqual([]);
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: true });
    // Without the command, all that is known is that it is not in the inbox.
    m.drop(1, m.all());
    expect(m.shown('t1')).toMatchObject({ inbox: false });
    expect(m.shown('t1')!.trash).toBeUndefined();
  });

  it('a row taken away before the mail was last seen is old news', () => {
    const { m, rows } = inbox();
    const old = m.tick();
    m.observe(INBOX, m.tick(), rows, true);
    expect(m.left(['t1'], old)).toEqual([]);
    expect(m.list(A)).toEqual(['t1', 't2']);
  });

  it('the inbox as it has stood since before the mail was last seen does not say that the mail left', () => {
    const { m, rows, stamp } = inbox();
    // New mail is drawn at the top of Gmail's page: the page says where, and the row is news as of now.
    m.observe(INBOX, stamp, [mail('t0', ['A']), ...rows], true);
    m.observe(INBOX, m.tick(), [mail('t0', ['A'])], false);
    expect(m.list(A)).toEqual(['t0', 't1', 't2']);
    // The page as it was before that does not have it: old news.
    m.observe(INBOX, stamp, rows, true);
    expect(m.list(A)).toEqual(['t0', 't1', 't2']);
  });

  it('only the inbox is taken at its word about what it does not hold', () => {
    const { m, rows } = inbox();
    m.observe('id:t1', m.tick(), [rows[0]!], true);
    m.observe('id:t1', m.tick(), [], true);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it('an email Gmail opens shows as read from then on, though no look has shown it yet', () => {
    const { m } = inbox();
    expect(m.unsure('t1', { type: 'read', on: true })).toBe(false);
    m.byGmail('t1', { type: 'read', on: true });
    expect(m.shown('t1')!.unread).toBe(false);
    expect(m.unsure('t1', { type: 'read', on: false })).toBe(true);
    expect(m.unsure('t1', { type: 'star', on: true })).toBe(false);
    expect(m.unsure('t2', { type: 'read', on: true })).toBe(false);
  });

  it('it shows as read also where Gmail may have marked it read before, for a key that was given up since', () => {
    const { m } = inbox();
    m.change(1, { type: 'read', on: true }, ['t1']);
    m.told(1, m.all());
    m.drop(1, m.all());
    expect([m.shown('t1')!.unread, m.doubted('t1', { type: 'read', on: true })]).toEqual([true, true]);
    m.byGmail('t1', { type: 'read', on: true });
    expect([m.shown('t1')!.unread, m.doubted('t1', { type: 'read', on: true })]).toEqual([false, false]);
  });

  it('a row drawn before Gmail opened the email is old news: the email stays read on screen', () => {
    const { m, rows, stamp } = inbox();
    m.byGmail('t1', { type: 'read', on: true });
    m.observe(INBOX, stamp, rows, true);
    expect(m.shown('t1')!.unread).toBe(false);
  });

  it('a fresh look decides whether Gmail made its own change: nothing is proven or held against any command', () => {
    const { m, rows } = inbox();
    m.byGmail('t1', { type: 'read', on: true });
    m.byGmail('t2', { type: 'read', on: true });
    const found = m.observe(INBOX, m.tick(), [{ ...rows[0]!, unread: false }, rows[1]!, rows[2]!], true);
    expect(found).toEqual([]);
    expect(m.shown('t1')!.unread).toBe(false);
    // Gmail left this one unread after all.
    expect(m.shown('t2')!.unread).toBe(true);
    expect(m.unsure('t1', { type: 'read', on: true })).toBe(false);
    expect(m.unsure('t2', { type: 'read', on: true })).toBe(false);
  });

  it("a change of the user's that Gmail has yet to be told comes on top of what Gmail does meanwhile", () => {
    const { m, rows } = inbox();
    m.observe(INBOX, m.tick(), [{ ...rows[0]!, unread: false }], false);
    m.change(1, { type: 'read', on: false }, ['t1']);
    m.change(2, { type: 'read', on: false }, ['t2']);
    // Gmail opens both. It was told nothing yet: "unread" will reach it after it marked them read.
    m.byGmail('t1', { type: 'read', on: true });
    m.byGmail('t2', { type: 'read', on: true });
    expect(m.shown('t1')!.unread).toBe(true);
    expect(m.shown('t2')!.unread).toBe(true);
    // As Gmail has them now: t1 was read all along, t2 became read when it was opened.
    expect(m.believed('t2')!.unread).toBe(false);
  });

  it('an email Gmail opens after it was told to mark it unread is read again', () => {
    const { m, rows } = inbox();
    m.observe(INBOX, m.tick(), [{ ...rows[0]!, unread: false }], false);
    m.change(1, { type: 'read', on: false }, ['t1']);
    m.told(1, m.all());
    expect(m.shown('t1')!.unread).toBe(true);
    m.byGmail('t1', { type: 'read', on: true });
    expect(m.shown('t1')!.unread).toBe(false);
    // The row read afterwards shows it read: Gmail did mark it unread, and then opened it. Nothing is held against the command.
    const found = m.observe(INBOX, m.tick(), [{ ...rows[0]!, unread: false }, rows[1]!, rows[2]!], true);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: true }]);
    expect(m.shown('t1')!.unread).toBe(false);
  });
});

describe('a change Gmail was told of, for a command that is off since', () => {
  const READ: Op = { type: 'read', on: true };
  const UNREAD: Op = { type: 'read', on: false };

  it('with no look at the conversation since, it is off the screen, and how the conversation is in that respect is not known', () => {
    const { m } = inbox();
    m.change(1, READ, ['t1']);
    m.told(1, m.all());
    m.drop(1, m.all());
    // As it was last seen: unread, on screen and as far as Gmail goes.
    expect(m.shown('t1')!.unread).toBe(true);
    expect(m.believed('t1')!.unread).toBe(true);
    // But Gmail may have marked it read.
    expect(m.doubted('t1', UNREAD)).toBe(true);
    expect(m.unsure('t1', UNREAD)).toBe(true);
    expect(m.doubted('t1', { type: 'star', on: true })).toBe(false);
    expect(m.doubted('t2', READ)).toBe(false);
  });

  it('a change Gmail was never told leaves no doubt', () => {
    const { m } = inbox();
    m.change(1, READ, ['t1']);
    m.drop(1, m.all());
    expect(m.doubted('t1', READ)).toBe(false);
    expect(m.unsure('t1', READ)).toBe(false);
  });

  it('a look at the conversation ends the doubt, whatever it shows: nothing is proven or held against any command', () => {
    const { m, rows } = inbox();
    m.change(1, READ, ['t1']);
    m.change(2, READ, ['t2']);
    m.told(1, m.all());
    m.told(2, m.all());
    m.drop(1, m.all());
    m.drop(2, m.all());
    // Gmail did make the first, and not the second.
    const found = m.observe(INBOX, m.tick(), [{ ...rows[0]!, unread: false }, rows[1]!, rows[2]!], true);
    expect(found).toEqual([]);
    expect(m.shown('t1')!.unread).toBe(false);
    expect(m.shown('t2')!.unread).toBe(true);
    expect(m.doubted('t1', READ)).toBe(false);
    expect(m.doubted('t2', READ)).toBe(false);
    expect(m.unsure('t2', READ)).toBe(false);
  });

  it('a look that cannot show it leaves the doubt: the inbox without the conversation does not say whether it is read', () => {
    const { m, rows, stamp } = inbox();
    m.change(1, READ, ['t1']);
    m.told(1, m.all());
    m.drop(1, m.all());
    // A row from before Gmail was told is old news.
    m.observe(INBOX, stamp, rows, true);
    expect(m.doubted('t1', READ)).toBe(true);
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    expect(m.doubted('t1', READ)).toBe(true);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it("the change of the command tried again comes on top of it, and so does a later command's", () => {
    const { m } = inbox();
    m.change(1, READ, ['t1']);
    m.told(1, m.all());
    m.drop(1, m.all());
    m.change(1, READ, ['t1']);
    expect(m.shown('t1')!.unread).toBe(false);
    // Gmail has not been told again yet.
    expect(m.believed('t1')!.unread).toBe(true);
    m.drop(1, m.all());
    m.change(2, UNREAD, ['t1']);
    m.told(2, m.all());
    expect(m.shown('t1')!.unread).toBe(true);
    expect(m.doubted('t1', READ)).toBe(true);
  });

  it('an email Gmail opens is read from then on, whatever Gmail may have done before', () => {
    const { m } = inbox();
    m.change(1, READ, ['t1']);
    m.told(1, m.all());
    m.drop(1, m.all());
    expect(m.shown('t1')!.unread).toBe(true);
    m.byGmail('t1', READ);
    expect(m.shown('t1')!.unread).toBe(false);
  });
});

describe('a look at a conversation itself, by its id', () => {
  it('says where it is and which labels it has: whether it is read and has a star stays as it was known, and proves nothing', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'star', on: true }, ['t1']);
    m.told(1, m.all());
    const known = m.shown('t1')!;
    const found = m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, labels: ['B'], unread: !known.unread, starred: false, inbox: false, trash: true }], false, true);
    expect(found).toEqual([]);
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: true, labels: ['B'], unread: known.unread, starred: true });
  });

  it('is nothing a change can be called made already on: what its head says can be from before the last change to it', () => {
    const { m, rows } = inbox();
    const since = m.now();
    m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: true }], false, true);
    const vouched = (op: Op) => m.vouched('t1', op, since);
    const ops: Op[] = [{ type: 'archive' }, { type: 'trash' }, { type: 'inbox', from: 'archive' }, { type: 'label', label: 'A', on: true }, { type: 'read', on: true }, { type: 'star', on: false }];
    expect(ops.filter(vouched)).toEqual([]);
    // The inbox read in full says that it is out of there, and a row of its own says everything.
    m.observe(INBOX, m.tick(), rows.slice(1), true, true);
    expect(ops.filter(vouched)).toEqual([{ type: 'archive' }]);
    m.observe(INBOX, m.tick(), rows, true, true);
    expect(ops.filter(vouched)).toEqual(ops);
  });

  it('is enough for a label where Gmail would not take it for that mail either: its menu said the same', () => {
    const { m, rows } = inbox();
    const since = m.now();
    m.observe(byId(['t1']), m.tick(), [rows[0]!], false, true);
    const refused = m.now();
    const vouched = (op: Op) => m.vouched('t1', op, since, refused);
    const label: Op = { type: 'label', label: 'A', on: true };
    expect([label, { type: 'trash' } as const, ARCHIVE].map(vouched), 'the look was before Gmail was asked').toEqual([false, false, false]);
    m.observe(byId(['t1']), m.tick(), [rows[0]!], false, true);
    expect([label, { type: 'trash' } as const, ARCHIVE].map(vouched)).toEqual([true, false, false]);
  });

  it('is not gone by any more once Gmail could not be told of a change to that same thing: only a look after that is', () => {
    const { m, rows } = inbox();
    const since = m.now();
    const look = () => void m.observe(INBOX, m.tick(), [{ ...rows[0]!, labels: ['A'] }], false, true);
    const vouched = (id: string, op: Op) => m.vouched(id, op, since);
    look();
    m.refused(['t1'], { type: 'label', label: 'A', on: false });
    expect([vouched('t1', { type: 'label', label: 'A', on: true }), vouched('t1', { type: 'label', label: 'B', on: false }), vouched('t1', { type: 'trash' })]).toEqual([false, true, true]);
    look();
    expect(vouched('t1', { type: 'label', label: 'A', on: true })).toBe(true);
  });
});

describe('order', () => {
  it('mail that comes back is where it was', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t2']);
    m.told(1, m.all());
    m.observe(INBOX, m.tick(), [rows[0]!, rows[2]!], true);
    m.change(2, { type: 'inbox', from: 'archive' }, ['t2']);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it("changes stay in the order the user made them when one is put back for another try", () => {
    const { m } = inbox();
    m.change(1, { type: 'label', label: 'B', on: true }, ['t1']);
    m.change(2, { type: 'label', label: 'B', on: false }, ['t1']);
    m.drop(1, m.all());
    m.change(1, { type: 'label', label: 'B', on: true }, ['t1']);
    expect(m.shown('t1')!.labels).toEqual(['A']);
  });
});

describe('a look at a mail by itself, and its row', () => {
  const BACK: Op = { type: 'inbox', from: 'archive' };
  /** t1 was archived, and is brought back: Gmail was told so. A label waits for a look at it by its id, asked for at `asked`. */
  function broughtBack() {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1, m.all());
    m.left(['t1'], m.tick());
    m.change(2, BACK, ['t1']);
    m.told(2, m.all());
    const asked = m.tick();
    const row = rows[0]!;
    return { m, row, asked, news: (f: Facts) => m.observe(INBOX, m.tick(), [f], false), look: (f: Partial<Facts>, stamp = asked) => m.observe(byId(['t1']), stamp, [{ ...row, trash: false, ...f }], false, true) };
  }

  it('a row that came while the look was on its way is believed, not the chips that say how it was before', () => {
    const { m, row, news, look } = broughtBack();
    expect(news(row)).toEqual([{ cmd: 2, id: 't1', ok: true }]);
    look({ inbox: false, labels: ['A', 'B'] });
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    expect(m.shown('t1')!.labels).toEqual(['A']);
  });

  it('with no row since it was asked for, the look says where the mail is', () => {
    const { m, look } = broughtBack();
    expect(look({ inbox: false })).toEqual([{ cmd: 2, id: 't1', ok: false }]);
    expect(m.shown('t1')!.inbox).toBe(false);
  });

  it('archived on a phone after that, it is gone as soon as anything of Gmail shows it: a look asked for since, its list, or the inbox read in full', () => {
    const ways: ((s: ReturnType<typeof broughtBack>) => void)[] = [
      ({ m, look }) => void look({ inbox: false }, m.tick()),
      ({ m }) => void m.left(['t1'], m.tick()),
      ({ m, row }) => void m.observe(INBOX, m.tick(), [{ ...row, id: 't2' }, { ...row, id: 't3' }], true, true),
    ];
    for (const shows of ways) {
      const s = broughtBack();
      s.news(s.row);
      s.look({ inbox: false });
      expect(s.m.list(INBOX)).toContain('t1');
      shows(s);
      expect(s.m.list(INBOX)).not.toContain('t1');
    }
  });

  it('mail that was archived and gets a new message is back with its row, whatever a look on its way says', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t2']);
    m.told(1, m.all());
    m.left(['t2'], m.tick());
    const asked = m.tick();
    m.observe(INBOX, m.tick(), [{ ...rows[1]!, unread: true }, rows[0]!, rows[2]!], false);
    m.observe(byId(['t2']), asked, [{ ...rows[1]!, inbox: false, trash: false }], false, true);
    expect(m.list(INBOX)).toEqual(['t2', 't1', 't3']);
    expect(m.shown('t2')!.unread).toBe(true);
  });

  it('mail that was seen in Trash is still there once it was archived and the inbox was read without it, but not once it was brought back', () => {
    for (const [op, trash] of [[ARCHIVE, true], [{ type: 'inbox', from: 'trash' } as Op, undefined]] as const) {
      const { m, rows } = inbox();
      m.observe(byId(['t2']), m.tick(), [{ ...rows[1]!, inbox: false, trash: true }], false, true);
      m.change(1, op, ['t2']);
      m.told(1, m.all());
      m.observe(INBOX, m.tick(), [rows[0]!, rows[2]!], true);
      expect(m.shown('t2')).toMatchObject({ inbox: false });
      expect(m.shown('t2')!.trash, op.type).toBe(trash);
    }
  });
});
