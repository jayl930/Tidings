/**
 * The browser's Back and Forward with our screens (steps.ts): each Back shows
 * what was on show before the last thing the user went to, and none changes
 * nothing. On the whole of the new structure, with Gmail standing on the list
 * the user looks at (lib/engine/ahead.ts) and with it at its inbox.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME, INBOX, type ThreadId } from '../core/types';
import { PANEL_ID, stageOf } from '../engine/column';
import { emailIn, mainView } from '../engine/dom';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';
import { MAX_STEPS, PASS_MS, STEPS_NOTE, stepNotes } from './steps';
import { settingsKey } from './stored';

const t = (n: number): ThreadId => 'thread-f:' + n;
const [WORK, NEWS, BILLS] = ['label:Work', 'label:News', 'label:Bills'];
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(t(n), [['Work', 'News', 'Bills'][n % 3]!]));

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

function up(o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(MAILS, { home: true, page: 10, ...o });
  worlds.push(w);
  w.sched.advance(20_000);
  return w;
}

const pick = (w: AppWorld, key: string, ms = 3000): void => {
  const row = [...w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll(`[${KEY}]`)].find((r) => r.getAttribute(KEY) === key)!;
  row.dispatchEvent(new w.gmail.doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(ms);
};
const press = (w: AppWorld, key: string, ms = 3000): void => {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(ms);
};
const back = (w: AppWorld, ms = 3000): void => (w.gmail.browserBack(), w.sched.advance(ms));
const forward = (w: AppWorld, ms = 3000): void => (w.gmail.browserForward(), w.sched.advance(ms));
/** Back as far as this page goes, and what each press shows. (Never more than ten: where a step comes for each that is gone back over, there is no end to it.) */
const backAll = (w: AppWorld): string[] => {
  const seen: string[] = [];
  while (w.gmail.step > 0 && seen.length < 10) (back(w), seen.push(at(w)));
  return seen;
};
/** What is on show: the screen, the email that is up in Gmail and for us, or the view of Gmail's own. */
const at = (w: AppWorld): string => {
  const { key, open, guest } = w.app.core.view;
  if (!w.app.engine.atHome()) return w.gmail.address;
  const email = open ?? guest;
  expect(w.gmail.opened, 'the email that is up').toBe(email);
  expect(stageOf(w.gmail.doc)).toMatch(email ? /^read/ : /^list/);
  return key + (email ? ` ${email}` : '');
};

const until = (w: AppWorld, is: () => boolean): void => {
  for (let ms = 0; !is(); ms++) {
    if (ms > 20_000) throw new Error('it never came to that');
    w.sched.advance(1);
  }
};

/**
 * Emails are archived from inside until Gmail has left one by a step of its own on top of that of the email (it does half of
 * the times), and its list is in. Which. (There is more to be told Gmail then: with nothing else to do both steps are gone at once.)
 */
const leftByItsOwnStep = (w: AppWorld): ThreadId => {
  for (let n = 0; n < 7; n++) {
    press(w, 'Enter');
    const id = w.app.core.view.open!;
    press(w, 'e', 0);
    if (w.app.core.view.open !== null) press(w, 'Escape', 0);
    w.app.core.actOn([t(3)], { type: 'label', label: `X${n}`, on: true });
    until(w, () => w.gmail.step === 1 || (w.gmail.step === 3 && (w.gmail.tab.spare() || w.gmail.tab.held())));
    if (w.gmail.step === 3) {
      expect(w.gmail.history[2]).toEqual({ hash: 'inbox/' + gmailLongId(id), ours: true });
      return id;
    }
    w.sched.advance(15_000);
  }
  throw new Error('it never came to that');
};

