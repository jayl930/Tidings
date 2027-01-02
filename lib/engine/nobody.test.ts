/**
 * Gmail goes to a list of its own that nobody asked for (strays.ts): on the
 * whole app, looked at every ms. It is sent back in the same look, and nobody
 * sees that list. Where the user went there themselves, by whatever way, it is
 * theirs. And the tab never stays at what nobody asked for.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { gmailLongId } from '../fakepage/page';
import { mouseDown, type } from '../fakepage/userHand';
import { letGo, num, t, watchedTab } from '../fakepage/watchedTab';
import { LONG_MS } from '../app/longRest';
import { appWorld, gmailRests } from '../fakepage/world';
import { mail } from '../sim/world';
import { STAGE } from './column';
import { mainView } from './dom';
import { STILL_ID } from './emailStill';
import { NOT_DONE } from '../screen/nobodys';
import { PICKER_ID } from '../screen/picker';
import { PAUSE_MS } from '../screen/replyKeys';
import { LIST_MS, REST_MS, TRIES, UNKNOWN_MS } from './strays';

const SEEDS = [1, 2, 3, 4];
const LISTS = ['all', 'inbox', 'sent'];
afterEach(letGo);

type Tab = ReturnType<typeof watchedTab>;
const stage = (s: Tab): string | null => s.doc.documentElement.getAttribute(STAGE);
/** Gmail goes there with nobody asking. */
const wanders = (s: Tab, to: string, push = true): void => s.gmail.tab.go(to, push, false);
/** Gmail's own keys are turned on, as they have to be for one of them to lead anywhere. (The page made for tests has them off to begin with.) */
const keysOn = (s: Tab): void => void (s.w.app.engine.keysOff = () => false);
/** The email that is open is what the reader has, or its picture stands over it. */
const holds = (s: Tab, n: number): boolean => stage(s) === 'read-split' && (s.up() === String(n) || !!s.doc.getElementById(STILL_ID));

/** 4 and 3 are archived, and Gmail is on its way to one of them once more. (It may go there right from the other, which is up until this one is.) */
const again = (s: Tab): boolean => [4, 3].every((n) => !s.gmail.box.get(t(n))!.inbox) && [4, 3].some((n) => s.at(n, 'all') && s.up() !== String(n));

/** An email of the second page is open and has been up for a while. */
function reading(seed: number, n = 9, page = 9): Tab {
  const s = watchedTab(seed, 0, { page });
  s.to(n);
  s.key('Enter');
  s.until(() => num(s.w.app.engine.showing()) === String(n));
  s.pass(4000);
  s.seen();
  return s;
}

