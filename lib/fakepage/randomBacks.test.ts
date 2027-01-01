/**
 * What random use takes for right, and for wrong, once the browser's Back was
 * pressed (randomBacks.ts): the screen it leads to is the one the email was
 * opened from, or the one the user went to the email's address from.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME, INBOX, type ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { gmailLongId } from './page';
import { pressBack } from './randomBacks';
import type { TestPage } from './testPage';
import { pageStarted, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const WORK = 'label:Work';

let w: PageWorld;
let page: TestPage;
afterEach(() => w.dispose());

/** The user is on the list of Work, and has been asked whether they press Back. */
function onWork(): void {
  w = pageStarted([4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : [])), { screen: true, split: true, standsAhead: false });
  page = w.gmail as TestPage;
  w.core.show(WORK, 'list');
  w.sched.advance(3000);
  expect(pressBack(w, () => 1), 'not this time').toBeUndefined();
}
const press = (): string | undefined => pressBack(w, () => 0);
/** Back, and then our screen is another one than it is to be. */
function leadsTo(key: string): void {
  const back = page.browserBack.bind(page);
  page.browserBack = () => (back(), w.core.show(key));
}

const UP: [string, () => void][] = [
  ['an email opened in our list', () => {
    w.core.open(t(3));
    w.sched.advance(3000);
    expect([w.core.view.key, w.core.view.open]).toEqual([WORK, t(3)]);
  }],
  ['one they went to by its address, which is up over the whole inbox', () => {
    page.visit('inbox/' + gmailLongId(t(2)));
    w.sched.advance(3000);
    expect([w.core.view.key, w.core.view.open]).toEqual([INBOX, t(2)]);
  }],
  // (Seed 5, ",calm,backs".)
  ['the next one after that, with Gmail at its list for a moment on its way there', () => {
    page.visit('inbox/' + gmailLongId(t(2)));
    w.sched.advance(3000);
    w.core.open(t(1));
    w.core.view.key = INBOX;
    page.tab.go('inbox', false, true);
    expect(page.address).toBe('inbox');
  }],
  ["one asked for with a view of Gmail's own on show", () => {
    page.visit('sent');
    w.sched.advance(3000);
    Object.assign(w.core.view, { key: INBOX, open: t(2) });
    expect(w.engine.atHome()).toBe(false);
  }],
];

describe.each(UP)("the browser's Back from %s", (_, comes) => {
  it('leads to the list of before, and that is right', () => {
    onWork();
    comes();
    expect(press()).toMatch(/, to label:Work$/);
    expect(w.core.view.key).toBe(WORK);
  });

  it.each([HOME, INBOX])('is wrong where it leads to %s', (key) => {
    onWork();
    comes();
    leadsTo(key);
    expect(press).toThrow(`it was opened from label:Work, and our screen is on ${key}`);
  });
});

// (Seed 2888: the user pins another label, goes to Gmail's Drafts, and Back.)
describe("the browser's Back to where all mail of a label was on show, from an email asked for with Gmail's Sent on show", () => {
  const comes = (pinned: string[]): void => {
    w = pageStarted([4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : ['News'])), { screen: true, split: true, standsAhead: false });
    page = w.gmail as TestPage;
    w.set({ pinned: ['Work'] });
    w.core.show(WORK, 'list');
    w.sched.advance(3000);
    expect([w.core.viewAll(), w.core.view.key]).toEqual([true, 'all:Work']);
    w.sched.advance(3000);
    expect(pressBack(w, () => 1), 'not this time').toBeUndefined();
    page.visit('sent');
    w.sched.advance(3000);
    w.set({ pinned });
    w.core.show('label:News', 'list');
    w.core.open(t(2));
  };

  it.each([
    ['that', ['Work', 'News'], 'all:Work'],
    ['its bundle', ['News'], WORK],
  ] as const)('leads to %s, and that is right: pinned are %s', (_, pinned, to) => {
    comes([...pinned]);
    expect(press()).toMatch(/, to .*Work$/);
    expect(w.core.view.key).toBe(to);
  });

  it('leads to that, and to nothing else, where the label is still pinned', () => {
    comes(['Work', 'News']);
    leadsTo(WORK);
    expect(press).toThrow('it was opened from all:Work, and our screen is on label:Work');
  });

  it('leads to its bundle, and to nothing else, where the label is not', () => {
    comes(['News']);
    leadsTo('all:Work');
    expect(press).toThrow('it was opened from label:Work, and our screen is on all:Work');
  });
});

// (Seed 3, ",paged,backs".)
describe("the browser's Back out of Gmail's Starred to the email they went there from, with our screen on another list since", () => {
  const comes = (): void => {
    onWork();
    page.visit('inbox/' + gmailLongId(t(2)));
    w.sched.advance(3000);
    expect([w.core.view.key, w.core.view.open, pressBack(w, () => 1)]).toEqual([INBOX, t(2), undefined]);
    page.visit('starred');
    w.sched.advance(3000);
    w.core.view.key = WORK;
    w.core.open(t(3));
  };

  it('leads to the list that email was up over, and that is right', () => {
    comes();
    expect(press()).toMatch(/, to inbox$/);
  });

  it('and is wrong where it leads to the one our screen is on', () => {
    comes();
    leadsTo(WORK);
    expect(press).toThrow('it was opened from inbox, and our screen is on label:Work');
  });
});

// (Seed 52, ",paged,backs", and 65: it was asked for with a view of Gmail's own on show.)
it('an email that was never up can be what Back leads to', () => {
  onWork();
  w.core.open(t(3));
  w.sched.advance(100);
  page.visit('sent');
  w.sched.advance(3000);
  expect([w.engine.atHome(), w.core.view.open, w.runner.showing()]).toEqual([false, t(3), null]);
  expect(press()).toMatch(/, to label:Work$/);
  w.sched.advance(3000);
  expect([w.core.view.open, w.runner.showing()]).toEqual([t(3), t(3)]);
  page.browserBack = () => {};
  expect(press, 'it is up now').toThrow('the email is still up');
});

it('is wrong where the email is still up', () => {
  onWork();
  UP[0]![1]();
  page.browserBack = () => {};
  expect(press).toThrow('the email is still up');
});