describe.each([
  ['Gmail stands on the list ahead', undefined],
  ['Gmail stays at its inbox', false],
] as const)("the browser's Back, %s", (_, ahead) => {
  describe.each([[true], [false]])('split layout: %s', (split) => {
    const world = (): AppWorld => up({ split, ...(ahead === undefined ? {} : { ahead }) });

    it('leads back through the bundles that were clicked, one a time, and Forward through them again', () => {
      const w = world();
      expect([at(w), w.gmail.step], 'nothing done yet: Back leaves the page').toEqual([HOME, 0]);
      for (const key of [WORK, NEWS, BILLS]) pick(w, key!);
      expect(backAll(w)).toEqual([NEWS, WORK, HOME]);
      const again: string[] = [];
      while (w.gmail.step < w.gmail.history.length - 1 && again.length < 10) (forward(w), again.push(at(w)));
      expect(again).toEqual([WORK, NEWS, BILLS]);
    });

    it('has the cursor on the mail it was on', () => {
      const w = world();
      pick(w, WORK!);
      press(w, 'j');
      press(w, 'j');
      const was = w.app.core.view.cursor;
      pick(w, NEWS!);
      back(w);
      expect([at(w), w.app.core.view.cursor]).toEqual([WORK, was]);
    });

    it('leads from an email to the list it was opened from, however many were read, and from there to the screen before', () => {
      const w = world();
      pick(w, WORK!);
      press(w, 'Enter');
      const first = at(w);
      expect(first).toMatch(/^label:Work thread/);
      press(w, 'j');
      press(w, 'j');
      const third = at(w);
      expect(third).not.toBe(first);
      back(w);
      expect(at(w)).toBe(WORK);
      expect(`${WORK} ${w.app.core.view.cursor}`).toBe(third);
      forward(w);
      expect(at(w), 'Forward brings it up again').toBe(third);
      back(w);
      back(w);
      expect([at(w), w.gmail.step]).toEqual([HOME, 0]);
    });

    it('has nothing left of an email that was closed', () => {
      const w = world();
      pick(w, WORK!);
      for (let n = 0; n < 2; n++) {
        press(w, 'Enter');
        press(w, 'Escape');
      }
      expect(at(w)).toBe(WORK);
      back(w);
      expect([at(w), w.gmail.step]).toEqual([HOME, 0]);
    });

    it('leads on where it is pressed before the step of a closed email is gone', () => {
      const w = world();
      pick(w, WORK!);
      press(w, 'Enter');
      press(w, 'Escape', 0);
      back(w);
      expect([at(w), w.gmail.step]).toEqual([HOME, 0]);
    });

    // (Random use, "2826,paged".)
    it.each([
      ['its list is in', 0],
      ['it is at something else for us', 1],
      ['another bundle was clicked', 2],
    ])('never leads to an email that was archived, where Gmail has left it by a step of its own and %s', (_when, then) => {
      const w = world();
      pick(w, WORK!);
      const id = leftByItsOwnStep(w);
      if (then === 1) until(w, () => w.gmail.address.startsWith('all/'));
      if (then === 2) pick(w, NEWS!, 0);
      w.gmail.browserBack();
      for (let ms = 0; ms < 4000; ms += 10) {
        w.sched.advance(10);
        expect([w.app.core.view.open, w.app.core.view.guest, stageOf(w.gmail.doc)?.slice(0, 4)], `${ms} ms after it`).toEqual([null, null, 'list']);
      }
      expect(at(w)).toBe(then === 2 ? WORK : HOME);
      expect(w.gmail.box.get(id)!.inbox).toBe(false);
    });

    it('leads from a bundle that was clicked with an email up to the list the email was opened from', () => {
      const w = world();
      pick(w, WORK!);
      press(w, 'Enter');
      pick(w, NEWS!);
      expect(at(w)).toBe(NEWS);
      back(w);
      expect(at(w)).toBe(WORK);
    });

    it("leads to a view of Gmail's own that a bundle was clicked from, and from that to our screen", () => {
      const w = world();
      pick(w, WORK!);
      w.gmail.visit('starred');
      w.sched.advance(3000);
      expect(at(w)).toBe('starred');
      pick(w, NEWS!);
      expect(backAll(w)).toEqual(['starred', WORK, HOME]);
    });

    it('takes no notice of "View all"', () => {
      const w = up({ split, settings: { pinned: ['Work'] }, ...(ahead === undefined ? {} : { ahead }) });
      pick(w, WORK!);
      press(w, 'v');
      expect(at(w)).toBe('all:Work');
      pick(w, NEWS!);
      back(w);
      expect(at(w), 'as it was left').toBe('all:Work');
      back(w);
      expect([at(w), w.gmail.step]).toEqual([HOME, 0]);
    });

    // (Random use, "13,backs".)
    it('leads to the bundle where "View all" was on show, and its label is not pinned any more', () => {
      const w = up({ split, settings: { pinned: ['Work'] }, ...(ahead === undefined ? {} : { ahead }) });
      pick(w, WORK!);
      press(w, 'v');
      pick(w, NEWS!);
      w.kept.set(settingsKey(w.gmail.account!), { pinned: [] });
      w.sched.advance(1000);
      back(w);
      expect(at(w)).toBe(WORK);
    });

    it('does not lead to a bundle that was emptied, and the screen went on from', () => {
      const w = world();
      pick(w, WORK!);
      press(w, 'ArrowLeft');
      press(w, 'e');
      const next = at(w);
      expect(next).not.toBe(WORK);
      back(w);
      expect([at(w), w.gmail.step]).toEqual([HOME, 0]);
    });
  });
});