describe('a list nobody asked for', () => {
  it.each(LISTS)("Gmail goes to '#%s' with an email up beside our list: the email stays in every look, and Gmail is back at it", (to) => {
    for (const seed of SEEDS) {
      const s = reading(seed);
      for (const push of [true, false]) {
        wanders(s, to, push);
        // (Its address is heard of in the same step.)
        s.pass(3000, () => expect(holds(s, 9), `seed ${seed}`).toBe(true));
        expect([s.at(9), num(s.core.view.open), s.seen()], `seed ${seed}`).toEqual([true, '9', { saw: '9', had: '9', native: false }]);
      }
    }
  });

  it('Gmail goes there time and again, more than a second apart: that is not insisting, and it is back at the email each time', () => {
    const s = reading(1);
    for (let n = 0; n < 2 * TRIES; n++) {
      wanders(s, n % 2 ? 'inbox' : 'all');
      s.pass(1300);
      expect([s.at(9), stage(s), s.seen().had], `time ${n}`).toEqual([true, 'read-split', '9']);
    }
  });

  it.each(LISTS.filter((l) => l !== 'inbox'))("Gmail goes to '#%s' with our list on show: that stays", (to) => {
    for (const seed of SEEDS) {
      const s = watchedTab(seed, 0, { page: 9 });
      s.seen();
      wanders(s, to, seed % 2 > 0);
      s.pass(3000);
      expect([s.gmail.address, s.gmail.onShow, s.seen().native, s.core.view.guest], `seed ${seed}`).toEqual(['inbox', 'home', false, null]);
      s.key('Enter');
      s.pass(2500);
      expect([s.seen().saw, s.at(9)]).toEqual(['9', true]);
    }
  });

  it('Gmail goes there while the email that was asked for is on its way: that comes up', () => {
    for (const seed of SEEDS)
      for (const [n, under] of [[9, 'inbox'], [4, 'inbox']] as const)
        for (const after of [0, 20, 90, 250]) {
          const s = watchedTab(seed, 0);
          s.to(n);
          s.seen();
          s.key('Enter');
          s.until(() => s.at(n, under));
          s.pass(after);
          if (s.up() !== '-') continue;
          wanders(s, 'all');
          s.pass(4000);
          expect([s.seen(), num(s.core.view.open), s.at(n, under)], `seed ${seed}, ${n}, after ${after}`).toEqual([{ saw: String(n), had: String(n), native: false }, String(n), true]);
        }
  }, 30_000);

  it('Gmail leaves on its way to the mail a trip is for, or as it is just back from it: the change is made, and the email that was up is up', () => {
    for (const seed of SEEDS)
      for (const when of ['on the way', 'back'] as const) {
        const s = watchedTab(seed, 0);
        s.to(4);
        s.key('e');
        s.pass(100);
        s.key('e');
        s.pass(100);
        s.key('Enter');
        s.until(() => stage(s) === 'read-split');
        s.until(() => s.gmail.address.startsWith('all/'));
        if (when === 'back') s.until(() => s.at(2));
        s.seen();
        wanders(s, 'all', seed % 2 > 0);
        s.pass(15_000, () => expect(holds(s, 2), `seed ${seed}, ${when}`).toBe(true));
        expect([s.at(2), num(s.core.view.open), s.seen().native, s.gmail.box.get(t(4))!.inbox, s.gmail.box.get(t(3))!.inbox, s.core.commands.open().length], `seed ${seed}, ${when}`).toEqual([true, '2', false, false, false, 0]);
      }
  }, 30_000);

  it('Gmail leaves on its way to mail that is to be unread again, and that comes up twice for it: it is unread in the end, and the user is at the email they opened', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 8, 9, 12]) {
      const s = watchedTab(seed, 1);
      s.to(4);
      s.seen();
      s.key('e');
      s.pass(246);
      s.key('e');
      s.pass(340);
      s.key('Enter');
      s.until(() => again(s));
      s.pass(100);
      wanders(s, 'all');
      s.pass(15_000);
      expect([s.seen().saw, s.at(2), num(s.core.view.open)], `seed ${seed}`).toEqual(['2', true, '2']);
      // (It can come up once more after it was made unread. No trip is made for that alone before a long rest: "Mail nobody has seen", lib/core/runner.ts.)
      s.pass(LONG_MS);
      expect([s.seen().saw, s.at(2), num(s.core.view.open), ...[4, 3].map((n) => s.unread(n))], `seed ${seed}, rested`).toEqual(['2', true, '2', [true, true], [true, true]]);
    }
  }, 30_000);

  it('Gmail goes to two lists right after one another on its way to mail that is to be unread again: that trip goes on, and it is made unread on it', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = watchedTab(seed, 1);
      s.to(4);
      s.key('e');
      s.pass(246);
      s.key('e');
      s.pass(340);
      s.key('Enter');
      s.until(() => again(s));
      const to = s.gmail.address;
      const n = s.at(4, 'all') ? 4 : 3;
      s.pass(20);
      s.gone = true;
      wanders(s, 'sent');
      s.pass(10);
      wanders(s, 'all');
      s.until(() => s.gmail.address === to);
      s.until(() => s.gmail.address !== to || s.gmail.box.get(t(n))!.unread);
      expect(s.gmail.box.get(t(n))!.unread, `seed ${seed}`).toBe(true);
    }
  }, 30_000);

  it('Gmail wanders off to all its mail time and again on its way to mail that is to be unread again, each time later than it leaves one it does not know: that is the answer only the fourth time, and as nobody has read that mail it is asked for once more after that', () => {
    let through = 0;
    for (let seed = 1; seed <= 30 && through < 3; seed++) {
      const s = watchedTab(seed, 0);
      s.to(4);
      s.key('e');
      s.pass(246);
      s.key('e');
      s.pass(340);
      s.key('Enter');
      s.until(() => again(s));
      const to = s.gmail.address;
      const n = s.at(4, 'all') ? 4 : 3;
      let times = 0;
      for (; times < TRIES; times++) {
        s.pass(UNKNOWN_MS + 20);
        if (s.up() === String(n) || s.gmail.address !== to) break;
        wanders(s, 'all');
        s.pass(1);
        // (The answer: the change was refused, and is begun a second time. Sent there right from the other one, Gmail goes back to its list before that.)
        const last = times + 1 === TRIES;
        const at = s.gmail.address === to || (last && s.gmail.address.startsWith('inbox'));
        expect([at, s.core.commands.open().find((c) => c.state === 'running')?.tries], `seed ${seed}, time ${times + 1}, ${s.gmail.address}`).toEqual([true, last ? 2 : 1]);
      }
      if (times >= 2) through++;
      s.pass(20_000);
      expect([s.seen().saw, s.unread(n), s.unread(7 - n)], `seed ${seed}, ${times} times`).toEqual(['2', [true, true], [true, true]]);
    }
    expect(through).toBe(3);
  }, 60_000);

  it.each([
    ["the browser's Back", (s: Tab) => s.gmail.browserBack(), 'inbox'],
    ['a click on it in the menu', (s: Tab) => s.gmail.visit('sent'), 'sent'],
    ['a press on something else of Gmail\'s, and Gmail takes its time', (s: Tab) => (mouseDown(s.doc.querySelector('.aeH')!), s.pass(LIST_MS - 200), wanders(s, 'label/Work')), 'label/Work'],
    ["Gmail's own keys for it", (s: Tab) => (keysOn(s), s.key('g', 't'), wanders(s, 'sent')), 'sent'],
    ["Gmail's own keys for all of its mail", (s: Tab) => (keysOn(s), s.key('g', 'a'), wanders(s, 'all')), 'all'],
    ['words typed in the search box', (s: Tab) => (type(s.doc.querySelector('input[name="q"]')!, 'Enter'), wanders(s, 'search/x')), 'search/x'],
    ['a link in our own panel', (s: Tab) => s.w.app.engine.env.go('user', 'starred', true, true), 'starred'],
  ])('%s: that is the user, and Gmail stays where they went', (_, goes, to) => {
    for (const seed of SEEDS) {
      const s = reading(seed);
      s.gone = true;
      goes(s);
      s.pass(REST_MS + 3000);
      expect([s.gmail.address, num(s.core.view.open), stage(s) === 'native'], `seed ${seed}`).toEqual([to, '-', to !== 'inbox']);
    }
  });

  it.each([
    ["its own keys for a place", (s: Tab) => (keysOn(s), s.key('g', 't'), wanders(s, 'sent')), 'sent'],
    ['words typed in its search box', (s: Tab) => (type(s.doc.querySelector('input[name="q"]')!, 'Enter'), wanders(s, 'search/x')), 'search/x'],
  ])('%s, which Gmail may keep to itself: that is the user all the same', (_, goes, to) => {
    const s = reading(1);
    s.doc.body.addEventListener('keydown', (e) => e.stopPropagation());
    s.gone = true;
    goes(s);
    s.pass(REST_MS + 3000);
    expect([s.gmail.address, stage(s)]).toEqual([to, 'native']);
  });

  it('a press in the text of an email, on what is ours, or long before, is no sign of that', () => {
    // (For a list Gmail has a place in its menu for less is a sign than for any other: `OWN`.)
    for (const [how, to] of ['text', 'ours', 'long'].flatMap((how) => [[how, 'all'], [how, 'label/Work']] as const)) {
      const s = reading(1);
      if (how === 'text') mouseDown(mainView(s.doc)!.querySelector('.a3s')!);
      if (how === 'ours') mouseDown(s.doc.querySelector('#tidings-list')!.appendChild(s.doc.createElement('a')));
      if (how === 'long') {
        mouseDown(s.doc.querySelector('.aeH')!);
        s.pass(LIST_MS + 50);
      }
      s.seen();
      wanders(s, to);
      s.pass(3000);
      expect([s.at(9), s.seen().native], `${how}, ${to}`).toEqual([true, false]);
    }
  });
});

