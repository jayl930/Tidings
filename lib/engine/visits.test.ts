/**
 * What tells an email the user went to from one on its way out, by itself.
 * (How it all goes together, on Gmail's page: lib/screen/start.test.ts.)
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { Where } from './dom';
import type { Env } from './env';
import { longId } from './token';
import { COME_MS, FIRST_MS, Visits } from './visits';

const A = 'thread-f:1001';
const B = 'thread-f:1002';
const SHORT = (1001).toString(16).padStart(16, '0');

/** Gmail at an address, and a clock the test moves. */
function at(hash: string) {
  const due: { ms: number; fn: () => void; on: boolean }[] = [];
  const g = { hash, looks: 0, due };
  const env = {
    hash: () => g.hash,
    after: (ms: number, fn: () => void) => {
      const d = { ms, fn, on: true };
      due.push(d);
      return () => void (d.on = false);
    },
  } as unknown as Env;
  return Object.assign(g, { visits: new Visits(env, () => void g.looks++), waiting: () => due.filter((d) => d.on).map((d) => d.ms) });
}
/** Gmail's reader with this email up. */
const reader = (id: string, short = SHORT): Where => {
  const view = new Window().document.createElement('div');
  view.innerHTML = `<h2 class="hP" data-thread-perm-id="${id}" data-legacy-thread-id="${short}"></h2>`;
  return { at: 'reader', id, view: view as unknown as HTMLElement };
};
const LIST = { at: 'list', page: 1, view: {} as HTMLElement } as const;
const NONE = { at: 'none' } as const;

describe('an email on show', () => {
  it('is on its way out when it is the one that was up and the address names another', () => {
    const g = at('inbox/' + longId(B));
    g.visits.seen(reader(A), A);
    expect([g.visits.passing(reader(A)), g.visits.passing(reader(B, '0'))]).toEqual([true, false]);
  });

  it('is opened again when the address names it, by its long id or its short one', () => {
    // (Mail that is not in the inbox stands under '#all/<id>'.)
    for (const hash of ['inbox/' + longId(A), 'inbox/' + SHORT, `#inbox/${longId(A)}?compose=new`, 'all/' + longId(A), 'all/' + SHORT]) {
      const g = at(hash);
      g.visits.seen(reader(A), A);
      expect(g.visits.passing(reader(A)), hash).toBe(false);
    }
  });

  it('is opened again, whatever the address calls it, when Gmail has had its list on show since', () => {
    const g = at('inbox/a-form-nobody-here-knows');
    g.visits.seen(reader(A), A);
    expect(g.visits.passing(reader(A))).toBe(true);
    g.visits.seen(LIST, null);
    g.visits.seen(NONE, null);
    expect(g.visits.passing(reader(A))).toBe(false);
  });
});

describe('an address that names an email Gmail does not show', () => {
  it('gets its time: more of it in a tab that has nothing on show yet, and from the start again for another address', () => {
    const g = at('inbox/one');
    expect([g.visits.coming(NONE, false), g.waiting()]).toEqual(['yes', [FIRST_MS]]);
    expect([g.visits.coming(NONE, false), g.waiting()]).toEqual(['yes', [FIRST_MS]]);
    expect([g.visits.coming(NONE, true), g.waiting()]).toEqual(['yes', [COME_MS]]);
    g.hash = 'inbox/two';
    expect([g.visits.coming(NONE, true), g.waiting(), g.due.length]).toEqual(['yes', [COME_MS], 3]);
    g.due[2]!.fn();
    expect([g.looks, g.visits.coming(NONE, true)]).toEqual([1, 'never']);
    // Mail that is not in the inbox has an address too.
    g.hash = 'all/three';
    expect(g.visits.coming(NONE, true)).toBe('yes');
  });

  it('is none once the email is up, nor is the address of a list', () => {
    const g = at('inbox/' + longId(A));
    g.visits.coming(NONE, true);
    expect([g.visits.coming(reader(A), true), g.waiting()]).toEqual(['no', []]);
    for (const hash of ['inbox', '', 'inbox/p2', 'sent', 'all']) {
      g.hash = hash;
      expect(g.visits.coming(NONE, true), hash).toBe('no');
    }
  });
});