describe("the tab's history", () => {
  it('has no step of a bundle that was only passed by with the arrow keys', () => {
    const w = up();
    press(w, 'ArrowLeft', 300);
    for (let n = 0; n < 3; n++) press(w, 'ArrowDown', PASS_MS / 2);
    w.sched.advance(3000);
    expect(at(w)).not.toBe(HOME);
    expect(w.gmail.step).toBe(1);
    back(w);
    expect(at(w)).toBe(HOME);
  });

  it('is known again when the tab is loaded anew', () => {
    const w = up();
    pick(w, WORK!);
    pick(w, NEWS!);
    const kept = w.gmail.doc.defaultView!.sessionStorage.getItem(STEPS_NOTE)!;
    const known = stepNotes(() => ({ getItem: () => kept, setItem: () => {} })).read();
    expect(known.map(([, is]) => [is.key, is.holds])).toEqual([[HOME, true], [WORK, true], [NEWS, true]]);
  });

  it('leads to an email the user went to by its address', () => {
    const w = up({ split: true });
    pick(w, WORK!);
    w.gmail.visit('inbox/' + gmailLongId(t(23)));
    w.sched.advance(3000);
    const email = at(w);
    pick(w, BILLS!);
    back(w);
    expect(at(w)).toBe(email);
    back(w);
    expect(at(w)).toBe(WORK);
  });

  // (Random use, 17.)
  it.each([20, 3000])('one step holds the email they went to by its address and the one they opened in our list %sms later', (ms) => {
    const w = up({ split: true, ahead: false });
    pick(w, WORK!);
    w.gmail.visit('inbox/' + gmailLongId(t(21)));
    w.sched.advance(ms);
    w.app.core.open(t(6));
    w.sched.advance(4000);
    expect(at(w)).toBe(`${WORK} ${t(6)}`);
    expect(backAll(w)).toEqual([WORK, HOME]);
  });

  it('still leads to the screen before once many emails were read and closed, each with a step that is gone', () => {
    const w = up({ ahead: false });
    pick(w, WORK!);
    for (let n = 0; n <= MAX_STEPS; n++) (press(w, 'Enter', 600), press(w, 'Escape', 600));
    expect([at(w), w.gmail.step, backAll(w)]).toEqual([WORK, 1, [HOME]]);
  });

  it('forgets the oldest of very many steps', () => {
    const w = up();
    for (let n = 0; n < MAX_STEPS + 5; n++) pick(w, n % 2 ? WORK! : NEWS!, 300);
    expect(JSON.parse(w.gmail.doc.defaultView!.sessionStorage.getItem(STEPS_NOTE)!)).toHaveLength(MAX_STEPS);
  });
});

describe.each([
  ['Gmail stands on the list ahead', undefined],
  ['Gmail stays at its inbox', false],
] as const)("the browser's Back while Gmail is away from the email that is up, for a change to another one, %s", (_, ahead) => {
  /** The first email of Work is up, 3 (of a further page) is archived, and Gmail leaves the email for that. (And for a star on these.) */
  const trip = (stars: ThreadId[] = []): AppWorld => {
    const w = up({ split: true, quirks: { bySelf: 0 }, ...(ahead === undefined ? {} : { ahead }) });
    pick(w, WORK!);
    press(w, 'Enter', 5000);
    expect(at(w)).toBe(`${WORK} ${t(24)}`);
    w.app.core.actOn([t(3)], { type: 'archive' });
    if (stars.length) w.app.core.actOn(stars, { type: 'star', on: true });
    until(w, () => w.app.runner.away);
    return w;
  };
  const told = (w: AppWorld): boolean => !w.gmail.box.get(t(3))!.inbox;
  /** The other email is up in Gmail, where nobody sees it. */
  const there = (w: AppWorld): boolean => {
    const view = mainView(w.gmail.doc);
    return !!view && emailIn(view) === t(3);
  };
  const MOMENTS: [string, (w: AppWorld) => void][] = [
    ['before Gmail has left it', (w) => expect(w.gmail.opened).toBe(t(24))],
    ['on its way there', (w) => until(w, () => w.gmail.address.startsWith('all/'))],
    ['with the other one up', (w) => until(w, () => there(w))],
    ['between the press and what Gmail makes of it', (w) => {
      let pressed = false;
      w.gmail.doc.addEventListener('mouseup', (e) => void (pressed ||= !!(e.target as Element).closest('[act="7"]')), true);
      until(w, () => pressed);
      expect([there(w), w.app.core.commands.open()[0]!.state]).toEqual([true, 'sent']);
    }],
    ['once Gmail was told', (w) => until(w, () => told(w))],
    ['on its way back', (w) => {
      until(w, () => told(w) && !w.app.runner.away);
      expect(w.app.engine.showing()).toBeNull();
    }],
    ['right after it', (w) => until(w, () => told(w) && w.app.engine.showing() === t(24))],
  ];

  it.each(MOMENTS)('closes the email, for good, and leads to its list: %s', (_, comes) => {
    const w = trip();
    comes(w);
    expect([w.app.core.view.open, stageOf(w.gmail.doc)]).toEqual([t(24), 'read-split']);
    back(w, 0);
    for (let ms = 0; ms < 8000; ms += 5) {
      const { key, open, guest } = w.app.core.view;
      expect([key, open, guest, w.app.engine.atHome()], `${ms} ms after it`).toEqual([WORK, null, null, true]);
      w.sched.advance(5);
    }
    expect([at(w), w.app.core.view.cursor, told(w), w.app.core.failures()]).toEqual([WORK, t(24), true, []]);
    expect(backAll(w)).toEqual([HOME]);
  });

  it('so it does once the email is asked for again, and Gmail has not set out for it yet', () => {
    const w = trip([t(23)]);
    until(w, () => told(w) && w.app.engine.moving && w.gmail.address.startsWith('all/'));
    expect([w.app.runner.away, w.app.core.view.open]).toEqual([false, t(24)]);
    back(w, 0);
    for (let ms = 0; ms < 3000; ms += 5) {
      expect(w.app.core.view.open, `${ms} ms after it`).toBeNull();
      w.sched.advance(5);
    }
    expect(at(w)).toBe(WORK);
  });

  it('leads to the screen before where that is another: a bundle clicked meanwhile', () => {
    const w = trip();
    until(w, () => there(w));
    pick(w, NEWS!, 0);
    back(w);
    expect(at(w)).toBe(WORK);
    w.sched.advance(8000);
    expect(told(w)).toBe(true);
    expect(backAll(w)).toEqual([HOME]);
  });
});

