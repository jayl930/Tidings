/**
 * What of Gmail's address names the messages that are being written, that
 * none of it is written by us, and whose a step of the tab's history is. The rest of browser.ts needs a real
 * browser: e2e/engine-env.mjs tries it in Chromium.
 */
import { describe, expect, it } from 'vitest';
import { browserEnv, messagesIn } from './browser';

describe('the part of the address that names the messages being written', () => {
  it('is the drafts Gmail has open', () => {
    expect(messagesIn('inbox?compose=new')).toBe('?compose=new');
    expect(messagesIn('inbox/FMfcgzGwJRvf?compose=CllgCJfm%2CDmwnWrRl')).toBe('?compose=CllgCJfm%2CDmwnWrRl');
  });

  it('is nothing when no draft is open', () => {
    expect(messagesIn('inbox')).toBe('');
    expect(messagesIn('inbox/p2')).toBe('');
    expect(messagesIn('')).toBe('');
    expect(messagesIn('inbox?')).toBe('');
  });

  it('is not an attachment on show, which belongs to the email it is in', () => {
    expect(messagesIn('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1')).toBe('');
    expect(messagesIn('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1&compose=new')).toBe('?compose=new');
    expect(messagesIn('inbox?compose=new&projector=1')).toBe('?compose=new');
  });

  it('is not something that only looks like it', () => {
    expect(messagesIn('search/compose=new')).toBe('');
    expect(messagesIn('inbox?precompose=1')).toBe('');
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

/** A tab as the browser has it, as far as its steps go: one back or forward is made a moment after it is asked for (`arrive`), and told to whoever listens. */
function browserTab() {
  const steps = [{ key: 'k0', hash: '#inbox' }];
  let [at, made] = [0, 0];
  let due: number | null = null;
  const on: Record<string, ((e: unknown) => void)[]> = {};
  const say = (type: string, e = {}): void => (on[type] ?? []).forEach((fn) => fn(e));
  const add = (hash: string): void => {
    steps.length = ++at;
    steps.push({ key: `k${++made}`, hash });
    say('currententrychange', { navigationType: 'push' });
  };
  const url = (hash: string): string => 'https://mail.google.com/mail/u/0/' + hash;
  /** What the page is told by hashchange, which comes last of all: how often, and what it finds then. */
  let told = 0;
  const moves = (): string[] => Array.from({ length: told }, () => steps[at]!.hash);
  const win = {
    location: {
      get hash() {
        return steps[at]!.hash;
      },
      set hash(to: string) {
        add('#' + to);
      },
      get href() {
        return url(steps[at]!.hash);
      },
      replace(to: string) {
        steps[at]!.hash = to;
        told++;
        say('currententrychange', { navigationType: 'replace' });
        say('popstate');
      },
    },
    history: { go: (by: number) => void (due = at + by), pushState: () => add(steps[at]!.hash), replaceState: (_: null, __: string, to: string) => ((steps[at]!.hash = to), say('currententrychange', { navigationType: 'replace' })) },
    navigation: {
      get currentEntry() {
        return { key: steps[at]!.key, index: at };
      },
      entries: () => steps.map((s, index) => ({ key: s.key, index, url: url(s.hash), sameDocument: true })),
      addEventListener: (type: string, fn: (e: unknown) => void) => void (on[type] ??= []).push(fn),
    },
    addEventListener: (type: string, fn: () => void) => void (on[type] ??= []).push(fn),
    setTimeout: () => 0,
    clearTimeout: () => {},
  };
  /** The step that was asked for is made. `user`: they pressed the browser's Back or Forward. */
  const arrive = (user = false): void => {
    const from = { url: url(steps[at]!.hash) };
    at = due!;
    due = null;
    if (url(steps[at]!.hash) !== from.url) told++;
    say('navigate', { userInitiated: user });
    say('currententrychange', { navigationType: 'traverse', from });
    say('popstate');
  };
  const press = (by: number): void => ((due = at + by), arrive(true));
  /** Gmail's own code goes there. */
  const itself = (by: number): void => ((due = at + by), arrive());
  /** It goes to this address by a step of its own. */
  const gmails = (to: string): void => add('#' + to);
  return { env: browserEnv(win as unknown as Parameters<typeof browserEnv>[0]), arrive, press, itself, gmails, moves, all: () => steps.map((s, i) => (i === at ? '>' : '') + s.hash) };
}

describe('the steps that hold screens of ours', () => {
  it('Gmail is sent somewhere over one, and its address is the inbox again before anyone hears that the user came back to it', () => {
    const { env, press, all } = browserTab();
    env.steps.hold(false);
    env.steps.hold(true);
    env.go('search/a', !env.held());
    env.steps.hold(true);
    expect(all()).toEqual(['#inbox', '#search/a', '>#search/a']);
    const heard: string[] = [];
    env.onHash(() => heard.push(env.hash()));
    env.steps.onWalk((by) => heard.push(`walk ${by} to ${env.hash()}`));
    press(-1);
    expect([heard, all(), env.by(), env.held(), env.mine()]).toEqual([['walk -1 to inbox', 'inbox'], ['#inbox', '>#inbox', '#search/a'], 'user', true, false]);
    press(1);
    expect(heard.slice(2)).toEqual(['walk 1 to inbox', 'inbox']);
  });

  it('what Gmail is sent to while a step back is on its way waits for that, and counts as done meanwhile', () => {
    const { env, arrive, all } = browserTab();
    env.steps.hold(false);
    env.go('inbox/AAA', true);
    env.go('inbox');
    expect(env.spare()).toBe(true);
    expect(env.rewind()).toBe(true);
    expect(env.spare(), 'it is on its way out').toBe(false);
    env.go('inbox/BBB', true);
    expect([env.hash(), env.mine(), env.held(), all()]).toEqual(['inbox/BBB', true, false, ['#inbox', '>#inbox']]);
    arrive();
    expect([env.hash(), env.mine(), env.by(), all()]).toEqual(['inbox/BBB', true, 'us', ['#inbox', '>#inbox/BBB']]);
  });

  it('a step Gmail added by itself is gone back over, to the one it was on, and what it is sent to meanwhile is written there', () => {
    const { env, arrive, gmails, all } = browserTab();
    env.steps.hold(false);
    env.steps.hold(true);
    env.go('all/AAA');
    const was = env.steps.at();
    expect(env.takeBack('all/AAA', was), 'nothing was added').toBe(false);
    for (const [to, end] of [['all/AAA', 'all/AAA'], ['all/AAA', 'inbox']] as const) {
      gmails('all');
      gmails('sent');
      expect([env.takeBack(to, was), env.hash(), env.held(), env.mine(), env.steps.at() === was], 'at once').toEqual([true, to, true, false, true]);
      // (It comes home before it is there. One step back is on its way, and is the only one.)
      if (end !== to) {
        expect(env.rewind()).toBe(false);
        env.go(end);
      }
      expect([env.hash(), all()]).toEqual([end, ['#inbox', '#all/AAA', '#all', '>#sent']]);
      arrive();
      expect([env.hash(), env.held(), env.by(), all()]).toEqual([end, true, 'us', ['#inbox', `>#${end}`, '#all', '#sent']]);
    }
    // On a step of the user's own: that one, not the last of ours.
    gmails('inbox/BBB');
    const theirs = env.steps.at();
    gmails('all');
    env.takeBack('inbox/BBB', theirs);
    arrive();
    expect([all(), env.held(), env.mine()]).toEqual([['#inbox', '#inbox', '>#inbox/BBB', '#all'], false, false]);
  });

  it('the next email comes on the step of the one Gmail has left by a step of its own, and with none the way home is past both', () => {
    const { env, arrive, gmails, all } = browserTab();
    env.steps.hold(false);
    env.go('inbox/AAA', true);
    gmails('inbox');
    env.go('inbox/BBB', true);
    expect([env.hash(), env.mine(), all()], 'at once').toEqual(['inbox/BBB', true, ['#inbox', '#inbox/AAA', '>#inbox']]);
    arrive();
    expect([env.hash(), env.mine(), all()]).toEqual(['inbox/BBB', true, ['#inbox', '>#inbox/BBB', '#inbox']]);
    // Closed: what holds the list is below both.
    gmails('inbox');
    env.steps.hold(false);
    expect([env.steps.list(), env.steps.below(), env.spare()]).toEqual(['k0', 'k1', false]);
    env.steps.spares();
    expect(env.spare()).toBe(true);
    // (One more, before that is gone back over: in place of the one before, not on top of it.)
    env.go('inbox/CCC', !env.mine());
    arrive();
    expect([env.mine(), all()]).toEqual([true, ['#inbox', '>#inbox/CCC', '#inbox']]);
    gmails('inbox');
    env.steps.hold(false);
    env.steps.spares();
    expect(env.rewind()).toBe(true);
    arrive();
    expect([env.held(), env.spare(), all()]).toEqual([true, false, ['>#inbox', '#inbox/CCC', '#inbox']]);
    // (What lies ahead is there until the tab goes on.)
    expect(['k0', 'k1'].map((k) => env.steps.there(k))).toEqual([true, true]);
    env.go('inbox/DDD', true);
    expect(['k0', 'k1'].map((k) => env.steps.there(k))).toEqual([true, false]);
  });

  it('Gmail is told once of the next email on the step of the one it has left: told twice, it built the email that was up already anew', () => {
    const { env, arrive, gmails, moves, all } = browserTab();
    env.steps.hold(false);
    env.go('inbox/AAA', true);
    gmails('inbox');
    env.go('inbox/BBB', true);
    arrive();
    expect([moves(), all(), env.by()]).toEqual([['#inbox/BBB'], ['#inbox', '>#inbox/BBB', '#inbox'], 'us']);
  });

  it('and once where the way to that step changes no address, of which nobody would hear', () => {
    const { env, arrive, gmails, moves, all } = browserTab();
    env.steps.hold(false);
    env.go('all/AAA', true);
    const on = env.steps.at()!;
    gmails('all');
    env.takeBack('all/AAA', on);
    arrive();
    expect(moves(), 'back at the email').toEqual(['#all/AAA']);
    gmails('all/AAA');
    env.takeBack('all/BBB', on);
    arrive();
    expect([moves(), all()], 'on to the next').toEqual([['#all/BBB', '#all/BBB'], ['#inbox', '>#all/BBB', '#all/AAA']]);
  });

  it('an email has a step of its own over a list of the user\'s, or over an email they went to by its address', () => {
    const { env, gmails, all } = browserTab();
    env.steps.hold(false);
    env.go('inbox/AAA', true);
    gmails('inbox');
    env.steps.hold(false);
    env.go('inbox/BBB', true);
    expect(all()).toEqual(['#inbox', '#inbox/AAA', '#inbox', '>#inbox/BBB']);
    gmails('inbox/CCC');
    gmails('inbox');
    env.go('inbox/DDD', true);
    expect(all().slice(3)).toEqual(['#inbox/BBB', '#inbox/CCC', '#inbox', '>#inbox/DDD']);
  });

  it("Gmail's own way back in the history is not the user's Back, and a way that goes on is", () => {
    const { env, arrive, press, itself, all } = browserTab();
    env.steps.hold(false);
    env.steps.hold(true);
    env.steps.hold(true);
    const walks: number[] = [];
    env.steps.onWalk((by) => void walks.push(by));
    itself(-1);
    itself(1);
    expect([walks, env.by()]).toEqual([[], 'page']);
    env.steps.onWalk((by) => void (walks.push(by), walks.length === 1 && env.steps.on(by)));
    press(-1);
    arrive();
    expect([walks, env.by(), all()]).toEqual([[-1, -1], 'user', ['>#inbox', '#inbox', '#inbox']]);
    expect(env.steps.on(-1), 'never out of the page').toBe(false);
    env.steps.on(1);
    arrive();
    expect(walks).toEqual([-1, -1, 1]);
  });

  it('are known again in the tab loaded anew, as many as are there still', () => {
    const { env } = browserTab();
    expect(env.steps.recall(['k0', 'gone'])).toEqual(['k0']);
    expect(env.held()).toBe(true);
  });
});

describe('a message is being written in a window at the corner', () => {
  // Read by Gmail in an address it is sent to, 'compose=new' asks for another one (live 2027-01-01).
  it('wherever Gmail is sent, it is not asked for a message again', () => {
    const { env, all, gmails, arrive } = browserTab();
    gmails('inbox?compose=new');
    env.go('inbox');
    expect(all().at(-1)).toBe('>#inbox?compose=new');
    env.go('inbox/p2');
    expect([all().at(-1), env.hash()]).toEqual(['>#inbox/p2', 'inbox/p2']);
    env.go('inbox/AAA', true);
    expect(all().at(-1)).toBe('>#inbox/AAA');
    // Gmail goes off by itself, by a step of its own, and is taken back over it.
    const step = env.steps.at();
    gmails('sent?compose=new');
    expect([env.takeBack('inbox/BBB', step), env.hash()]).toEqual([true, 'inbox/BBB']);
    arrive();
    expect(all().filter((s) => s.startsWith('>'))).toEqual(['>#inbox/BBB']);
  });

  it('nor by a step back to where another one was open', () => {
    const { env, all, gmails } = browserTab();
    gmails('inbox?compose=new');
    env.go('inbox/AAA', true);
    expect([env.rewind(), all().at(-1)]).toEqual([false, '>#inbox/AAA']);
  });
});
