/**
 * An email Gmail was sent on from before it had it up comes up all the same,
 * with its address over the later one (strays.ts): on the whole app, looked at
 * every ms. Nobody sees it, nothing is told of it, and Gmail is at the email
 * the user asked for, or at its list.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { gmailLongId } from '../fakepage/page';
import { letGo, num, t, watchedTab as tab } from '../fakepage/watchedTab';
import { appWorld, gmailRests } from '../fakepage/world';
import { REST_MS } from '../screen/stay';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { BEHIND, setStage, STAGE } from './column';
import { emailIn, mainView, undoLink } from './dom';
import { STILL_ID } from './emailStill';
import { GO_MS, LATE_MS, REST_MS as LEFT_MS, TRIES } from './strays';

const SEEDS = Array.from({ length: 8 }, (_, i) => i + 1);

afterEach(letGo);

describe('an email Gmail was sent on from before it was up', () => {
  it('for a star on a further page, the next one asked for right behind it: that one comes up, the other never shows, and the star is on', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed);
      s.to(4);
      s.key('s');
      s.until(() => s.at(4, 'all'));
      s.pass(40);
      if (s.up() === '4') continue;
      s.key('j', 'Enter');
      s.pass(1);
      expect(s.at(3), `seed ${seed}`).toBe(true);
      s.seen();
      // From the moment the other one is up Gmail is on its way again: in the same look.
      s.until(() => s.up() !== '-');
      if (s.up() === '4') {
        late++;
        expect([s.at(3), s.doc.documentElement.hasAttribute(BEHIND)], `seed ${seed}`).toEqual([true, true]);
      }
      // The user waits for the email no longer than Gmail takes to load it.
      expect(s.until(() => s.doc.documentElement.getAttribute(STAGE) === 'read-split'), `seed ${seed}`).toBeLessThan(1650);
      s.pass(8000);
      expect(s.seen(), `seed ${seed}`).toMatchObject({ saw: '3', native: false });
      expect([num(s.core.view.open), s.at(3), s.gmail.box.get(t(4))!.starred, s.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`).filter((d) => d !== 'read 4')], `seed ${seed}`).toEqual(['3', true, true, ['star 4']]);
      // Gmail had it up, and nobody read it.
      expect(s.unread(4), `seed ${seed}`).toEqual([true, true]);
    }
    expect(late).toBeGreaterThan(2);
  }, 30_000);

  it('and that next one, asked for twice by then, comes up a second time in the middle of the trip for the star: Gmail goes on with the trip', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed);
      s.to(4);
      s.key('s');
      s.until(() => s.at(4, 'all'));
      s.pass(40);
      s.key('j', 'Enter');
      let was = false;
      s.until(() => ((was ||= s.up() === '4'), s.up() === '3'));
      s.until(() => s.at(4, 'all'));
      if (!was) continue;
      late++;
      // (With the email up in the same moment, or its address alone.)
      s.gmail.tab.go('inbox/' + gmailLongId(t(3)), seed % 2 === 0, false);
      s.pass(2);
      expect(s.at(4, 'all'), `seed ${seed}`).toBe(true);
      s.pass(12_000);
      expect([num(s.core.view.open), num(s.w.app.engine.showing()), s.at(3), s.gmail.box.get(t(4))!.starred, s.seen().native], `seed ${seed}`).toEqual(['3', '3', true, true, false]);
    }
    expect(late).toBeGreaterThan(2);
  }, 30_000);

  it('gone on from by j, email after email: only the one the user stays on comes to be seen, and the others are unread', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9, prefs: { autoRead: false } as never });
      s.key('Enter');
      s.until(() => num(s.w.app.engine.showing()) === '9');
      s.pass(4000);
      s.seen();
      s.key('j');
      s.pass(30);
      s.key('j');
      s.pass(30);
      s.key('j');
      s.pass(6000);
      const { saw, had, native } = s.seen();
      if (/[87]/.test(had)) late++;
      expect([saw.replace('9 ', ''), native, num(s.core.view.open)], `seed ${seed}`).toEqual(['6', false, '6']);
      // Gmail had one of the others up, and has that as read. Our list has it as unread all the while, and Gmail is told so
      // once the email they read is closed: they are not taken from that for mail they only passed by.
      s.pass(10_000, () => {
        expect([s.at(6), num(s.w.app.engine.showing()), !!s.doc.getElementById(STILL_ID)], `seed ${seed}`).toEqual([true, '6', false]);
        expect([8, 7].map((n) => s.core.facts(t(n))!.unread), `seed ${seed}`).toEqual([true, true]);
      });
      expect(s.seen().native, `seed ${seed}`).toBe(false);
      s.key('Escape');
      s.pass(6000);
      expect([s.unread(8), s.unread(7), s.unread(6)], `seed ${seed}`).toEqual([[true, true], [true, true], [false, false]]);
    }
    expect(late).toBeGreaterThan(2);
  });

  it('one the user went to by its address, and one asked for by a key before it was up: that one comes up and stays, and the other never shows', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9 });
      s.key('Enter');
      s.until(() => num(s.w.app.engine.showing()) === '9');
      s.pass(4000);
      s.gmail.visit('inbox/' + gmailLongId(t(5)));
      s.pass(30);
      s.seen();
      s.key('j');
      s.pass(8000);
      const { saw, had, native } = s.seen();
      if (had.includes('5')) late++;
      expect([saw.replace('9 ', ''), native, num(s.core.view.open), s.at(8)], `seed ${seed}`).toEqual(['8', false, '8', true]);
      s.key('Escape');
      s.pass(6000);
      expect(s.unread(5), `seed ${seed}`).toEqual([true, true]);
    }
    expect(late).toBeGreaterThan(2);
  });

  it('e, e on mails of the second page and Enter on the one below, at every pace: that one alone comes up, and the two are archived and unread', () => {
    // (Live round 23: the second e 246 to 332ms after the first, Enter 76 to 91ms after Gmail had been sent to one of the two.)
    const gaps = [246, 282, 332];
    for (let enter = 80; enter <= 400; enter += 10) {
      const s = tab(1 + (enter % 30) / 10);
      const at = `Enter ${enter}ms after the second e`;
      s.to(4);
      s.seen();
      s.key('e');
      s.pass(gaps[(enter / 10) % 3]!);
      s.key('e');
      s.pass(enter);
      s.key('Enter');
      // (What waits is told once that email was up for REST_MS, one after the other.)
      s.pass(8000 + REST_MS, () => {
        // (In the place beside our list there is that email, or a picture of it.)
        if (s.doc.documentElement.getAttribute(STAGE) === 'read-split' && !s.doc.getElementById(STILL_ID)) expect(s.up(), at).toBe('2');
      });
      const { saw, native } = s.seen();
      expect([saw, native, num(s.core.view.open), s.at(2)], at).toEqual(['2', false, '2', true]);
      expect([4, 3].map((n) => [s.gmail.box.get(t(n))!.inbox, ...s.unread(n)]), at).toEqual([[false, true, true], [false, true, true]]);
    }
  }, 60_000);

  it("left by the browser's Back before it was up: our list stays, and Gmail goes back to its own", () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9 });
      s.sentTo(9);
      s.gmail.browserBack();
      s.seen();
      s.pass(4000);
      expect(s.seen(), `seed ${seed}`).toEqual({ saw: '', had: '9', native: false });
      expect([s.gmail.address, s.gmail.onShow, num(s.core.view.open), num(s.core.view.guest), s.unread(9)], `seed ${seed}`).toEqual(['inbox', 'home', '-', '-', [true, true]]);
      // What is asked for next comes as ever, also that very email.
      s.key('Enter');
      s.pass(2500);
      expect([s.seen().saw, s.at(9)], `seed ${seed}`).toEqual(['9', true]);
    }
  });

  it("left for a view of Gmail's own: that one stays, and the email does not show in the moment it is up", () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9 });
      s.sentTo(9);
      s.gmail.visit('sent');
      s.pass(4000, () => {
        if (s.up() === '9') expect(s.doc.documentElement.getAttribute(STAGE), `seed ${seed}`).not.toBe('native');
      });
      expect([s.seen().saw, s.gmail.address, s.doc.documentElement.getAttribute(STAGE)], `seed ${seed}`).toEqual(['', 'sent', 'native']);
    }
  });

  it('a user in a hurry, over two pages: no email is seen but one they asked for, and Gmail is where they are in the end', () => {
    // (70 and 106 were found by a change that is given up for the email the user asks for. That has a scene of its own now, below: what is archived waits for the email.)
    for (const seed of [1, 2, 3, 4, 70, 106]) {
      const s = tab(seed, 0.6);
      const rand = rng(seed);
      const asked = new Set<string>();
      for (let n = 0; n < 40; n++) {
        const k = ['j', 'j', 'k', 's', 'Enter', 'Escape', 'j', 's', 'e', 'z'][Math.floor(rand() * 10)]!;
        s.key(k);
        const step = (): void => void (s.core.view.open !== null && asked.add(num(s.core.view.open)));
        step();
        s.pass(Math.floor(rand() ** 2 * 400), step);
        const { saw, native } = s.seen();
        expect([saw.split(' ').filter((x) => x && !asked.has(x)), native, s.core.view.guest], `seed ${seed}, key ${n} ${k}`).toEqual([[], false, null]);
      }
      const { open } = s.core.view;
      // (All that waited is told in one go, behind a picture of the email that is up.)
      const there = (): boolean => num(s.w.app.engine.showing()) === num(open) && (open === null ? gmailRests(s.w) : s.at(Number(num(open))) || s.at(Number(num(open)), 'all'));
      let rests = 0;
      for (let n = 0; n < 40 && rests < 2; n++) {
        s.pass(2000);
        rests = there() ? rests + 1 : 0;
      }
      expect([rests, num(s.w.app.engine.showing()), open === null || s.gmail.address.includes(gmailLongId(open))], `seed ${seed}`).toEqual([2, num(open), true]);
      const { saw, native } = s.seen();
      expect([saw.split(' ').filter((x) => x && !asked.has(x)), native], `seed ${seed}`).toEqual([[], false]);
    }
  }, 30_000);

  it('two emails are deleted from inside, one right after the other, with Gmail on its way out of the one before for the first of them: the next one comes up, and both are gone', () => {
    // (Gmail takes so long to its list that the first is given up for the email the user has asked for by then. The second is asked for next.)
    for (const seed of SEEDS.slice(0, 4)) {
      const s = tab(seed, 0, { page: 9 });
      s.to(7);
      s.key('Enter');
      s.pass(4000);
      s.gmail.slower(3);
      for (const k of ['j', 'd', 'd']) (s.key(k), s.pass(20));
      expect([s.up(), num(s.core.view.open)], `seed ${seed}`).toEqual(['7', '4']);
      s.pass(20_000, () => expect(num(s.core.view.open), `seed ${seed}`).toBe('4'));
      expect([num(s.w.app.engine.showing()), s.at(4), s.gmail.box.get(t(6))!.trash, s.gmail.box.get(t(5))!.trash, s.core.view.guest], `seed ${seed}`).toEqual(['4', true, true, true, null]);
    }
  }, 30_000);

  it('the user goes to that very email by a click of their own, or by the browser: it is theirs, and shows', () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 0, { page: 9 });
      s.sentTo(9);
      s.gmail.browserBack();
      s.pass(1500);
      // (A link to it in Gmail's own page.)
      const link = s.doc.createElement('a');
      mainView(s.doc)!.append(link);
      link.dispatchEvent(new (s.doc.defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true }) as unknown as Event);
      s.gmail.visit('inbox/' + gmailLongId(t(9)));
      s.seen();
      s.pass(5000);
      expect([s.seen().saw, s.at(9)], `seed ${seed}, a click`).toEqual(['9', true]);

      const b = tab(seed, 0, { page: 9 });
      b.sentTo(9);
      b.gmail.visit('sent');
      b.pass(1000);
      b.gmail.browserBack();
      b.seen();
      b.pass(5000);
      expect([b.seen().saw, b.at(9)], `seed ${seed}, Back`).toEqual(['9', true]);
    }
  });

  it('a click long before, or on what is ours, is no sign of that', () => {
    for (const [on, wait] of [['a', GO_MS + 10], ['#tidings-list a', 0], ['span', 0]] as const) {
      const s = tab(1, 0, { page: 9 });
      s.sentTo(9);
      s.gmail.browserBack();
      s.pass(1500);
      const [of, tag] = on.startsWith('#') ? [s.doc.querySelector('#tidings-list')!, 'a'] : [mainView(s.doc)!, on];
      const el = of.appendChild(s.doc.createElement(tag));
      el.dispatchEvent(new (s.doc.defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true }) as unknown as Event);
      s.pass(wait);
      s.seen();
      s.gmail.tab.go('inbox/' + gmailLongId(t(9)), true, false);
      s.pass(3000);
      expect([s.seen().saw, s.gmail.address], on).toEqual(['', 'inbox']);
    }
  });

  it("nor is a press on the Undo in Gmail's notice: that leads to no email, and the one that was given up is seen by nobody and stays unread", () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 0, { page: 9 });
      s.key('e');
      s.until(() => !!undoLink(s.doc));
      s.until(() => num(s.core.view.cursor) === '8' && gmailRests(s.w));
      s.sentTo(8);
      s.gmail.browserBack();
      s.pass(200);
      expect(s.seen().had, `seed ${seed}`).toBe('');
      const undo = undoLink(s.doc)!;
      s.gmail.byUser(() => ['mousedown', 'mouseup', 'click'].forEach((type) => undo.dispatchEvent(new (s.doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event)));
      expect(s.gmail.box.get(t(9))!.inbox, `seed ${seed}`).toBe(true);
      s.pass(300);
      s.seen();
      s.gmail.tab.go('inbox/' + gmailLongId(t(8)), true, false);
      s.pass(6000);
      expect([s.seen().saw, s.gmail.address, s.unread(8)], `seed ${seed}`).toEqual(['', 'inbox', [true, true]]);
    }
  });

  it('so does the one a tab was opened on, where the user goes to the inbox before it is there', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const w = appWorld([mail(t(2)), mail(t(1))], { split: true, seed, at: 'inbox/' + gmailLongId(t(1)), quirks: { bySelf: 0, comesLate: 1 } });
      w.sched.advance(200);
      w.gmail.visit('inbox');
      let had = false;
      for (let ms = 0; ms < 5000; ms += 5) {
        w.sched.advance(5);
        const view = mainView(w.gmail.doc);
        had ||= !!view && emailIn(view) === t(1);
        expect([w.app.core.view.open, w.app.engine.showing()], `seed ${seed}, at ${ms}`).toEqual([null, null]);
      }
      expect([w.gmail.address, w.gmail.doc.documentElement.getAttribute(STAGE)], `seed ${seed}`).toEqual(['inbox', 'list']);
      if (had) late++;
      w.dispose();
    }
    expect(late).toBeGreaterThan(0);
  });

  it('one given up before it was up, asked for again, read and left: it comes up a second time, and nobody sees it', () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 0);
      s.to(4);
      s.sentTo(4);
      s.key('j');
      s.until(() => s.at(3));
      s.pass(20);
      s.key('k');
      s.until(() => num(s.w.app.engine.showing()) === '4');
      s.pass(4000);
      s.key('Escape');
      s.pass(1500);
      s.seen();
      s.gmail.tab.go('inbox/' + gmailLongId(t(4)), true, false);
      s.pass(3000);
      expect([s.seen(), gmailRests(s.w)], `seed ${seed}`).toEqual([{ saw: '', had: '', native: false }, true]);
    }
  });

  it('long after nobody holds that against it, and where Gmail insists on it, it is let have its way', () => {
    const s = tab(1, 0, { page: 9 });
    s.sentTo(9);
    s.gmail.browserBack();
    s.pass(LATE_MS + 100);
    s.gmail.tab.go('inbox/' + gmailLongId(t(9)), true, false);
    s.until(() => num(s.w.app.engine.showing()) === '9');

    for (const under of ['inbox/', 'all/']) {
      const i = tab(1, 0, { page: 9 });
      i.sentTo(9);
      i.gmail.browserBack();
      i.pass(500);
      for (let n = 0; n < TRIES; n++) {
        i.gmail.tab.go(under + gmailLongId(t(9)), true, false);
        i.pass(60);
        expect([i.gmail.address, i.seen().saw], `${under}, time ${n + 1}`).toEqual(['inbox', '']);
      }
      i.gmail.tab.go(under + gmailLongId(t(9)), true, false);
      i.until(() => num(i.w.app.engine.showing()) === '9');
      i.pass(50);
      expect(i.doc.documentElement.getAttribute(STAGE)).toBe('read-split');
      // It stands beside our list, so there is nothing to put right: the page is left alone until something happens there.
      i.w.sched.advance(10_000);
      let looks = 0;
      const { hash } = i.gmail.env;
      i.gmail.env.hash = () => (looks++, hash());
      i.w.sched.advance(60_000);
      i.gmail.env.hash = hash;
      expect([looks, i.doc.documentElement.getAttribute(STAGE)], under).toEqual([0, 'read-split']);
      // And one Escape leads to our list, not to one of Gmail's.
      i.key('Escape');
      i.seen();
      i.pass(3000);
      expect([i.gmail.address, i.gmail.onShow, i.seen()], under).toEqual(['inbox', 'home', { saw: '', had: '9', native: false }]);
    }
  });

  it('let have its way beside our list, and our screen gives way to it long after: Gmail is brought home at once, or once the user has not touched it for a while', () => {
    for (const touched of [false, true]) {
      const s = tab(1, 0, { page: 9 });
      s.sentTo(9);
      s.gmail.browserBack();
      s.pass(500);
      for (let n = 0; n <= TRIES; n++) (s.gmail.tab.go('all/' + gmailLongId(t(9)), true, false), s.pass(60));
      s.w.sched.advance(20_000);
      const root = s.doc.documentElement;
      expect([s.at(9, 'all'), root.getAttribute(STAGE)]).toEqual([true, 'read-split']);
      if (touched) mainView(s.doc)!.dispatchEvent(new (s.doc.defaultView!.MouseEvent)('mousedown', { bubbles: true }) as unknown as Event);
      setStage(s.doc, 'native');
      s.gmail['tell'](root, STAGE, 'read-split');
      s.w.sched.advance(50);
      expect(s.gmail.address === 'inbox', `touched: ${touched}`).toBe(!touched);
      // (Any look lays the screen out anew: it is to give way still.)
      setStage(s.doc, 'native');
      s.w.sched.advance(LEFT_MS);
      expect(s.gmail.address, `touched: ${touched}`).toBe('inbox');
    }
  });
});
