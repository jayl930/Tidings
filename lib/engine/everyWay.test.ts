/**
 * One rule for every way Gmail can come to a list of its own that nobody asked
 * for (strays.ts): it is not on show for longer than it rests there (REST_MS),
 * and Escape leads to our list from it. Whatever the user and the engine were
 * at when Gmail went, and whoever expected it to go. (Found by the hurried user
 * of e2e/v2-hammer.mjs: Gmail was to leave an email it had been told to
 * archive, the user had gone on to another one by then, and its list of all
 * mail stood there for 35s and more. Escape did nothing.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mouseDown, type } from '../fakepage/userHand';
import { letGo, num, t, watchedTab } from '../fakepage/watchedTab';
import { Answers } from './answers';
import { STAGE } from './column';
import { mainView } from './dom';
import { REST_MS } from './strays';
import { longId } from './token';

afterEach(letGo);

type Tab = ReturnType<typeof watchedTab>;
const stage = (s: Tab): string | null => s.doc.documentElement.getAttribute(STAGE);
/** Mail of a further page that is changed by its id is being changed there. */
const away = (s: Tab): boolean => s.gmail.address.startsWith('all/');

/** What the user is at, and Gmail with them, as it goes. */
const AT: Record<string, (s: Tab) => void> = {
  'our list': () => {},
  'an email': (s) => (s.key('Enter'), s.pass(3000)),
  'an email that is on its way': (s) => s.sentTo(4),
  'the next email, on its way': (s) => (s.key('Enter'), s.pass(3000), s.key('j'), s.pass(20)),
  'an email that is archived': (s) => (s.key('Enter'), s.pass(3000), s.key('e'), s.pass(20)),
  'an email that is made unread': (s) => (s.key('Enter'), s.pass(3000), s.key('U'), s.pass(20)),
  'mail changed by its id': (s) => (s.key('e'), s.until(() => away(s)), s.pass(20)),
  'mail that has just been changed by its id': (s) => (s.key('e'), s.until(() => !s.gmail.box.get(t(4))!.inbox), s.pass(10)),
  'an email asked for right behind that change': (s) => (s.key('e'), s.until(() => !s.gmail.box.get(t(4))!.inbox), s.key('Enter'), s.pass(5)),
  'an email asked for a little later': (s) => (s.key('e'), s.until(() => !s.gmail.box.get(t(4))!.inbox), s.pass(120), s.key('Enter'), s.pass(60)),
  'an email that is up right after that change': (s) => (s.key('e'), s.until(() => !s.gmail.box.get(t(4))!.inbox), s.key('Enter'), s.until(() => stage(s) === 'read-split'), s.pass(20)),
  'an email that was closed': (s) => (s.key('Enter'), s.pass(3000), s.key('Escape'), s.pass(20)),
};

/** The user's hand on something of Gmail's page that does not lead to its lists, as an email is up. */
const HANDS: Record<string, (s: Tab) => void> = {
  'Escape in what is written under an email': (s) => written(s, 'Escape'),
  'words written there': (s) => written(s, 'g', 't', 'Enter', 'a'),
  'a click there': (s) => mouseDown(box(s)),
  'a click on the star in the head of the email': (s) => mouseDown(mainView(s.doc)!.querySelector('.T-KT')!),
  'a click on the subject, where there is nothing to press': (s) => mouseDown(mainView(s.doc)!.querySelector('h2.hP')!),
  "a click on something of Gmail's toolbar": (s) => mouseDown(s.doc.querySelector('.aeH')!),
  "a click on Gmail's Inbox": (s) => mouseDown(s.doc.querySelector('.aeN a[href$="#inbox"]')!),
  "a menu of Gmail's that a key of ours opens": (s) => (s.key('v'), s.pass(300), s.key('Escape')),
  "one of Gmail's keys": (s) => type(s.doc.querySelector('.aeH')!, 'x'),
};
const box = (s: Tab): Element => mainView(s.doc)!.querySelector('.box') ?? mainView(s.doc)!.appendChild(Object.assign(s.doc.createElement('div'), { className: 'box', innerHTML: '<div contenteditable="true"></div>' })).firstElementChild!;
const written = (s: Tab, ...keys: string[]): void => type(box(s), ...keys);

/** Gmail goes to that list by itself, and it is on show for no longer than `most`, or until the user presses Escape. */
function strays(s: Tab, to: string, push: boolean, how: 'nothing' | 'Escape', most: number, where: string): void {
  s.gmail.tab.go(to, push, false);
  let [since, longest] = [s.w.sched.now, 0];
  if (how === 'Escape') {
    s.pass(600);
    if (stage(s) !== 'native') return;
    s.key('Escape');
    s.pass(500);
    return expect(stage(s), where).toMatch(/^list/);
  }
  s.pass(9_000, () => {
    if (stage(s) !== 'native') since = s.w.sched.now;
    longest = Math.max(longest, s.w.sched.now - since);
  });
  expect(longest, where).toBeLessThan(most + 100);
  expect(stage(s), `${where}, ${num(s.core.view.open)}, ${s.gmail.address}`).not.toBe('native');
}

describe('a list of Gmail\'s that nobody asked for, whatever goes on as it comes', () => {
  it.each(Object.keys(AT).flatMap((at) => ['all', 'sent'].map((to) => [at, to] as const)))('%s, and Gmail goes to #%s', (at, to) => {
    for (const seed of [1, 2])
      for (const how of ['nothing', 'Escape'] as const)
        for (const after of [0, 400]) {
          const s = watchedTab(seed, 0);
          s.gone = true;
          s.to(4);
          AT[at]!(s);
          s.pass(after);
          // (Gmail is to leave that very email then, so it is let go.)
          strays(s, to, seed % 2 > 0, how, at === 'an email that is archived' ? REST_MS : 0, `seed ${seed}, ${after}ms, ${how}`);
        }
  }, 60_000);

  // (A key or a click may lead to the list of a label: that is let come up for longer. Words written under an email lead to none of those either.)
  it.each(Object.keys(HANDS).flatMap((hand) => ['all', 'sent', ...(hand === 'words written there' ? ['label/Work'] : [])].map((to) => [hand, to] as const)))('%s, and Gmail goes to #%s a moment later', (hand, to) => {
    for (const how of ['nothing', 'Escape'] as const)
      for (const after of [100, 1000, 4000]) {
        const s = watchedTab(1, 0);
        s.gone = true;
        s.w.app.engine.keysOff = () => false;
        s.key('Enter');
        s.pass(3000);
        HANDS[hand]!(s);
        s.pass(after);
        // (After a hand on what may have led there it is let come up. What is written leads nowhere.)
        strays(s, to, true, how, /written|there/.test(hand) ? 0 : REST_MS, `${after}ms, ${how}`);
      }
  }, 60_000);
});

describe('an email Gmail is to leave for what it was told', () => {
  it('is that one, and no other the user has gone on to by then', () => {
    const answers = new Answers({ env: { hash: () => 'inbox/x', now: () => 0, after: () => () => {} } } as never);
    expect(answers.isParting()).toBe(false);
    answers.part(t(4), {} as never);
    expect([null, longId(t(4)), longId(t(3))].map((from) => answers.isParting(from))).toEqual([true, true, false]);
  });
});