describe('and neither is it theirs', () => {
  /** The user is at our list, and Gmail goes to its list of all mail by itself: ours stays, and Gmail is back at the inbox. */
  const stays = (s: Tab, how: string): void => {
    for (const to of ['all', 'label/Work']) {
      s.seen();
      wanders(s, to);
      s.pass(1000);
      expect([s.gmail.address, stage(s), s.seen().native], `${how}, ${to}`).toEqual(['inbox', 'list', false]);
    }
  };

  it("for a letter that Gmail does nothing at, with its keys turned off", () => {
    for (const keys of [['g', 't'], ['g'], ['x']]) {
      const s = watchedTab(1, 0, { page: 9 });
      s.w.app.engine.keysOff = () => true;
      type(s.doc.querySelector('.aeH')!, ...keys);
      s.pass(1500);
      stays(s, keys.join(' '));
    }
  });

  it('for a word typed in a box of ours', () => {
    const s = watchedTab(1, 0, { page: 9 });
    s.key('l');
    s.pass(300);
    const box = s.doc.getElementById(PICKER_ID)!.shadowRoot!.querySelector('input')!;
    type(box, 'a', 'Escape');
    s.pass(1000);
    stays(s, 'the label picker');
    // (Enter in a box for one line is what leads somewhere in Gmail's. A box of ours keeps its keys to itself.)
    const own = s.doc.querySelector('#tidings-list')!.appendChild(s.doc.createElement('input'));
    own.addEventListener('keydown', (e) => e.stopPropagation());
    type(own, 'a', 'Enter');
    s.pass(1000);
    stays(s, 'a box in our list');
  });

  it('for what they did with Gmail before they had us take it to its inbox', () => {
    const s = watchedTab(1, 0, { page: 9 });
    s.gone = true;
    s.gmail.visit('sent');
    s.pass(1500);
    mouseDown(s.doc.querySelector('.aeH')!);
    s.pass(300);
    s.w.app.engine.goHome();
    s.pass(1000);
    s.gone = false;
    stays(s, 'a click on Home');
  });
});