describe('Gmail sent behind our list', () => {
  it('an email that the user opens as Gmail is at it for us has a step of its own', () => {
    const w = up({ ahead: false });
    pick(w, WORK!);
    w.app.core.actOn([t(3)], { type: 'label', label: 'X', on: true });
    until(w, () => w.gmail.address.startsWith('all/'));
    w.app.core.open(t(3));
    w.sched.advance(4000);
    expect(at(w)).toBe(`${WORK} ${t(3)}`);
    back(w);
    expect(at(w)).toBe(WORK);
    back(w);
    expect([at(w), w.gmail.step]).toEqual([HOME, 0]);
  });

  it('so has one that stays where Gmail is at it, without being asked for again', () => {
    const w = up({ ahead: false });
    pick(w, WORK!);
    w.app.core.actOn([t(3)], { type: 'star', on: true });
    until(w, () => w.gmail.address.startsWith('all/'));
    w.app.core.open(t(3));
    w.sched.advance(4000);
    expect([w.app.core.view.open, stageOf(w.gmail.doc), w.gmail.step]).toEqual([t(3), 'read', 2]);
    expect(backAll(w)).toEqual([WORK, HOME]);
  });

  it('from the step of an email that was just closed: whoever comes back to it finds our list there', () => {
    const w = up({ ahead: false });
    pick(w, WORK!);
    press(w, 'Enter');
    w.app.core.actOn([t(3)], { type: 'label', label: 'X', on: true });
    w.app.core.close();
    until(w, () => w.gmail.address.startsWith('all/'));
    w.gmail.visit('starred');
    w.sched.advance(3000);
    expect(at(w)).toBe('starred');
    back(w);
    expect(at(w)).toBe(WORK);
    back(w);
    expect([at(w), w.gmail.step]).toEqual([HOME, 0]);
  });

  // (Random use, 313, 11, 20 and 2405: Gmail goes off by itself while it is at something for us, by a step of its own. Sent
  // back over that, it had been there twice, and only the lower one of the two is our screen's.)
  it.each(['a view of Gmail\'s own', 'an email'])('nor does Back lead there where Gmail had gone off from it by a step of its own: %s after that', (what) => {
    const w = up({ ahead: false });
    pick(w, WORK!);
    w.app.core.actOn([t(3)], { type: 'label', label: 'X', on: true });
    until(w, () => w.gmail.address.startsWith('all/'));
    const there = w.gmail.address;
    for (let n = 0; n < 2; n++) {
      w.gmail.tab.go('all', true, false);
      w.sched.advance(1);
      expect([w.gmail.address, w.gmail.step], 'sent back, over the step of our screen').toEqual([there, 1]);
    }
    if (what === 'an email') w.app.core.open(t(6));
    else w.gmail.visit('starred');
    w.sched.advance(4000);
    expect(at(w)).toBe(what === 'an email' ? `${WORK} ${t(6)}` : 'starred');
    expect(backAll(w)).toEqual([WORK, HOME]);
  });

  it('an email the user went to by its address keeps its step where Gmail goes from it to one they had asked for before', () => {
    const w = up({ split: true, ahead: false });
    pick(w, WORK!);
    w.app.core.open(t(6));
    w.sched.advance(5);
    w.gmail.visit('inbox/' + gmailLongId(t(23)));
    w.sched.advance(50);
    const step = [w.gmail.address, w.gmail.step];
    w.gmail.tab.go('inbox/' + gmailLongId(t(6)), true, false);
    w.sched.advance(1);
    expect([w.gmail.address, w.gmail.step]).toEqual(step);
    w.sched.advance(4000);
    expect(at(w)).toBe(`inbox ${t(23)}`);
  });

  // (Random use, "15,backs": the click changes nothing on our screen, so nobody had looked at the tab's history since when Gmail set out.)
  describe('from Home, clicked as Gmail was at the address of an email that does not exist, for a change that waited for that', () => {
    const sentOut = (): AppWorld => {
      const w = up({ ahead: false });
      w.gmail.visit('inbox/FMfcgzNothing');
      w.sched.advance(500);
      w.app.core.actOn([t(3)], { type: 'label', label: 'X', on: true });
      w.sched.advance(500);
      expect(w.gmail.address, 'it waits').toBe('inbox/FMfcgzNothing');
      pick(w, HOME, 0);
      until(w, () => w.gmail.address.startsWith('all/'));
      return w;
    };

    it('no step comes of it', () => {
      const w = sentOut();
      expect([w.gmail.step, w.gmail.tab.held()]).toEqual([2, true]);
      w.sched.advance(15_000);
      expect([at(w), w.gmail.step, w.gmail.address]).toEqual([HOME, 2, 'inbox']);
    });

    it('and Back does not lead there from where the user goes meanwhile', () => {
      const w = sentOut();
      w.gmail.visit('starred');
      w.sched.advance(4000);
      back(w, 15_000);
      expect([at(w), w.gmail.opened, w.gmail.address]).toEqual([HOME, null, 'inbox']);
    });
  });

  /** An email of Work was left by Gmail's own "Inbox", and a bundle clicked in the same moment: the step of the email is below that of the bundle, and stays there. */
  const leftByInbox = (): AppWorld => {
    const w = up({ ahead: false });
    pick(w, WORK!);
    press(w, 'Enter');
    w.gmail.visit('inbox');
    pick(w, NEWS!);
    expect([at(w), w.gmail.step]).toEqual([NEWS, 3]);
    return w;
  };
  const errand = (w: AppWorld, n: number): void => {
    w.app.core.actOn([t(n)], { type: 'label', label: 'X', on: true });
    until(w, () => w.gmail.address.startsWith('all/'));
  };

  it('a click on Gmail\'s "Inbox" meanwhile, over the step of an email: Gmail is back at once, and does what is asked of it next', () => {
    const w = leftByInbox();
    errand(w, 3);
    w.gmail.visit('inbox');
    // (The click broke off the label Gmail was on its way for: it sets out for that once more, at once.)
    let after = 0;
    while (!w.gmail.address.startsWith('all/') && after < 1000) w.sched.advance(10), (after += 10);
    expect(after, 'it goes on').toBeLessThan(1000);
    w.app.core.actOn([t(24)], { type: 'archive' });
    for (let ms = 0; ms < 8000; ms += 20) {
      w.sched.advance(20);
      expect(w.app.engine.broken, `${ms} ms after that`).toBe(false);
    }
    expect([at(w), w.gmail.step, w.gmail.box.get(t(24))!.inbox]).toEqual([NEWS, 3, false]);
  });

  it("the browser's Back meanwhile, to a screen that is over the step of an email, goes no further than that", () => {
    const w = leftByInbox();
    pick(w, BILLS!);
    errand(w, 3);
    back(w);
    expect([at(w), w.gmail.step]).toEqual([NEWS, 3]);
    // (The email was closed: Back never leads to it, as where the bundle is clicked a moment later.)
    back(w);
    expect([at(w), w.gmail.step]).toEqual([WORK, 1]);
  });

  it('an email opened in a bundle that was clicked with another one up, before Gmail is back from that', () => {
    const w = up({ split: true });
    pick(w, WORK!);
    press(w, 'Enter');
    pick(w, NEWS!, 1);
    press(w, 'Enter', 4000);
    expect(at(w)).toMatch(/^label:News thread/);
    expect(backAll(w)).toEqual([NEWS, WORK, HOME]);
  });
});

