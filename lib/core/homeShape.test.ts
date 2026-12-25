/** How much is on Home, card by card, and from when that is known: what a tab keeps for the next one that starts. */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL, type PanelSettings } from './panel';
import { HOME, INBOX, type Facts } from './types';

const starred = (id: string, more: Partial<Facts> = {}): Facts => mail(id, [], { starred: true, unread: false, ...more });
const ROWS = [mail('x1'), starred('s1'), starred('s2', { unread: true })];
function core(more: Partial<PanelSettings> = {}) {
  const c = new Core(() => ({ ...DEFAULT_PANEL, ...more }));
  return {
    c,
    inbox: () => c.loaded(INBOX, c.mail.tick(), ROWS, true, true),
    search: (found: Facts[], complete: boolean) => c.loaded(c.homeSearch()!, c.mail.tick(), found, complete, true),
  };
}

describe('how much is on Home', () => {
  it('is not known by the inbox alone, nor by a search that came to nothing: only once Gmail has said what it finds', () => {
    const { c, inbox, search } = core();
    expect(c.homeShape()).toBeNull();
    inbox();
    expect([c.homeShape(), c.rows(HOME).length]).toEqual([null, 2]);
    search([], false);
    expect(c.homeShape()).toBeNull();
    search([starred('o1', { inbox: false, trash: false }), ...ROWS.slice(1)], true);
    expect(c.homeShape()).toEqual([{ name: 'Starred', total: 3, unread: 1 }]);
    // (A later search that comes to nothing takes nothing back.)
    search([], false);
    expect(c.homeShape()?.[0]?.total).toBe(3);
  });

  it('is known with the inbox where there is nothing to search for', () => {
    const { c, inbox } = core({ home: [{ id: 'a', name: 'New', query: 'is:unread in:inbox' }] });
    expect([c.homeSearch(), c.homeShape()]).toEqual([null, null]);
    inbox();
    expect(c.homeShape()).toEqual([{ name: 'New', total: 2, unread: 2 }]);
  });

  it('is what belongs in each card, not what only stays on screen, and no card without anything in it', () => {
    const { c, inbox, search } = core();
    inbox();
    search(ROWS.slice(1), true);
    c.show(HOME);
    c.point('s2');
    c.act({ type: 'star', on: false });
    expect([c.rows(HOME), c.homeShape()]).toEqual([['s1', 's2'], [{ name: 'Starred', total: 1, unread: 0 }]]);
    c.point('s1');
    c.act({ type: 'star', on: false });
    expect(c.homeShape()).toEqual([]);
  });

  it('has the names of the sections, whether or not anything is in them', () => {
    expect(core().c.homeNames()).toEqual(['Starred', 'Important']);
    expect(core({ home: [{ id: 'a', name: 'Mine', query: 'from:me' }] }).c.homeNames()).toEqual(['Mine']);
  });
});