describe('what the user did just before leads to no list of Gmail\'s own', () => {
  /** Something of Gmail's in the page, to be pressed. */
  const put = (s: Tab, html: string): Element => {
    const box = s.doc.createElement('div');
    box.innerHTML = html;
    return s.doc.body.appendChild(box).querySelector('*:not(:has(*))')!;
  };
  it.each([
    // (The browser test it was found by: Enter with the email up, Escape 2.6 s later, and Gmail off to its All Mail.)
    ['Enter with an email up', (s: Tab) => (keysOn(s), type(mainView(s.doc)!, 'Enter'))],
    ['a letter with an email up', (s: Tab) => (keysOn(s), type(mainView(s.doc)!, 'n', 'p', 'o'))],
    ['a button of Gmail\'s', (s: Tab) => mouseDown(put(s, '<div role="button">x</div>'))],
    ['"Reply" under an email', (s: Tab) => mouseDown(put(s, '<span role="link">Reply</span>'))],
    ['the Undo in its notice', (s: Tab) => mouseDown(put(s, '<div class="b8"><span id="link_undo" role="link">Undo</span></div>'))],
    // (Clicked 73 ms before Gmail went to its Sent.)
    ['a link to another place', (s: Tab) => mouseDown(put(s, '<a href="#inbox">Inbox</a>'))],
    ['the line of such a link in its menu', (s: Tab) => mouseDown(put(s, '<div class="aeN"><div class="TO"><a href="#inbox">Inbox</a><b>3</b></div></div>').parentElement!)],
  ])('%s: Gmail goes there by itself, and is sent back in the same look', (how, does) => {
    for (const to of ['all', 'sent']) {
      const s = reading(1);
      does(s);
      s.pass(100);
      s.key('Escape');
      s.pass(1500);
      s.seen();
      wanders(s, to);
      s.pass(3000);
      expect([s.gmail.address, stage(s), s.seen().native], `${how}, ${to}`).toEqual(['inbox', 'list', false]);
    }
  });

  it.each([
    ['a link to it', '<a href="#sent">Sent</a>'],
    ['the word in its notice, which does not say where it leads', '<div class="b8"><span role="link">View</span></div>'],
    ['a link with no address', '<a>View</a>'],
  ])('%s does', (_, html) => {
    const s = watchedTab(1, 0, { page: 9 });
    s.gone = true;
    mouseDown(put(s, html));
    s.pass(300);
    wanders(s, 'sent');
    s.pass(1000);
    expect([s.gmail.address, stage(s)]).toEqual(['sent', 'native']);
  });
});