// (Random use, "4,backs".)
it("the browser's Back closes an email that was asked for while Gmail is at something else, and has no step yet: its list stays", () => {
  const w = up({ ahead: false });
  pick(w, WORK!);
  w.app.core.actOn([t(3)], { type: 'archive' });
  until(w, () => w.gmail.address.startsWith('all/') && w.app.core.commands.open()[0]?.state === 'sent');
  const { step } = w.gmail;
  press(w, 'Enter', 0);
  expect([w.app.core.view.open, w.gmail.step], 'none for it yet').toEqual([t(24), step]);
  back(w, 0);
  for (let ms = 0; ms < 8000; ms += 5) {
    expect([w.app.core.view.key, w.app.core.view.open], `${ms} ms after it`).toEqual([WORK, null]);
    w.sched.advance(5);
  }
  expect([at(w), w.gmail.step, w.gmail.box.get(t(3))!.inbox]).toEqual([WORK, step, false]);
  expect(backAll(w)).toEqual([HOME]);
});

// (Random use, "13,backs".)
it("the browser's Back closes the email that came after one Gmail has left by itself, and leads to its list, not to the step of the one before", () => {
  const w = up({ split: true, ahead: false });
  pick(w, WORK!);
  press(w, 'Enter');
  // The user archives it with Gmail's own button. Gmail goes to its list, by a step of its own, and has not been asked for the next one yet.
  const { doc } = w.gmail;
  w.gmail.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) doc.querySelector('div.aeH [act="7"]')!.dispatchEvent(new doc.defaultView!.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
  });
  until(w, () => w.app.engine.showing() === null);
  expect([w.app.core.view.open, w.gmail.address, w.gmail.step, w.gmail.history[2]]).toEqual([t(21), 'inbox', 3, { hash: 'inbox/' + gmailLongId(t(24)), ours: true }]);
  back(w, 0);
  for (let ms = 0; ms < 8000; ms += 5) {
    expect([w.app.core.view.key, w.app.core.view.open, w.app.core.view.guest], `${ms} ms after it`).toEqual([WORK, null, null]);
    w.sched.advance(5);
  }
  expect([at(w), w.app.core.view.cursor, w.gmail.box.get(t(24))!.inbox]).toEqual([WORK, t(21), false]);
  expect(backAll(w)).toEqual([HOME]);
});

