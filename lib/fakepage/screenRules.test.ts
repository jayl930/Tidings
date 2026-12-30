/**
 * The rules of random use (screenRules.ts) looked at themselves, where one of
 * them says more than that two things are the same: what it lets pass, and
 * that it still sees what it is there for.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PANEL } from '../core/panel';
import { HOME, INBOX, labelView, type ThreadId } from '../core/types';
import { HOST_ID, PANEL_ID } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { LOOK_MS } from '../engine/gmailPort';
import { HUSHED } from '../engine/notice';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';
import { gmailLongId } from './page';
import { screenAtRest, screenRules, screenSight } from './screenRules';
import { pageStarted, pageWorld, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
let w: PageWorld;
afterEach(() => w.dispose());

describe("the chip that says which of Gmail's tabs mail is in", () => {
  /** 3 is in Primary, 2 in Social. */
  const tabs = (): void => {
    w = pageStarted([mail(t(3), ['A']), mail(t(2), ['A'])], { screen: true, divided: 'tabs', categories: { [t(2)]: 'Social' } });
    w.core.show(INBOX);
    w.sched.advance(1000);
  };
  const row = (n: number): HTMLElement => w.gmail.doc.querySelector<HTMLElement>(`#${HOST_ID} [${ROW}="${t(n)}"]`)!;
  const chips = (n: number): (string | null)[] => [...row(n).querySelectorAll('.at')].map((c) => c.getAttribute('title'));
  const rules = (): void => (screenRules(w), screenAtRest(w));

  it('is on our row as on that of Gmail, and the rules want it there', () => {
    tabs();
    expect([chips(3), chips(2)]).toEqual([['A'], ['Social', 'A']]);
    expect(rules).not.toThrow();
    row(2).querySelector('.at[title="Social"]')!.parentElement!.remove();
    expect(rules).toThrow(`${t(2)} shows the tab "", and Gmail has it in "Social"`);
  });

  it('stands before the labels', () => {
    tabs();
    const chip = row(2).querySelector('.at[title="Social"]')!.parentElement!;
    chip.parentElement!.append(chip);
    expect(rules).toThrow(`${t(2)} shows its tab in the wrong place: [A, Social]`);
  });

  it("may be the one before, for mail that was moved to another tab, until all is read again. One it never was in it cannot say", () => {
    tabs();
    screenRules(w);
    w.gmail.category.set(t(2), 'Updates');
    expect(() => screenRules(w)).not.toThrow();
    expect(() => screenAtRest(w)).toThrow(`${t(2)} shows the tab "Social", and Gmail has it in "Updates"`);
    row(2).querySelector('.at[title="Social"]')!.setAttribute('title', 'Forums');
    expect(() => screenRules(w)).toThrow(`${t(2)} shows the tab "Forums", and Gmail has it in "Social" or "Updates"`);
  });

  it('is on no row of an inbox without tabs', () => {
    w = pageStarted([mail(t(3), ['A'])], { screen: true });
    w.core.show(INBOX);
    w.sched.advance(1000);
    expect(rules).not.toThrow();
    row(3).querySelector('.at')!.setAttribute('title', 'Social');
    expect(rules).toThrow(t(3));
  });
});

describe('our list', () => {
  it("may hold no view, window, menu, list of choices or notice: what the page is asked for those passes it over", () => {
    w = pageStarted([mail(t(3), ['A']), mail(t(2), ['A'])], { screen: true });
    w.core.show(INBOX);
    w.sched.advance(1000);
    const list = w.gmail.doc.getElementById(HOST_ID)!;
    expect(() => screenSight(w)).not.toThrow();
    for (const [name, value, said] of [
      ['role', 'main', 'main'],
      ['role', 'dialog', 'dialog'],
      ['role', 'alertdialog', 'alertdialog'],
      ['role', 'menu', 'menu'],
      ['role', 'listbox', 'listbox'],
      ['aria-modal', 'true', 'x'],
      ['class', 'wa', 'wa'],
      ['class', 'b8 UC', 'b8 UC'],
    ] as const) {
      const stray = w.gmail.doc.createElement('div');
      stray.className = 'x';
      stray.setAttribute(name, value);
      list.querySelector('tbody')!.lastElementChild!.append(stray);
      expect(() => screenSight(w)).toThrow(`our list has a ${said} in it, where nothing that is asked of the page finds it`);
      stray.remove();
      expect(() => screenSight(w)).not.toThrow();
    }
  });
});

describe('the rows of our list', () => {
  it('are all of the bundle but for an email of a further page the user went to by its address: that one gets its row with its page', () => {
    w = pageWorld([5, 4, 3, 2, 1].map((n) => mail(t(n))), { screen: true, split: true, page: 2 });
    w.core.show(INBOX);
    const there = (): (string | null)[] => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => r.getAttribute(ROW));
    while (!there().length) w.sched.advance(10);
    // (The reading of the further pages is cut short by it.)
    w.gmail.visit('inbox/' + gmailLongId(t(1)));
    const without = new Set<string>();
    for (let n = 0; n < 1000; n++) {
      w.sched.advance(20);
      screenRules(w);
      if (there().length) for (const id of w.core.rows()) if (!there().includes(id)) without.add(id);
    }
    expect([...without]).toEqual([t(1)]);
    w.core.close();
    w.runner.refresh();
    w.sched.drain();
    expect(there()).toEqual([5, 4, 3, 2, 1].map(t));
    expect(() => screenAtRest(w)).not.toThrow();
    w.gmail.doc.querySelector(`#${HOST_ID} [${ROW}="${t(3)}"]`)!.remove();
    expect(() => screenRules(w)).toThrow('our list has');
  });
});

