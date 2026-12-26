/**
 * The panel under the user's hands in the first moments of a tab: a click on
 * a bundle and the panel's keys count from the moment the panel is there, and
 * what stands in it does not go away under the mouse. (What it lists by the
 * note of the last time: lastInbox.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { PANEL_ID } from '../engine/column';
import { legacyOf } from '../fakepage/page';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const read = { unread: false };
const MAILS: Facts[] = [mail(t(9), ['Work'], { starred: true }), mail(t(8), ['Travel'], read), mail(t(7), [], read), mail(t(6), ['Work']), mail(t(5), ['Bills'], read), mail(t(4), ['Work'], read)];
/** Since then there is mail with a label the note does not know. */
const NOW = [mail(t(10), ['News']), ...MAILS];
/** The list comes this long after the start, ms. The browser has answered about the note some 300 ms after it, once Gmail's page says whose mail it is. */
const LIST = 1500;

let w: SwitchWorld;
afterEach(() => w.dispose());

/** A tab of a browser that had one before, `at` ms after its start. */
function tab(at: number, o: SwitchOptions = {}, signs = SECOND_MS + 300): void {
  const before = switchWorld(MAILS, { page: 3, split: o.split });
  before.sched.advance(15_000);
  before.dispose();
  w = switchWorld(NOW, { page: 3, beside: before, firstList: LIST, ...o });
  w.sched.after(signs, () => w.gmail.signIn(ACCOUNT));
  w.sched.advance(at);
}
const email = { at: 'inbox/' + legacyOf(t(9)) };
const entries = (): HTMLElement[] => [...w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll<HTMLElement>('.list > .bun:not(.leaving)')];
const nameOf = (x: HTMLElement): string => (x.dataset.key ?? (x.classList.contains('home') ? 'home' : 'grey')).replace('label:', '');
/** The entries, and in brackets the one that is lit. */
const panel = (): string => entries().map((x) => (x.classList.contains('on') ? `[${nameOf(x)}]` : nameOf(x))).join(' ');
const click = (key: string): void => entries().find((x) => nameOf(x) === key)!.click();
function press(...keys: string[]): void {
  const { doc } = w.gmail;
  for (const key of keys)
    for (const type of ['keydown', 'keyup']) (doc.body ?? doc.documentElement).dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(20);
}
/** Every way the panel stands from now on. */
function film(ms = 4000): string[] {
  const seen = [panel()];
  for (let at = 0; at < ms; at += 4) {
    w.sched.advance(4);
    if (panel() !== seen.at(-1)) seen.push(panel());
  }
  return seen;
}

describe('the panel in the first moments of a tab', () => {
  it("lists nothing before the note of the last time, also where Gmail's first rows are there sooner, and has the bundles of both from then on", () => {
    tab(SECOND_MS + 20, {}, LIST + 100);
    expect(film()).toEqual(['[home] grey grey grey grey', '[home] Work News Bills Travel nolabel']);
  });

  it('the keys that go down in it before it lists anything light the row in grey they are on, and lead to that bundle once it does', () => {
    tab(SECOND_MS + 50);
    press('ArrowLeft', 'j', 'j', 'j', 'k');
    expect(film()).toEqual(['home grey [grey] grey grey', 'home Work [Bills] Travel nolabel']);
    expect([w.app.core.view.key, w.app.core.view.zone]).toEqual(['label:Bills', 'panel']);
  });

  it('the same for keys pressed before the script that has them is there', () => {
    tab(20);
    press('ArrowLeft', 'j', 'j');
    expect(film().at(-1)).toBe('home Work [Bills] Travel nolabel');
    expect([w.app.core.view.key, w.app.core.view.zone]).toEqual(['label:Bills', 'panel']);
  });

  it('who goes to a bundle by the keys while the email of the tab is still to come wants no email any more', () => {
    tab(SECOND_MS + 50, { ...email, split: true });
    press('ArrowLeft', 'j', 'j');
    expect(panel()).toBe('home [grey] grey grey grey');
    w.sched.advance(6000);
    const { key, open, guest, zone } = w.app.core.view;
    expect([key, open, guest, zone, w.gmail.doc.documentElement.dataset.tidingsStage]).toEqual(['label:Work', null, null, 'panel', 'list']);
  });

  it('a bundle clicked while the email of the tab is still to come is lit at once, and stays so until its rows are there', () => {
    tab(700, email);
    expect(panel()).toBe('home Work Bills Travel nolabel');
    click('Bills');
    expect(film()).toEqual(['home Work [Bills] Travel nolabel']);
    expect([w.app.core.view.key, w.app.core.view.open, w.gmail.doc.documentElement.dataset.tidingsStage]).toEqual(['label:Bills', null, 'list']);
  });
});