/** No email comes up, from now on. */
const noEmail = (w: AppWorld, key: string): void => {
  for (let ms = 0; ms < 4000; ms += 5) {
    const { open, guest } = w.app.core.view;
    expect([w.app.core.view.key, open, guest, w.app.engine.showing()], `${ms} ms after it`).toEqual([key, null, null, null]);
    w.sched.advance(5);
  }
};

// (Gmail's Starred, Back, and Escape before the email was up: it came up all the same, 5 of 300 walks. The core knew of none yet that it could close.)
describe.each([undefined, false] as const)('an email the user went to is still on its way as they want something else: that is what they get (Gmail ahead: %s)', (ahead) => {
  const NEWEST = 22;
  const world = (): AppWorld => {
    const w = up({ split: true, ...(ahead === undefined ? {} : { ahead }) });
    pick(w, WORK!);
    return w;
  };
  /** By its address: one of the bundle that is clicked next, and another one. */
  const byAddress = (w: AppWorld, n = NEWEST): void => {
    w.gmail.visit('inbox/' + gmailLongId(t(n)));
    w.sched.advance(20);
    expect(w.app.engine.showing(), 'on its way').toBeNull();
  };
  /** By the browser's Back, from Gmail's Starred to the step of an email that was up. */
  const byBack = (w: AppWorld): void => {
    press(w, 'Enter');
    w.gmail.visit('starred');
    w.sched.advance(3000);
    back(w, 60);
    expect([w.app.engine.showing(), w.gmail.address], 'on its way').toEqual([null, expect.stringMatching(/^inbox\/./)]);
  };

  it.each([NEWEST, 21])('a bundle is clicked after the address of %s: Back leads from the bundle to that email', (n) => {
    const w = world();
    byAddress(w, n);
    pick(w, NEWS!, 0);
    noEmail(w, NEWS!);
    expect(backAll(w)).toEqual([expect.stringMatching(` ${t(n)}$`), WORK, HOME]);
  });

  it("a bundle is clicked after the browser's Back: it has the step of the email, as with one that is up", () => {
    const w = world();
    byBack(w);
    const { step } = w.gmail;
    pick(w, NEWS!, 0);
    noEmail(w, NEWS!);
    expect(w.gmail.step, 'the step of the email').toBe(step);
    expect(backAll(w)).toEqual([WORK, HOME]);
  });

  it.each([['the address', byAddress], ["the browser's Back", byBack]] as const)('Escape after %s: our list, and nothing is left of the email', (_, goes) => {
    const w = world();
    goes(w);
    press(w, 'Escape', 0);
    noEmail(w, WORK!);
    press(w, 'Enter');
    expect(at(w), 'one that is asked for after that comes up').toMatch(/^label:Work thread/);
    press(w, 'Escape');
    expect([at(w), ...backAll(w)]).toEqual([WORK, HOME]);
  });

  it.each([
    ['go to the panel', ['ArrowLeft'], false],
    ['go through its bundles', ['ArrowUp'], true],
    ['do both', ['ArrowLeft', 'ArrowUp'], false],
  ] as const)('the keys %s', (_, keys, there) => {
    const w = world();
    if (there) press(w, 'ArrowLeft');
    byAddress(w);
    for (const key of keys) press(w, key, 0);
    const { key } = w.app.core.view;
    expect(key === WORK).toBe(!keys.includes('ArrowUp' as never));
    noEmail(w, key);
    expect(backAll(w)).toEqual(key === WORK ? [HOME] : [WORK, HOME]);
  });
});

// (Walk 131 of walkBack.test.ts. The key is about what they see, and it is their last word: Gmail's Back button is pressed for it, over the email of before.)
describe.each([undefined, false] as const)("Escape with the email of before still up on the way to a search of Gmail's: our list is there, and stays (Gmail ahead: %s)", (ahead) => {
  it.each([0, 40, 100])('%s ms after', (ms) => {
    const w = up({ split: true, ...(ahead === undefined ? {} : { ahead }) });
    pick(w, WORK!);
    press(w, 'Enter');
    w.gmail.visit('search/from%3Asomeone');
    w.sched.advance(ms);
    expect([w.app.engine.atHome(), w.gmail.onShow]).toEqual([false, 'reader']);
    press(w, 'Escape', 1000);
    noEmail(w, WORK!);
    expect(at(w)).toBe(WORK);
    expect(backAll(w).slice(-1)).toEqual([HOME]);
  });
});