describe('that list, on show for a moment though Gmail was sent back from it', () => {
  it('is not taken for the inbox: none of its mail comes into our list', () => {
    let shown = 0;
    for (const seed of SEEDS) {
      const s = watchedTab(seed, 0, { page: 9, quirks: { lateAll: 1 } });
      s.key('e');
      // (Longer than anything that follows from a trip of ours is waited for.)
      s.pass(8000);
      const [left] = [...s.gmail.box.values()].filter((f) => !f.inbox);
      expect(left, `seed ${seed}`).toBeDefined();
      wanders(s, 'all', seed % 2 > 0);
      s.pass(3000, () => {
        if (s.gmail.onShow === 'other') shown++;
        expect(s.core.rows('inbox').includes(left!.id), `seed ${seed}`).toBe(false);
      });
      expect(s.core.rows('inbox').length, `seed ${seed}`).toBe(8);
    }
    expect(shown).toBeGreaterThan(0);
  });
});

describe('never stuck', () => {
  /** Gmail goes there again and again, until it is let. */
  const insists = (s: Tab): void => {
    s.gone = true;
    for (let n = 0; n <= TRIES; n++) {
      wanders(s, 'all');
      s.pass(60);
    }
  };

  it('Gmail insists on a list: after a few seconds with no hand of theirs the user is at our list again, and what waited is told', () => {
    for (const seed of SEEDS) {
      const s = reading(seed);
      insists(s);
      s.pass(1500);
      expect([s.gmail.address, stage(s)], `seed ${seed}`).toEqual(['all', 'native']);
      s.pass(REST_MS + 2000);
      expect([s.gmail.address, stage(s)], `seed ${seed}`).toEqual(['inbox', 'list']);
      // (Nobody's hand took it home: where Gmail goes right after is nobody's either.)
      wanders(s, 'all');
      s.pass(1000);
      expect([s.gmail.address, stage(s)], `seed ${seed}`).toEqual(['inbox', 'list']);
      s.key('e');
      s.pass(3000);
      expect([s.core.commands.open().length, [...s.gmail.box.values()].filter((f) => !f.inbox).length], `seed ${seed}`).toEqual([0, 1]);
    }
  });

  it('a hand of theirs on it meanwhile, and it stays that much longer; Escape leads to our list at once', () => {
    const s = reading(1);
    insists(s);
    s.pass(REST_MS - 500);
    mouseDown(s.doc.querySelector('.aeH')!);
    s.pass(REST_MS - 100);
    expect([s.gmail.address, stage(s)]).toEqual(['all', 'native']);
    s.key('Escape');
    s.pass(500);
    expect([s.gmail.address, stage(s)]).toEqual(['inbox', 'list']);
  });

  const box = (s: Tab): string => JSON.stringify([...s.gmail.box.values()].map((f) => [f.id, f.inbox, f.starred, f.unread]));
  /** The keys that came as far as Gmail. */
  const heard = (s: Tab): string[] => {
    const keys: string[] = [];
    s.doc.body.addEventListener('keydown', (e) => keys.push(e.key));
    return keys;
  };
  const says = (s: Tab): string | undefined => s.doc.body.textContent?.includes(NOT_DONE) ? NOT_DONE : undefined;

  it.each(['e', 's', '#', 'z', 'l'])('%s pressed there may be meant for our list: Gmail does not get it, nothing is changed, the user is told, and our list is back', (key) => {
    const s = reading(1);
    keysOn(s);
    insists(s);
    s.pass(500);
    expect([s.gmail.address, stage(s)]).toEqual(['all', 'native']);
    const [was, keys] = [box(s), heard(s)];
    s.key(key);
    s.pass(500);
    expect([s.gmail.address, stage(s), box(s), keys, says(s)]).toEqual(['inbox', 'list', was, [], NOT_DONE]);
    // (And the next one is our list's again. Behind l, whose picker did not open, only after a pause: until then it is of the name of a label, replyKeys.ts.)
    if (key === 'l') s.pass(PAUSE_MS);
    s.key('s');
    s.pass(2000);
    expect(box(s)).not.toBe(was);
  });

  it('a key that changes nothing is Gmail\'s there, and so is each once the user has pressed the mouse on that list: they see it', () => {
    const s = reading(1);
    keysOn(s);
    insists(s);
    s.pass(500);
    const keys = heard(s);
    s.key('j');
    expect([keys, stage(s)]).toEqual([['j'], 'native']);
    mouseDown(s.doc.querySelector('.aeH')!);
    s.pass(100);
    s.key('s');
    s.pass(100);
    expect([s.gmail.address, keys, stage(s), says(s)]).toEqual(['all', ['j', 's'], 'native', undefined]);
  });

  it('an archived email that only a change was asked for comes up long after, as a view of its own: Escape leads to our list, and so does a while with nothing touched', () => {
    for (const how of ['Escape', 'nothing']) {
      const s = watchedTab(1, 0);
      s.to(4);
      s.key('e');
      s.until(() => !s.gmail.box.get(t(4))!.inbox);
      s.pass(14_000);
      expect(gmailRests(s.w)).toBe(true);
      s.seen();
      s.gone = true;
      s.gmail.tab.go('all/' + gmailLongId(t(4)), true, false);
      s.until(() => stage(s) === 'native');
      s.pass(200);
      if (how === 'Escape') s.key('Escape');
      s.pass(how === 'Escape' ? 600 : REST_MS + 1000);
      expect([gmailRests(s.w), stage(s), s.core.view.guest], how).toEqual([true, 'list', null]);
    }
  });

  it('however often Gmail goes off by itself, the user is never left there for longer, and sees no email but theirs', () => {
    // (3 and 7: an email comes up twice, the second time once it was told to be unread, or long after. 5: Gmail is gone in
    // the moment it is to be told of that; 29: twice in a row. 8: it is gone before it was told of the user's own change.)
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 29]) {
      const s = watchedTab(seed, 1, { quirks: { wanders: 1 } });
      s.to(4);
      s.gone = true;
      const from = s.w.sched.now;
      let [since, longest] = [from, 0];
      const each = (): void => {
        if (stage(s) !== 'native') since = s.w.sched.now;
        longest = Math.max(longest, s.w.sched.now - since);
      };
      s.key('e');
      s.pass(246, each);
      s.key('e');
      s.pass(340, each);
      s.key('Enter');
      s.pass(45_000, each);
      expect(longest, `seed ${seed}`).toBeLessThan(REST_MS + 100);
      expect(s.seen().saw, `seed ${seed}`).toBe('2');
      // What they did is done, and mail nobody has read is unread.
      expect([4, 3].map((n) => [s.gmail.box.get(t(n))!.inbox, ...s.unread(n)]), `seed ${seed}`).toEqual([[false, true, true], [false, true, true]]);
    }
  }, 60_000);

  it('a tab opened on an email, left for Home before that is up: it comes up all the same, and nobody sees it', () => {
    let late = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = appWorld([3, 2, 1].map((n) => mail(t(n))), { split: true, seed, at: 'inbox/' + gmailLongId(t(2)), quirks: { bySelf: 0, comesLate: 1 } });
      w.sched.advance(200);
      if (w.gmail.onShow === null) {
        w.app.engine.goHome(true);
        // (It is made unread again where it is known to have been: not when our list has not been read yet.)
        let [came, known] = [false, false];
        for (let ms = 0; ms < 12_000; ms += 4) {
          const knew = !!w.app.core.mail.believed(t(2))?.unread;
          w.sched.advance(4);
          if (!came && w.gmail.visited === t(2)) [came, known] = [true, knew];
          expect(w.app.engine.showing(), `seed ${seed}, after ${ms}ms`).toBe(null);
        }
        if (came) late++;
        expect([w.gmail.address, w.app.core.view.open, w.gmail.doc.documentElement.getAttribute(STAGE)?.startsWith('list')], `seed ${seed}`).toEqual(['inbox', null, true]);
        if (known || !came) expect(w.gmail.box.get(t(2))!.unread, `seed ${seed}`).toBe(true);
      }
      w.dispose();
    }
    expect(late).toBeGreaterThan(0);
  }, 60_000);

  it('a tab opened on an email, and Gmail writes the address of its inbox and that of the email again as it starts: the email is up', () => {
    for (const seed of SEEDS) {
      const at = 'inbox/' + gmailLongId(t(2));
      const w = appWorld([3, 2, 1].map((n) => mail(t(n))), { split: true, seed, at, quirks: { bySelf: 0 } });
      w.sched.advance(100);
      w.gmail.tab.go('inbox', false, false);
      w.sched.advance(10);
      w.gmail.tab.go(at, false, false);
      w.sched.advance(10_000);
      expect([w.gmail.address, w.app.engine.showing()], `seed ${seed}`).toEqual([at, t(2)]);
      w.dispose();
    }
  });

  it('what the user went to themselves is theirs for as long as they like', () => {
    const s = watchedTab(1, 0);
    s.gmail.visit('sent');
    s.pass(4 * REST_MS);
    s.key('Escape');
    s.pass(500);
    expect([s.gmail.address, stage(s)]).toEqual(['sent', 'native']);
  });

  it.each([
    ["Gmail's own menu", (s: Tab) => s.gmail.visit('starred')],
    ['ours', (s: Tab) => s.w.app.engine.env.go('user', 'starred', true, true)],
  ])('a view the user went to by %s: where Gmail goes on to from there by itself, it is let go', (_, goes) => {
    const s = watchedTab(1, 0);
    goes(s);
    s.pass(LIST_MS + 1000);
    wanders(s, 'sent');
    s.pass(3000);
    expect([s.gmail.address, stage(s)]).toEqual(['sent', 'native']);
  });
});
