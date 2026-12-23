import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING, inView, isBundleList } from './bundles';
import { Mail } from './mail';
import { byId, INBOX, labelView, type Facts, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const A = labelView('A');

/** A Mail that has read an inbox of t1 (A), t2 (A), t3 (no label), newest first. */
function inbox(): { m: Mail; rows: Facts[]; stamp: number } {
  const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING), isBundleList);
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
    m.told(1);
    expect(m.believed('t1')!.inbox).toBe(false);
    expect(m.believed('t1', 1)!.inbox).toBe(true);
  });

  it('shows the mail as Gmail has it again when a command is dropped', () => {
    const { m } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.drop(1);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });
});

describe('old news', () => {
  it('a row Gmail still shows after it was told to archive does not bring the mail back', () => {
    const { m, rows, stamp } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1);
    // Gmail draws its list again, the archived row still in it: the list was loaded before Gmail was told.
    const found = m.observe(INBOX, stamp, rows, true);
    expect(found).toEqual([]);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it('a row read before the change was told says nothing about it, however late it arrives', () => {
    const { m, rows } = inbox();
    const asked = m.tick(); // a read is on its way
    m.change(1, ARCHIVE, ['t1']);
    m.told(1);
    expect(m.observe(INBOX, asked, rows, true)).toEqual([]);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it('rows older than what is known are ignored', () => {
    const { m, rows, stamp } = inbox();
    const later = m.tick();
    m.observe(INBOX, later, [{ ...rows[0]!, unread: false }, rows[1]!, rows[2]!], true);
    m.observe(INBOX, stamp, rows, true);
    expect(m.shown('t1')!.unread).toBe(false);
  });
});

describe('proof', () => {
  it('the inbox read after Gmail was told, without the mail: Gmail did it', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1);
    const found = m.observe(INBOX, m.tick(), rows.slice(1), true);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: true }]);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it('the inbox read after Gmail was told, the mail still in it: Gmail did not, and the mail shows again', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1);
    const found = m.observe(INBOX, m.tick(), rows, true);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: false }]);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it('a row that shows a label proves the label, one that does not disproves it', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'label', label: 'B', on: true }, ['t1', 't2']);
    m.told(1);
    const found = m.observe(INBOX, m.tick(), [{ ...rows[0]!, labels: ['A', 'B'] }, rows[1]!, rows[2]!], true);
    expect(found).toEqual([
      { cmd: 1, id: 't1', ok: true },
      { cmd: 1, id: 't2', ok: false },
    ]);
  });

  it('archive then back to the inbox: a row in the inbox proves the last of the two', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t1']);
    m.told(1);
    m.change(2, { type: 'inbox', from: 'archive' }, ['t1']);
    m.told(2);
    const found = m.observe(INBOX, m.tick(), rows, true);
    expect(found).toEqual([
      { cmd: 2, id: 't1', ok: true },
      { cmd: 1, id: 't1', ok: true },
    ]);
  });

  it("a bundle's list the mail left proves nothing: it cannot say why the mail is not in it", () => {
    const { m, rows } = inbox();
    m.observe(A, m.tick(), rows.slice(0, 2), true);
    m.change(1, ARCHIVE, ['t1']);
    m.told(1);
    // Archived as told, or the archive was lost and its label was taken off somewhere else: both look like this.
    expect(m.observe(A, m.tick(), [rows[1]!], true)).toEqual([]);
    // It is what Gmail was told to do, so there is nothing to wonder about either.
    expect(m.doubt).toBe(false);
    expect(m.list(A)).toEqual(['t2']);
    // The inbox is what proves it.
    expect(m.observe(INBOX, m.tick(), rows.slice(1), true)).toEqual([{ cmd: 1, id: 't1', ok: true }]);
  });

  it('delete: the inbox without the mail does not prove it, a look at the mail itself does', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1);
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
    m.told(1);
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    const found = m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: false }], false);
    expect(found).toEqual([{ cmd: 1, id: 't1', ok: false }]);
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: false });
  });

  it('delete, the mail still in the inbox when it is read again: Gmail did not', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1);
    expect(m.observe(INBOX, m.tick(), rows, true)).toEqual([{ cmd: 1, id: 't1', ok: false }]);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it('delete, then z that Gmail did not do, then archived somewhere else: it is not taken to be in Trash', () => {
    const { m, rows } = inbox();
    m.change(1, { type: 'trash' }, ['t1']);
    m.told(1);
    m.change(2, { type: 'inbox', from: 'trash' }, ['t1']);
    m.told(2);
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
    m.told(1);
    m.change(2, { type: 'trash' }, ['t1']);
    m.told(2);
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
    expect(m.doubt).toBe(false);
  });

  it("mail gone from a bundle's list for no known reason: nothing is guessed, the inbox is asked", () => {
    const { m, rows } = inbox();
    m.observe(A, m.tick(), rows.slice(0, 2), true);
    m.observe(A, m.tick(), [rows[1]!], true);
    expect(m.doubt).toBe(true);
    // Archived somewhere else, or only its label taken off? Until the inbox says, it shows as it did,
    // and Gmail is still believed to have it: a key pressed on it now is not thrown away.
    expect(m.list(A)).toEqual(['t1', 't2']);
    expect(m.believed('t1')!.inbox).toBe(true);
    // It only lost its label: the inbox has it, and it moves to where it belongs.
    m.observe(INBOX, m.tick(), [{ ...rows[0]!, labels: [] }, rows[1]!, rows[2]!], true);
    expect(m.list(A)).toEqual(['t2']);
    expect(m.list('nolabel')).toEqual(['t1', 't3']);
  });

  it('a row Gmail took out for a change it was told of after the list was loaded is nothing new', () => {
    const { m, rows } = inbox();
    const loaded = m.tick();
    m.observe(A, loaded, rows.slice(0, 2), true);
    m.change(1, ARCHIVE, ['t1']);
    m.told(1);
    expect(m.observe(A, loaded, [rows[1]!], true)).toEqual([]);
    expect(m.doubt).toBe(false);
  });

  it('a list that is not the whole of it says nothing about what it does not hold', () => {
    const { m, rows } = inbox();
    m.observe(A, m.tick(), rows.slice(0, 2), true);
    m.observe(A, m.tick(), [rows[1]!], false);
    expect(m.list(A)).toEqual(['t1', 't2']);
    expect(m.doubt).toBe(false);
  });

  it('nothing is made of a list it has no rules for', () => {
    const { m, rows } = inbox();
    m.observe('id:t1', m.tick(), [rows[0]!], true);
    m.observe('id:t1', m.tick(), [], true);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    expect(m.doubt).toBe(false);
  });
});

describe('order', () => {
  it('mail that comes back is where it was', () => {
    const { m, rows } = inbox();
    m.change(1, ARCHIVE, ['t2']);
    m.told(1);
    m.observe(INBOX, m.tick(), [rows[0]!, rows[2]!], true);
    m.change(2, { type: 'inbox', from: 'archive' }, ['t2']);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it("changes stay in the order the user made them when one is put back for another try", () => {
    const { m } = inbox();
    m.change(1, { type: 'label', label: 'B', on: true }, ['t1']);
    m.change(2, { type: 'label', label: 'B', on: false }, ['t1']);
    m.drop(1);
    m.change(1, { type: 'label', label: 'B', on: true }, ['t1']);
    expect(m.shown('t1')!.labels).toEqual(['A']);
  });
});