// (Seen in a walk of eighty keys, walkBack.test.ts. A search takes Gmail 1.2 to 3 s. It has the list it was at for us up until then.)
describe.each([undefined, false] as const)("a bundle is clicked before a view of Gmail's own is in that they went to: it does not come up over the bundle (Gmail ahead: %s)", (ahead) => {
  it.each([0, 40, 100])('%s ms after', (ms) => {
    const w = up({ split: true, ...(ahead === undefined ? {} : { ahead }) });
    pick(w, WORK!);
    w.gmail.visit('search/from%3Asomeone');
    w.sched.advance(ms);
    pick(w, NEWS!, 0);
    noEmail(w, NEWS!);
    expect(at(w)).toBe(NEWS);
    expect(backAll(w)).toEqual(['search/from%3Asomeone', WORK, HOME]);
  });
});

// (Walk 109. The next email was asked for as they went, and Gmail never set out for it: its step had the address of the one
// before still, and was known for that of the next.)
it.each([true, false])("the browser's Back leads to no email that was archived where the user left the next one before Gmail was at it, split layout: %s", (split) => {
  const w = up({ split });
  pick(w, WORK!);
  press(w, 'Enter');
  const id = w.app.core.view.open!;
  press(w, 'e', 0);
  if (!split) press(w, 'Enter', 0);
  expect(w.app.core.view.open, 'the next one').not.toBeOneOf([id, null]);
  w.gmail.visit('starred');
  w.sched.advance(3000);
  // (Gmail leaves the archived email for its list by itself, whatever the user has gone to meanwhile.)
  expect([at(w), w.gmail.history[2]!.hash]).toEqual([WORK, 'inbox/' + gmailLongId(id)]);
  expect(backAll(w)).toEqual(['starred', WORK, HOME]);
});

// (Walk 45. Gmail has our list on show until its own view is in, and Enter opens an email there. While something else waits for
// Gmail nobody asks it for that email, so nobody says either that it cannot be shown: the core holds it for the one that is up.)
it.each([
  ['a bundle', NEWS!],
  ['the bundle they came from', WORK!],
  ['Home', HOME],
])("an email is opened before a view of Gmail's own is in that they went to, and never comes up. It has no step either once they click %s", (_, key) => {
  const w = up({ split: true });
  pick(w, WORK!);
  press(w, 'e', 0);
  w.gmail.visit('search/from%3Asomeone');
  w.sched.advance(20);
  press(w, 'Enter');
  expect([at(w), w.app.core.view.open], 'asked for, and not to be seen').toEqual(['search/from%3Asomeone', expect.any(String)]);
  pick(w, key, 0);
  noEmail(w, key);
  expect(backAll(w)).toEqual(['search/from%3Asomeone', WORK, HOME]);
});

// (Random use, "21,backs": a click on a bundle did this too, until that had Gmail turn back. A key that is held down has been heard by then.)
describe.each([
  ['one of the bundle', 22, NEWS!],
  ['another one', 21, INBOX],
] as const)('an email they went to by its address comes up over a bundle that a key held down in the panel came to: %s', (_, n, over) => {
  it.each([undefined, false] as const)('the bundle keeps its step (Gmail ahead: %s)', (ahead) => {
    const w = up({ split: true, ...(ahead === undefined ? {} : { ahead }) });
    pick(w, WORK!);
    press(w, 'ArrowLeft');
    w.gmail.visit('inbox/' + gmailLongId(t(n)));
    w.sched.advance(20);
    expect(w.app.engine.showing(), 'on its way').toBeNull();
    const { doc } = w.gmail;
    for (let i = 0; i < 9 && w.app.core.view.key !== NEWS; i++) {
      const key = i ? 'ArrowDown' : 'Home';
      doc.body.dispatchEvent(new doc.defaultView!.KeyboardEvent('keydown', { key, code: key, repeat: true, bubbles: true, cancelable: true }) as unknown as Event);
    }
    expect(w.app.core.view.key).toBe(NEWS);
    w.sched.advance(3000);
    expect(at(w)).toBe(`${over} ${t(n)}`);
    press(w, 'j');
    expect(at(w), 'the next one').not.toBe(`${over} ${t(n)}`);
    expect(backAll(w), 'from the bundle to what they were at before').toEqual([NEWS, expect.stringMatching(` ${t(n)}$`), WORK, HOME]);
  });
});

/**
 * Gmail leaves an email by itself for its list where it is archived or marked as unread, and as the user presses its own Back
 * button. Half of the times it goes back in the tab's history for it, and the others by a step of its own, on top of that of
 * the email. Each time was two steps more in the split layout, and Back led through all that had been archived. In one column
 * it led from the list to the email that had just been archived.
 */
