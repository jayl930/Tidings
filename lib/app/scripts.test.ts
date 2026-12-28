// @vitest-environment happy-dom
/**
 * The two scripts the browser runs in a tab of Gmail (entrypoints), as they
 * stand there: where they start ours, and where they leave Gmail alone. What
 * they start is not started here (switchWorld.ts does that).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ started: [] as string[], kept: new Map<string, unknown>() }));
const { started, kept } = mocks;
vi.mock('wxt/utils/storage', () => ({
  storage: { getItem: async (key: string) => mocks.kept.get(key) ?? null, setItem: async (key: string, value: unknown) => void mocks.kept.set(key, value), watch: () => () => {} },
}));
vi.mock('./boot', () => ({ bootTab: () => void mocks.started.push('first'), browserDoor: () => ({}) }));
vi.mock('./onOff', () => ({ startSwitched: () => (mocks.started.push('second'), { app: null, stop: () => {} }) }));
vi.mock('./sorting', () => ({ startSorting: () => () => {} }));

type Script = { main(ctx: { onInvalidated(fn: () => void): void; addEventListener(): void }): void };

/** Both scripts run in a tab at this address, one after the other as in the browser. */
async function load(address = '/mail/u/0/#inbox'): Promise<string[]> {
  history.replaceState(null, '', address);
  const ctx = { onInvalidated: () => {}, addEventListener: () => {} };
  for (const script of [await import('../../entrypoints/gmail-boot.content'), await import('../../entrypoints/gmail.content/index')]) (script.default as unknown as Script).main(ctx);
  await new Promise((done) => setTimeout(done));
  return started.splice(0);
}
const BOTH = ['first', 'second'];

beforeEach(() => {
  vi.stubGlobal('defineContentScript', (script: Script) => script);
  localStorage.clear();
  sessionStorage.clear();
  kept.clear();
});
afterEach(() => void vi.unstubAllGlobals());

describe('a tab of Gmail', () => {
  it('has ours', async () => {
    expect(await load()).toEqual(BOTH);
  });

  it('has ours whatever an earlier version left there: its option and its note bring nothing back, and are gone', async () => {
    kept.set('local:earlierVersion', true).set('local:bundlesOn', true).set('sync:prefs', { width: 320 });
    // (The two others are still in use: firstLook.ts, lastHome.ts.)
    for (const [name, word] of [['tidings-v2', '0'], ['gb-slot', '{"w":320}'], ['gb-home-shape', '[]']] as const) localStorage.setItem(name, word);
    expect(await load()).toEqual(BOTH);
    expect([...kept]).toEqual([['local:earlierVersion', null], ['local:bundlesOn', true], ['sync:prefs', { width: 320 }]]);
    expect(['tidings-v2', 'gb-slot', 'gb-home-shape'].map((name) => localStorage.getItem(name))).toEqual([null, '{"w":320}', '[]']);
    // Nor does the word that is one for a single tab, for all of them.
    localStorage.setItem('tidings-v2', 'none');
    expect(await load()).toEqual(BOTH);
  });

  it('is plain Gmail where it was told so itself, with nothing touched, and by no other word', async () => {
    sessionStorage.setItem('tidings-v2', 'none');
    localStorage.setItem('tidings-v2', '0');
    expect(await load()).toEqual([]);
    expect(localStorage.getItem('tidings-v2')).toBe('0');
    for (const word of ['0', '1']) {
      sessionStorage.setItem('tidings-v2', word);
      expect(await load(), word).toEqual(BOTH);
    }
  });

  it('has ours where its storage is blocked', async () => {
    for (const name of ['localStorage', 'sessionStorage'])
      vi.stubGlobal(name, new Proxy({}, { get: () => { throw new Error('storage is blocked'); } }));
    expect(await load()).toEqual(BOTH);
  });

  it("is left alone where it is no app of Gmail's: an email in a window of its own, a print view", async () => {
    expect(await load('/mail/u/0/popout?ver=1')).toEqual([]);
    expect(await load('/mail/u/0/?view=pt&search=all')).toEqual([]);
  });
});
