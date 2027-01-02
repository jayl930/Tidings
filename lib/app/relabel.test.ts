/** What the user set by the names of labels goes along when they are renamed or deleted (relabel.ts). */
import { expect, it } from 'vitest';
import type { Kept } from './item';
import { goAlong, type Names } from './relabel';
import { settingsKey } from './stored';

const KEY = settingsKey('me');
/** What is kept for the account after that, and how often it was written. */
async function after(was: object, names: Record<string, string | null>) {
  let value: unknown = was;
  let writes = 0;
  let watched = 0;
  const kept: Kept = {
    read: (key, fn) => fn(key === KEY ? value : null),
    watch: (key) => (watched++, () => void watched--),
    write: (_key, v, done) => ((value = v), writes++, done(true)),
  };
  await goAlong(kept, 'me')(new Map(Object.entries(names)) satisfies Names);
  expect(watched).toBe(0);
  return [value, writes];
}
const home = (query: string) => [{ id: 'a', name: 'Money', query }];

it('has what is pinned, hidden and searched for go along with a label that is renamed', async () => {
  expect(await after({ pinned: ['Finance', 'Travel'], hidden: ['Finance/Acme'], home: home('label:finance is:unread'), more: 1 }, { Finance: 'Money', 'Finance/Acme': 'Money/Acme' })).toEqual([
    { pinned: ['Money', 'Travel'], hidden: ['Money/Acme'], home: home('label:money is:unread'), more: 1 },
    1,
  ]);
});

it('takes one that is gone out of what is pinned and hidden, and leaves the searches as they are', async () => {
  expect(await after({ pinned: ['Finance', 'Travel'], hidden: ['Finance/Acme'], home: home('label:finance') }, { Finance: null, 'Finance/Acme': null })).toEqual([{ pinned: ['Travel'], hidden: [], home: home('label:finance') }, 1]);
});

it('writes nothing where nothing goes by that name, and sets nothing the user did not', async () => {
  expect(await after({ pinned: ['Travel'] }, { Finance: 'Money' })).toEqual([{ pinned: ['Travel'] }, 0]);
  expect(await after({ pinned: ['Finance'] }, { Finance: 'Money' })).toEqual([{ pinned: ['Money'] }, 1]);
});