describe.each([true, false])('an email Gmail has left by itself has no step any more, Gmail standing ahead: %s', (ahead) => {
  /** Each of these does it to the email that is up. */
  const ways: [string, (w: AppWorld) => void][] = [
    ['e', (w) => press(w, 'e')],
    ['e z z after e, with j before', (w) => (press(w, 'j', 150), press(w, 'e', 150), press(w, 'e', 150), press(w, 'z', 400), press(w, 'z', 15_000))],
    ["Gmail's own Back button", (w) => (w.gmail.back(), w.sched.advance(3000))],
  ];
  it.each(ways.flatMap(([what, does]) => [true, false].map((split) => [what, split ? 'the split layout' : 'one column', split, does] as const)))('%s, in %s', (_, _where, split, does) => {
    const w = up({ split, ...(ahead ? {} : { ahead }) });
    pick(w, WORK!);
    // (So often that it is both: by a step of its own, and without.)
    for (let n = 1; n <= 6; n++) {
      if (w.app.core.view.open === null) press(w, 'Enter');
      does(w);
      expect(w.gmail.step, `after ${n}`).toBe(w.app.core.view.open === null ? 1 : 2);
    }
    if (w.app.core.view.open !== null) (back(w), expect(at(w)).toBe(WORK));
    expect(backAll(w)).toEqual([HOME]);
  });
});

// (In a real browser: emails archived in one column as fast as this lay one on top of the other, and one of the Backs did nothing.)
it('an email opened before the step of the one Gmail has left by itself is gone comes in place of that', () => {
  for (const ms of [250, 450, 700]) {
    const w = up();
    pick(w, WORK!);
    for (let n = 1; n <= 6; n++) {
      press(w, 'Enter', 600);
      press(w, 'e', ms);
      const emails = w.gmail.history.slice(0, w.gmail.step + 1).map((h) => /^inbox\/[^p]/.test(h.hash));
      expect(emails.some((is, i) => is && emails[i - 1]), `${ms} ms, after ${n}: one on top of another`).toBe(false);
    }
    // (Until all of it is told Gmail: it can be sent out from there once more.)
    w.sched.advance(30_000);
    expect([at(w), w.gmail.step, backAll(w)], `${ms} ms`).toEqual([WORK, 1, [HOME]]);
  }
});

// (Seen in a walk of eighty keys, walkBack.test.ts: an email was left for a search, and archived from its list later. Back brought it up.)
describe.each([true, false])('an email that was left for a view of Gmail\'s own, and archived from its list since, split layout: %s', (split) => {
  const archived = (): AppWorld => {
    const w = up({ split });
    pick(w, WORK!);
    press(w, 'Enter');
    expect(at(w)).toBe(`${WORK} ${t(24)}`);
    w.gmail.visit('starred');
    w.sched.advance(3000);
    pick(w, WORK!);
    press(w, 'Home');
    w.app.core.actOn([t(24)], { type: 'archive' });
    w.sched.advance(15_000);
    expect(w.gmail.box.get(t(24))!.inbox).toBe(false);
    return w;
  };

  it("the browser's Back goes on to the list it was opened from", () => {
    const w = archived();
    expect(backAll(w)).toEqual(['starred', WORK, HOME]);
  });

  it('so it does where the email was closed before it was in, and they went on before Gmail was told', () => {
    const w = up({ split });
    pick(w, WORK!);
    press(w, 'Enter', 40);
    press(w, 'Escape', 0);
    expect(w.gmail.address, 'not told yet').toBe('inbox/' + gmailLongId(t(24)));
    w.gmail.visit('starred');
    w.sched.advance(3000);
    pick(w, WORK!);
    press(w, 'Home');
    w.app.core.actOn([t(24)], { type: 'archive' });
    w.sched.advance(15_000);
    expect(backAll(w)).toEqual(['starred', WORK, HOME]);
  });

  it('so it does in a tab that was loaded anew', () => {
    const w = archived();
    const known = stepNotes(() => w.gmail.doc.defaultView!.sessionStorage).read();
    expect(known.filter(([, is]) => is.mail).map(([, is]) => is.cursor)).toEqual([t(24)]);
  });

  it('it leads to the email where that was brought back', () => {
    const w = archived();
    press(w, 'z', 15_000);
    expect(w.gmail.box.get(t(24))!.inbox).toBe(true);
    expect(backAll(w)).toEqual(['starred', `${WORK} ${t(24)}`, WORK, HOME]);
  });
});

describe('what is written down of the steps', () => {
  it('is not gone by where it is none of ours, and storage may be blocked', () => {
    for (const words of ['', '{}', '[1,["a"],["a",2],["a",""]]', 'x']) expect(stepNotes(() => ({ getItem: () => words, setItem: () => {} })).read()).toEqual([]);
    const blocked = stepNotes(() => {
      throw new Error('blocked');
    });
    expect(blocked.read()).toEqual([]);
    expect(() => blocked.keep([['a', { key: INBOX, cursor: null, holds: true }]])).not.toThrow();
  });
});
