/**
 * What of Gmail's address goes along when Gmail is sent somewhere, and
 * whose a step of the tab's history is. The rest of browser.ts needs a real
 * browser: e2e/engine-env.mjs tries it in Chromium.
 */
import { describe, expect, it } from 'vitest';
import { browserEnv, carried } from './browser';

describe('the part of the address that goes along', () => {
  it('is the drafts Gmail has open', () => {
    expect(carried('inbox?compose=new')).toBe('?compose=new');
    expect(carried('inbox/FMfcgzGwJRvf?compose=CllgCJfm%2CDmwnWrRl')).toBe('?compose=CllgCJfm%2CDmwnWrRl');
  });

  it('is nothing when no draft is open', () => {
    expect(carried('inbox')).toBe('');
    expect(carried('inbox/p2')).toBe('');
    expect(carried('')).toBe('');
    expect(carried('inbox?')).toBe('');
  });

  it('is not an attachment on show, which belongs to the email it is in', () => {
    expect(carried('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1')).toBe('');
    expect(carried('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1&compose=new')).toBe('?compose=new');
    expect(carried('inbox?compose=new&projector=1')).toBe('?compose=new');
  });

  it('is not something that only looks like it', () => {
    expect(carried('search/compose=new')).toBe('');
    expect(carried('inbox?precompose=1')).toBe('');
  });
});

/** As much of a tab as its steps need: to write its address adds one, with a key of its own, and to replace it leaves the key as it is. */
function tab(): Parameters<typeof browserEnv>[0] {
  const steps = [{ key: 'step 0', hash: '#inbox' }];
  const location = {
    get hash() {
      return steps.at(-1)!.hash;
    },
    set hash(to: string) {
      steps.push({ key: `step ${steps.length}`, hash: '#' + to });
    },
    replace(to: string) {
      steps.at(-1)!.hash = to;
    },
  };
  return { location, navigation: { get currentEntry() { return steps.at(-1); } } } as unknown as Parameters<typeof browserEnv>[0];
}

describe('a step of the tab', () => {
  it('is ours where it was added for an email, also once the list is written over it, and the user\'s where they asked for it', () => {
    const env = browserEnv(tab());
    expect(env.mine()).toBe(false);
    env.go('inbox/FMfcgzGwJRvf', true);
    expect(env.mine()).toBe(true);
    env.go('inbox');
    expect([env.hash(), env.mine()]).toEqual(['inbox', true]);
    // An entry of our own menu, and back to the list by a click on a bundle.
    env.go('sent', true, true);
    expect([env.hash(), env.mine()]).toEqual(['sent', false]);
    env.go('inbox');
    expect([env.hash(), env.mine()]).toEqual(['inbox', false]);
  });
});
