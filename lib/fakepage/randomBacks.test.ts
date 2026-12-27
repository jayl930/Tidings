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

it('is wrong where the email is still up', () => {
  onWork();
  UP[0]![1]();
  page.browserBack = () => {};
  expect(press).toThrow('the email is still up');
});