describe('the still picture of the email being read, with nothing asked of Gmail', () => {
  const pictured = (): boolean => w.gmail.doc.getElementById(STILL_ID) !== null;
  const until = (is: () => boolean): void => {
    for (let ms = 0; !is(); ms++) {
      if (ms > 3000) throw new Error('it never came to that');
      w.sched.advance(1);
      screenSight(w);
    }
  };
  /** A star for mail of the second page has Gmail on its way there, the user opens another email and takes the star back: that is up, and then the first one comes up in its place. */
  const lost = (): void => {
    w = pageStarted([8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { screen: true, page: 4, split: true, seed: 3, quirks: { bySelf: 0, comesLate: 1 } });
    w.core.show(INBOX, 'list');
    w.sched.advance(4000);
    for (let i = 0; i < 5; i++) w.core.move(1);
    w.core.act({ type: 'star', on: true });
    w.sched.advance(100);
    w.core.open(t(2));
    until(() => w.gmail.opened === t(2));
    w.core.undo();
    until(() => w.gmail.opened === null);
    expect([w.core.view.open, w.runner.idle(), pictured()]).toEqual([t(2), true, true]);
  };

  // (Seed 3330.)
  it('may stand there while Gmail is sent back to that email, which it lost for one that came up late', () => {
    lost();
    until(() => !pictured());
    expect(w.gmail.opened).toBe(t(2));
  });

  it('may not where Gmail is not on its way back to it, or none can have come up late', () => {
    const red = "Gmail's column is in sight with no email in it, and the email being read is " + t(2);
    lost();
    const address = w.gmail.address;
    w.gmail.tab.go('inbox/' + gmailLongId(t(3)), false, false);
    expect(() => screenSight(w)).toThrow(red);
    w.gmail.tab.go(address, false, false);
    expect(() => screenSight(w)).not.toThrow();
    Object.defineProperty(w.engine, 'mayLose', { value: false });
    expect(() => screenSight(w)).toThrow(red);
  });
});

describe('the panel, in the first moments of a tab', () => {
  it('lists Home alone until a row of the inbox is there, though a pinned label is a bundle with nothing in it. From then on every bundle has to be there', () => {
    w = pageWorld([mail(t(2), ['A']), mail(t(1))], { screen: true, grouping: { ...DEFAULT_PANEL, pinned: ['B'] } });
    const listed = (): (string | null)[] => [...(w.gmail.doc.getElementById(PANEL_ID)?.shadowRoot?.querySelectorAll(`[${KEY}]`) ?? [])].map((r) => r.getAttribute(KEY));
    while (!listed().length) w.sched.advance(1);
    expect([listed(), w.core.bundles().map((b) => b.key)]).toEqual([[HOME], [HOME, labelView('B')]]);
    expect(() => screenRules(w)).not.toThrow();
    while (listed().length < 2) w.sched.advance(5);
    expect(() => screenRules(w)).not.toThrow();
    for (const r of [...w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll(`[${KEY}]`)].slice(1)) r.remove();
    expect(() => screenRules(w)).toThrow(`the panel has [${HOME}], and the core's entries are [`);
  });
});

describe("our notice, with one of Gmail's that comes after it", () => {
  type Gmails = { note(words: string, undo: null): void; unnote(): void };
  /** Ours is up, and one of Gmail's comes. Nobody of ours heeds that. `then`: what becomes of it in the moment it came. */
  const later = (then: (gmail: Gmails) => void): void => {
    w = pageStarted([mail(t(3)), mail(t(2))], { screen: true });
    w.sched.advance(1000);
    screenSight(w);
    w.engine.onWords!("Couldn't star the conversation.");
    screenSight(w);
    w.sched.advance(500);
    w.engine.onNotice = null;
    const gmail = w.gmail as unknown as Gmails;
    gmail.note('Conversation added to "A".', null);
    then(gmail);
    screenSight(w);
  };
  const after = (ms: number) => (): void => (w.sched.advance(ms), screenSight(w));

  it('has to go where that one is seen', () => {
    later(() => {});
    expect(after(LOOK_MS)).not.toThrow();
    expect(after(50)).toThrow(`our notice is still up ${LOOK_MS + 50}ms after Gmail showed a later one`);
  });

  it('may stay where that one is hidden from the user', () => {
    // (The engine takes the mark off as it hears of it: it knows of no change this one is for.)
    const hides = (): void => w.gmail.doc.documentElement.setAttribute(HUSHED, '');
    later(hides);
    w.sched.advance(5);
    hides();
    expect(after(0)).not.toThrow();
    expect(after(LOOK_MS + 50)).not.toThrow();
  });

  // (Seed 2941: a label put back by itself, and Gmail's Refresh right behind it.)
  it('may stay, or go, where that one was gone in the moment it came. It has to go for the next one', () => {
    later((gmail) => gmail.unnote());
    expect(after(LOOK_MS + 50)).not.toThrow();
    (w.gmail as unknown as Gmails).note('Conversation archived.', null);
    expect(after(0)).not.toThrow();
    expect(after(LOOK_MS + 50)).toThrow('our notice is still up');
    w.dispose();
    later((gmail) => gmail.unnote());
    w.screen!.notice.close();
    expect(after(50)).not.toThrow();
  });

  it('has to be there where none of them came', () => {
    later(() => {});
    w.engine.onWords!("Couldn't archive the conversation.");
    expect(after(10)).not.toThrow();
    w.screen!.notice.close();
    expect(after(10)).toThrow('and no notice says so');
  });
});
