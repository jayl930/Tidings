/**
 * Bundles switched off and on with the tab open: the whole app, with the switch
 * around it, on Gmail's page as it was seen live (lib/fakepage). How it moves
 * is tried in a browser (e2e/v2-onoff.mjs).
 */
import { describe, expect, it, vi } from 'vitest';
import { HOME } from '../core/types';
import type { Facts, ThreadId } from '../core/types';
import { BEHIND, HOST_ID, PANEL, PANEL_ID, STAGE } from '../engine/column';
import { STILL_MS } from '../engine/between';
import { FOLDED_MS, FOLDING, MEASURE_MS } from '../engine/turn';
import { gmailLongId } from '../fakepage/page';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ROW } from '../screen/list';
import { PICKER_ID } from '../screen/picker';
import { mail } from '../sim/world';
import { ONOFF_ID } from '../widgets/onOff';
import { FRESHEN_EVERY_MS } from './app';
import { DARK_NOTE, OFF_NOTE } from './atHand';
import { LEAVE_MS } from './leave';
import { COLOR_MS, ON_KEY } from './onOff';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), []));

const doc = (w: SwitchWorld): Document => w.gmail.doc;
const root = (w: SwitchWorld): HTMLElement => doc(w).documentElement;
const stage = (w: SwitchWorld): string | null => root(w).getAttribute(STAGE);
const button = (w: SwitchWorld): HTMLElement => doc(w).getElementById(ONOFF_ID)!;
/** Bundles are on: there is a screen of ours, or it is still on its way out. (Said as a yes or a no: what is not as it should be is written out, and an app is as large as its page.) */
const on = (w: SwitchWorld): boolean => !!w.tab.app;
const says = (w: SwitchWorld): string => `${button(w).getAttribute('aria-label')}, ${button(w).getAttribute('aria-pressed')}`;
const ours = (w: SwitchWorld): string => [...(doc(w).getElementById(HOST_ID)?.querySelectorAll(`[${ROW}]`) ?? [])].map((r) => r.getAttribute(ROW)!.replace('thread-f:', '')).join(' ');
const cursorAt = (w: SwitchWorld): string => (doc(w).querySelector(`#${HOST_ID} .btb`)?.getAttribute(ROW) ?? 'none').replace('thread-f:', '');

/** A tab at rest, ten seconds after it was opened: on the whole inbox where bundles are on. */
function up(mails: readonly Facts[], o: SwitchOptions = {}): SwitchWorld {
  const w = switchWorld(mails, o);
  w.sched.advance(10_000);
  if (w.tab.app && w.app.core.view.key === HOME) {
    w.app.core.show('inbox');
    w.sched.advance(1000);
  }
  return w;
}

/** A key goes down (`held` times more while it is held) and up again, on `on` or on whatever has the keys. True: Gmail heard it, and every part of it. */
function key(w: SwitchWorld, k: string, { on = doc(w).body as Element, held = 0, ...more }: { on?: Element; held?: number; ctrlKey?: boolean; code?: string } = {}): boolean {
  const win = doc(w).defaultView as unknown as typeof globalThis;
  const types = ['keydown', 'keypress', ...Array.from({ length: held }, () => ['keydown', 'keypress']).flat(), 'keyup'];
  let heard = 0;
  const gmail = (): void => void heard++;
  for (const type of new Set(types)) doc(w).body.addEventListener(type, gmail);
  types.forEach((type, i) => on.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: more.code ?? (k === '|' ? 'Backslash' : k), ctrlKey: !!more.ctrlKey, repeat: i > 1 && type !== 'keyup', bubbles: true, cancelable: true, composed: true })));
  for (const type of new Set(types)) doc(w).body.removeEventListener(type, gmail);
  expect([0, types.length]).toContain(heard);
  return heard > 0;
}

function click(w: SwitchWorld, el: Element): void {
  const win = doc(w).defaultView as unknown as typeof globalThis;
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1 }));
}

/** Bundles are switched off, in this tab by its key, or (`front`: false) in another one while this stands behind it: there no panel folds that would give Gmail the time. */
function off(w: SwitchWorld, front: boolean): void {
  w.shown = front;
  if (front) key(w, '|');
  else w.kept.set(ON_KEY, false);
}

/** Whatever of ours is on the page, but for the button. */
function traces(w: SwitchWorld): string[] {
  const out: string[] = [];
  for (const el of doc(w).querySelectorAll('[id^="tidings-"]')) if (el.id !== ONOFF_ID) out.push(el.tagName.toLowerCase() + '#' + el.id);
  for (const el of doc(w).querySelectorAll('*')) for (const a of el.attributes) if (a.name.startsWith('data-tidings')) out.push(`${el.tagName.toLowerCase()}[${a.name}]`);
  if (root(w).getAttribute('style')) out.push('style: ' + root(w).getAttribute('style'));
  return out;
}

/** From here on the page has a browser that can animate, Gmail's column starts 84px from the left, and the panel ends at 332. What is animated is written down. */
function moving(w: SwitchWorld): string[] {
  const win = doc(w).defaultView as unknown as typeof globalThis;
  const runs: string[] = [];
  const proto = win.HTMLElement.prototype;
  proto.animate = function (this: HTMLElement, frames: Keyframe[], how: KeyframeAnimationOptions) {
    const name = this.id || this.className;
    runs.push(`${name} ${frames[0]!.transform} > ${frames[1]!.transform} in ${how.duration}, ${how.easing}`);
    return { cancel: () => void runs.push(`${name} ends`), startTime: null } as unknown as Animation;
  } as typeof proto.animate;
  proto.getBoundingClientRect = function (this: HTMLElement) {
    const [left, right] = this.id === PANEL_ID ? [68, 332] : [84, 1200];
    return { left, right, top: 64, bottom: 800, width: right! - left!, height: 736 } as DOMRect;
  };
  return runs;
}

describe('bundles switched off', () => {
  it('leaves nothing of ours on the page but the button, no key taken, and Gmail on its inbox, asked for nothing', () => {
    const w = up(box(3));
    expect([stage(w), ours(w), says(w)]).toEqual(['list', '3 2 1', 'Turn off bundles, true']);
    click(w, button(w));
    // (The button says at once what was pressed.)
    expect(says(w)).toBe('Turn on bundles, false');
    w.sched.advance(FOLDED_MS);
    expect(on(w)).toBe(false);
    expect(traces(w)).toEqual([]);
    expect([w.gmail.onShow, w.gmail.address]).toEqual(['home', 'inbox']);
    expect([w.kept.get(ON_KEY), w.site.get(OFF_NOTE)]).toEqual([false, '1']);
    for (const k of ['j', 'e', 'Enter', 'x', '\\', 'l']) expect(key(w, k), k).toBe(true);
    // The settings are not followed any more: only the switch is.
    expect(w.kept.followed).toBe(1);
    const { presses } = w.gmail;
    w.gmail.arrive(mail(t(4), []));
    w.gmail.retitle('Inbox (4) - Gmail');
    w.wake();
    w.sched.advance(FRESHEN_EVERY_MS * 3);
    expect([w.gmail.presses, w.gmail.address, traces(w), says(w)]).toEqual([presses, 'inbox', [], 'Turn on bundles, false']);
    w.dispose();
    expect(!!button(w)).toBe(false);
    expect(w.kept.followed).toBe(0);
  });

  it('and on again: the tab is as it was at its start, on Home', () => {
    const w = up(box(3));
    click(w, button(w));
    w.sched.advance(3000);
    click(w, button(w));
    expect(says(w)).toBe('Turn off bundles, true');
    w.sched.advance(3000);
    expect([stage(w), root(w).getAttribute(PANEL), w.app.core.view.key]).toEqual(['list', 'wide', HOME]);
    expect([w.kept.get(ON_KEY), w.site.get(OFF_NOTE)]).toEqual([true, '0']);
    expect(doc(w).querySelectorAll('#' + PANEL_ID).length).toBe(1);
    w.dispose();
  });

  it('Gmail hears that its page has another width: at once, and when everything stands', () => {
    const w = up(box(3));
    let heard = 0;
    doc(w).defaultView!.addEventListener('resize', () => heard++);
    click(w, button(w));
    w.sched.advance(FOLDED_MS);
    expect(heard).toBe(1);
    w.sched.advance(MEASURE_MS);
    expect(heard).toBe(2);
    w.dispose();
  });
});

describe('the switch', () => {
  it('is flipped by Shift+\\ too, once however long it is held, and Gmail hears nothing of it', () => {
    const w = up(box(3));
    expect(key(w, '|', { held: 4 })).toBe(false);
    w.sched.advance(FOLDED_MS);
    expect([on(w), says(w)]).toEqual([false, 'Turn on bundles, false']);
    expect(key(w, '|')).toBe(false);
    w.sched.advance(1000);
    expect([stage(w), says(w)]).toEqual(['list', 'Turn off bundles, true']);
    // With Ctrl, or while something is typed, it is a key like any other.
    expect(key(w, '|', { ctrlKey: true })).toBe(true);
    expect(key(w, '|', { on: doc(w).querySelector('header input')! })).toBe(true);
    w.sched.advance(1000);
    expect(says(w)).toBe('Turn off bundles, true');
    w.dispose();
  });

  it('is a button for the keys as well: Enter and the space bar press it', () => {
    const w = up(box(3));
    expect(key(w, 'Enter', { on: button(w) })).toBe(false);
    w.sched.advance(FOLDED_MS);
    expect(on(w)).toBe(false);
    expect(key(w, ' ', { on: button(w), held: 3 })).toBe(false);
    w.sched.advance(1000);
    expect([stage(w), says(w)]).toEqual(['list', 'Turn off bundles, true']);
    // Any other key on it is the list's.
    expect(key(w, 'j', { on: button(w) })).toBe(false);
    w.dispose();
  });

  it("stands just before Gmail's Support, and goes back there when Gmail builds its bar anew", () => {
    const w = up(box(3));
    const support = doc(w).querySelector('.gb_v.bGJ')!;
    expect(button(w).nextElementSibling === support).toBe(true);
    const bar = support.parentElement!;
    bar.replaceChildren(...[...bar.children].filter((el) => el !== button(w)).map((el) => el.cloneNode(true)));
    expect(!!button(w)).toBe(false);
    // (In the same step: the clock stands still.)
    w.gmail.signIn('someone@example.com');
    w.sched.advance(0);
    expect(!!button(w) && button(w).nextElementSibling === doc(w).querySelector('.gb_v.bGJ')).toBe(true);
    click(w, button(w));
    w.sched.advance(FOLDED_MS);
    expect(on(w)).toBe(false);
    w.dispose();
  });

  it("takes Gmail's theme at once, with bundles on or off, and the next tab has it from its first frame", () => {
    const w = up(box(3));
    expect(button(w).getAttribute('data-theme')).toBe('light');
    click(w, button(w));
    w.sched.advance(FOLDED_MS);
    w.gmail.theme('div.aeF { background-color: rgb(32, 33, 36); }');
    w.sched.advance(16);
    expect([button(w).getAttribute('data-theme'), w.site.get(DARK_NOTE)]).toEqual(['dark', '1']);
    const next = switchWorld(box(3), { beside: w });
    let first: string | null = null;
    for (let ms = 0; ms < 2000 && !first; ms += 10) {
      next.sched.advance(10);
      first = button(next)?.getAttribute('data-theme') ?? null;
    }
    expect(first).toBe('dark');
    next.dispose();
    w.dispose();
  });
});

describe('the colours of the button', () => {
  const card = (color: string): string => `div.aeF { background-color: ${color}; }`;
  const [DARK, LIGHT] = [card('rgb(32, 33, 36)'), card('rgb(255, 255, 255)')];
  const theme = (w: SwitchWorld): string | null => button(w).getAttribute('data-theme');

  it.each([
    ['dark', 'rgb(32, 33, 36)', '0', false],
    ['light', 'rgb(255, 255, 255)', '1', false],
    ['dark, with bundles off', 'rgb(32, 33, 36)', '0', true],
    ['light, with bundles off', 'rgb(255, 255, 255)', '1', true],
  ])("are those of Gmail's card once that is there, however late and with no word of it, though the note says another theme: %s", (what, color, note, off) => {
    const w = up(box(3), { off, site: { [DARK_NOTE]: note } });
    const [is] = what.split(',');
    w.sched.advance(10 * COLOR_MS);
    expect(theme(w)).not.toBe(is);
    doc(w).querySelector<HTMLElement>('div.aeF')!.style.backgroundColor = color;
    w.sched.advance(COLOR_MS);
    expect([theme(w), w.site.get(DARK_NOTE)]).toEqual([is, is === 'dark' ? '1' : '0']);
    w.dispose();
  });

  it.each([
    ['dark, bundles on', DARK, LIGHT, 'light', false],
    ['light, bundles on', LIGHT, DARK, 'dark', false],
    ['dark, bundles off', DARK, LIGHT, 'light', true],
    ['light, bundles off', LIGHT, DARK, 'dark', true],
  ])('are those of the new theme when it changed while an email was up, at the latest back at the list: %s', (_, before, after, is, off) => {
    const w = up(box(3), { off, first: (gmail) => gmail.theme(before) });
    expect(theme(w)).not.toBe(is);
    w.gmail.visit('inbox/' + gmailLongId(t(3)));
    w.sched.advance(COLOR_MS + 3000);
    expect(w.gmail.opened).toBe(t(3));
    w.gmail.theme(after + ' div[role="main"].nH:not(.bGI) { background-color: rgb(255, 255, 255); }');
    w.sched.advance(COLOR_MS + 3000);
    w.gmail.visit('inbox');
    w.sched.advance(COLOR_MS + 3000);
    expect([w.gmail.opened, theme(w)]).toEqual([null, is]);
    w.dispose();
  });
});

describe('while nothing happens', () => {
  it("nobody asks for Gmail's colours, which has its whole page styled: they were told, and a change of theme is heard", () => {
    const w = up(box(3), { first: (gmail) => gmail.theme('div.bkK > div.nH { background-color: rgb(255, 255, 255); }') });
    w.sched.advance(3000);
    const asked = vi.spyOn(doc(w).defaultView!, 'getComputedStyle');
    w.sched.advance(10 * COLOR_MS);
    expect(asked).not.toHaveBeenCalled();
    w.gmail.theme('div.bkK > div.nH { background-color: rgb(32, 33, 36); }');
    w.sched.advance(16);
    expect(asked).toHaveBeenCalled();
    expect(button(w).getAttribute('data-theme')).toBe('dark');
    w.dispose();
  });
});

describe('an email in a dark Gmail, which is white', () => {
  // (The email's own view is what has no list's class. Which element of the real page is white is not known.)
  const DARK = 'div.bkK > div.nH { background-color: rgb(31, 31, 31); } div[role="main"].nH:not(.bGI) { background-color: rgb(255, 255, 255); }';
  const colours = (w: SwitchWorld): (string | null)[] => [button(w).getAttribute('data-theme'), root(w).getAttribute('data-tidings-theme'), w.site.get(DARK_NOTE) ?? null];

  it.each([['beside our list', { split: true }], ['alone', {}]] as const)('leaves the button dark, and all of ours, %s', (_, o) => {
    const w = up(box(3), { ...o, first: (gmail) => gmail.theme(DARK) });
    expect(colours(w)).toEqual(['dark', 'dark', '1']);
    w.app.core.open(t(3));
    w.sched.advance(COLOR_MS + 3000);
    expect(w.gmail.opened).toBe(t(3));
    expect(colours(w)).toEqual(['dark', 'dark', '1']);
    w.dispose();
  });

  it('and with bundles off as well', () => {
    const w = up(box(3), { off: true, first: (gmail) => gmail.theme(DARK) });
    expect(button(w).getAttribute('data-theme')).toBe('dark');
    w.gmail.visit('inbox/' + gmailLongId(t(3)));
    w.sched.advance(COLOR_MS + 3000);
    expect([w.gmail.opened, button(w).getAttribute('data-theme')]).toEqual([t(3), 'dark']);
    w.dispose();
  });
});

describe('a tab loaded with bundles switched off', () => {
  it("is plain Gmail from its first frame, with the button there in the first frame of Gmail's bar", () => {
    const w = switchWorld(box(3), { off: true });
    for (let ms = 0; ms < 3000; ms += 10) {
      expect(traces(w), `after ${ms} ms`).toEqual([]);
      if (doc(w).querySelector('header')) expect(says(w), `after ${ms} ms`).toBe('Turn on bundles, false');
      w.sched.advance(10);
    }
    expect([on(w), w.gmail.onShow]).toEqual([false, 'home']);
    expect(key(w, 'j')).toBe(true);
    click(w, button(w));
    w.sched.advance(1000);
    expect([stage(w), says(w), w.kept.get(ON_KEY)]).toEqual(['list', 'Turn off bundles, true', true]);
    expect(doc(w).querySelectorAll('#' + ONOFF_ID).length).toBe(1);
    w.dispose();
  });

  it('is so when the site has no note of it either, or a wrong one: from the moment the browser says it', () => {
    for (const noted of [null, false]) {
      const w = switchWorld(box(3), { off: true, noted });
      expect(stage(w)).toBe('boot');
      w.sched.advance(SECOND_MS + 60);
      expect([traces(w), on(w), w.site.get(OFF_NOTE)]).toEqual([[], false, '1']);
      w.sched.advance(3000);
      expect([traces(w), says(w), w.gmail.onShow]).toEqual([[], 'Turn on bundles, false', 'home']);
      w.dispose();
    }
  });

  it('a wrong note the other way: bundles come on all the same', () => {
    const w = switchWorld(box(3), { off: false, noted: true });
    w.sched.advance(4000);
    expect([stage(w), says(w), w.site.get(OFF_NOTE)]).toEqual(['list', 'Turn off bundles, true', '0']);
    w.dispose();
  });

  it('whoever never touched the switch has bundles on, also where the storage does not answer', () => {
    const w = switchWorld(box(3));
    expect(stage(w)).toBe('boot');
    w.sched.advance(4000);
    expect([stage(w), says(w), w.site.get(OFF_NOTE)]).toEqual(['list', 'Turn off bundles, true', '0']);
    w.dispose();
    const mute = switchWorld(box(3));
    mute.kept.read = (_key, fn) => mute.sched.after(5, () => fn(undefined));
    mute.sched.advance(4000);
    expect(says(mute)).toBe('Turn off bundles, true');
    expect(on(mute)).toBe(true);
    mute.dispose();
  });
});

describe('what the user is in the middle of', () => {
  it('a row archived the moment before is told to Gmail, and nothing after it', () => {
    const w = up(box(5));
    expect(key(w, 'e')).toBe(false);
    expect(key(w, '|')).toBe(false);
    // Until our screen is gone no key does anything to mail: not to our list, and not to Gmail's behind it.
    expect(key(w, 'e')).toBe(false);
    expect(key(w, 'j')).toBe(false);
    w.sched.advance(1500);
    expect(on(w)).toBe(false);
    expect([...w.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id)).toEqual([t(5)]);
    expect([traces(w), w.gmail.address, w.gmail.ticks()]).toEqual([[], 'inbox', []]);
    w.dispose();
  });

  it('two keys on one email, the second waiting for Gmail\'s word on the first: Gmail is told of both', () => {
    for (const front of [true, false]) {
      const w = up(box(5));
      key(w, 's');
      key(w, 'e');
      off(w, front);
      w.sched.advance(2000);
      const { starred, inbox } = w.gmail.box.get(t(5))!;
      expect([on(w), traces(w), starred, inbox], front ? 'in front' : 'behind another tab').toEqual([false, [], true, false]);
      w.dispose();
    }
  });

  it('a read of the inbox through its pages is cut short, and Gmail is back on the first when our list goes', () => {
    for (const front of [true, false]) {
      for (const stalls of [0, 1]) {
        const w = up(box(20), { page: 3 });
        w.gmail.quirks = { ...w.gmail.quirks, stalls };
        w.app.runner.refresh();
        for (let ms = 0; ms < 3000 && !/^inbox\/p/.test(w.gmail.address); ms += 10) w.sched.advance(10);
        expect(w.gmail.address).toMatch(/^inbox\/p/);
        off(w, front);
        let took = 0;
        for (; took < 1000 && w.tab.app; took += 5) w.sched.advance(5);
        const first = (): boolean => !!doc(w).querySelector('div[role="main"] tr.zA')?.innerHTML.includes(t(20) + '"');
        expect([on(w), traces(w), w.gmail.address, w.gmail.onShow, first()], `${stalls ? 'a page that does not come' : 'on a further page'}, ${front ? 'in front' : 'behind another tab'}, after ${took} ms`).toEqual([false, [], 'inbox', 'home', true]);
        w.dispose();
      }
    }
  });

  it('Gmail is still on its way back to its inbox: our list stays in front of it until that is there', () => {
    for (const from of ['an email', 'Sent']) {
      const w = up(box(5));
      if (from === 'Sent') w.gmail.visit('sent');
      else key(w, 'Enter');
      w.sched.advance(3000);
      if (from === 'Sent') w.gmail.visit('inbox');
      else key(w, 'Escape');
      w.sched.advance(10);
      expect([stage(w), w.gmail.onShow === 'home'], from).toEqual(['list', false]);
      off(w, false);
      for (let ms = 0; ms < 1000 && w.tab.app; ms += 5) w.sched.advance(5);
      expect([on(w), traces(w), w.gmail.onShow, w.gmail.address], from).toEqual([false, [], 'home', 'inbox']);
      w.dispose();
    }
  });

  it('a change to mail that Gmail has to look up is seen through behind our list, and Gmail is back on its inbox before that goes', () => {
    const w = up(box(8), { page: 3 });
    // The last rows of our list: Gmail has them on further pages only.
    for (let i = 0; i < 7; i++) key(w, 'j');
    expect(cursorAt(w)).toBe('1');
    key(w, 'e');
    key(w, '|');
    let seen = '';
    for (let ms = 0; ms < LEAVE_MS && w.tab.app; ms += 10) {
      w.sched.advance(10);
      // Our list stands in front of Gmail for as long as that has something else on show than its inbox.
      if (w.gmail.onShow !== 'home') expect(stage(w), `after ${ms} ms`).toBe('list');
      if (root(w).hasAttribute(BEHIND)) seen = 'behind our list';
    }
    expect(seen).toBe('behind our list');
    expect([on(w), traces(w), w.gmail.onShow, w.gmail.address]).toEqual([false, [], 'home', 'inbox']);
    expect(w.gmail.box.get(t(1))!.inbox).toBe(false);
    w.dispose();
  });

  it('a Gmail that does not get there is not waited for: the change is given up, never made later, and Gmail is taken back to its inbox', () => {
    const w = up(box(8), { page: 3 });
    for (let i = 0; i < 7; i++) key(w, 'j');
    w.gmail.quirks = { ...w.gmail.quirks, refused: 1 };
    key(w, 'e');
    key(w, '|');
    w.sched.advance(LEAVE_MS - 50);
    expect(on(w)).toBe(true);
    w.sched.advance(100);
    expect([on(w), traces(w)]).toEqual([false, []]);
    w.gmail.quirks = { ...w.gmail.quirks, refused: 0 };
    w.sched.advance(FRESHEN_EVERY_MS);
    expect([w.gmail.onShow, w.gmail.address, w.gmail.box.get(t(1))!.inbox]).toEqual(['home', 'inbox', true]);
    w.dispose();
  });

  it('an email that is up stays up', () => {
    const w = up(box(5));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([stage(w), w.gmail.onShow]).toEqual(['read', 'reader']);
    const { address } = w.gmail;
    key(w, '|');
    w.sched.advance(3000);
    expect([on(w), traces(w), w.gmail.onShow, w.gmail.address]).toEqual([false, [], 'reader', address]);
    // And on again, with the email still up: the panel stands beside it.
    key(w, '|');
    w.sched.advance(3000);
    expect([root(w).getAttribute(PANEL), w.gmail.onShow, w.gmail.address]).toEqual(['wide', 'reader', address]);
    w.dispose();
  });

  it('an email that was asked for comes up all the same', () => {
    const w = up(box(5));
    key(w, 'j');
    key(w, 'Enter');
    key(w, '|');
    w.sched.advance(LEAVE_MS + 100);
    expect([on(w), traces(w), w.gmail.onShow, w.gmail.address]).toEqual([false, [], 'reader', 'inbox/' + gmailLongId(t(4))]);
    w.dispose();
  });

  it('the label picker and the menu of the panel close at once, and what is typed in the picker is no switch', () => {
    const w = up(box(5));
    key(w, 'l');
    w.sched.advance(50);
    const picker = doc(w).getElementById(PICKER_ID)!;
    expect(!!picker).toBe(true);
    const input = picker.shadowRoot!.querySelector('input')!;
    key(w, '|', { on: input });
    w.sched.advance(200);
    expect(on(w)).toBe(true);
    click(w, button(w));
    expect(!!doc(w).getElementById(PICKER_ID)).toBe(false);
    w.sched.advance(1000);
    expect([on(w), traces(w)]).toEqual([false, []]);
    w.dispose();
    // The labels are read from Gmail's own menu while the picker is up, for a tick in Gmail's list. Another tab
    // switches bundles off in the middle of that: neither is left there.
    for (const at of [0, 20, 60, 150, 400, 900]) {
      const u = up(box(5));
      key(u, 'l');
      u.sched.advance(at);
      u.kept.set(ON_KEY, false);
      u.sched.advance(2000);
      // (Gmail puts its menu back on the page by itself, once. It is not to be seen there, and its button says "closed".)
      const menus = [...doc(u).querySelectorAll<HTMLElement>('div.J-M')].filter((menu) => menu.style.display !== 'none' && menu.style.visibility !== 'hidden').length;
      const open = doc(u).querySelectorAll('.mw[aria-expanded="true"]').length;
      expect([on(u), traces(u), u.gmail.ticks(), menus, open], `after ${at} ms`).toEqual([false, [], [], 0, 0]);
      u.dispose();
    }
    const v = up(box(5));
    key(v, '?');
    key(v, '|');
    v.sched.advance(1000);
    expect([on(v), traces(v)]).toEqual([false, []]);
    v.dispose();
  });

  it("a view of Gmail's own stays on show, and bundles come on beside it", () => {
    const w = up(box(5));
    w.gmail.visit('sent');
    w.sched.advance(3000);
    expect([stage(w), w.gmail.onShow]).toEqual(['native', 'other']);
    key(w, '|');
    w.sched.advance(1000);
    expect([on(w), traces(w), w.gmail.onShow, w.gmail.address]).toEqual([false, [], 'other', 'sent']);
    key(w, '|');
    w.sched.advance(1000);
    expect([stage(w), root(w).getAttribute(PANEL), w.gmail.onShow, w.gmail.address]).toEqual(['native', 'wide', 'other', 'sent']);
    // Its list is not taken for the inbox.
    expect(!!w.app.engine.homeView()).toBe(false);
    w.dispose();
  });
});

describe('one press after the other', () => {
  it('off and on, however fast: the last one counts, and there is one of everything', () => {
    for (const [presses, last] of [[2, true], [3, false], [6, true], [7, false]] as const) {
      for (const gap of [0, 7, 40, 170]) {
        const w = up(box(4));
        for (let i = 0; i < presses; i++) {
          key(w, '|');
          w.sched.advance(gap);
        }
        w.sched.advance(4000);
        const what = `${presses} presses, ${gap} ms apart`;
        expect([on(w), w.kept.get(ON_KEY), w.site.get(OFF_NOTE)], what).toEqual([last, last, last ? '0' : '1']);
        if (last) {
          expect([stage(w), doc(w).querySelectorAll('#' + PANEL_ID).length, w.kept.followed], what).toEqual(['list', 1, 3]);
          // Its keys are taken, by one screen.
          expect(key(w, 'j'), what).toBe(false);
        } else expect([traces(w), w.kept.followed, key(w, 'j')], what).toEqual([[], 1, true]);
        w.dispose();
      }
    }
  });

  it('two tabs follow each other, and agree in the end when both are pressed at once', () => {
    const a = up(box(4));
    const b = switchWorld(box(4), { beside: a });
    b.sched.advance(8000);
    expect([on(a), on(b)]).toEqual([true, true]);
    key(a, '|');
    a.sched.advance(200);
    expect([on(a), on(b), says(b), traces(b)]).toEqual([false, false, 'Turn on bundles, false', []]);
    key(b, '|');
    a.sched.advance(2000);
    expect([says(a), stage(a), stage(b)]).toEqual(['Turn off bundles, true', 'list', 'list']);
    // Both at once, and then one of them once more before anything is kept.
    key(a, '|');
    key(b, '|');
    a.sched.advance(2);
    key(b, '|');
    a.sched.advance(3000);
    expect([on(a), on(b)]).toEqual([a.kept.get(ON_KEY), a.kept.get(ON_KEY)]);
    a.tab.stop();
    b.dispose();
    a.gmail.dispose();
  });

  it('a tab that nobody looks at follows too, without a motion', () => {
    const a = up(box(4));
    const b = switchWorld(box(4), { beside: a });
    b.sched.advance(8000);
    moving(a);
    moving(b);
    b.shown = false;
    key(a, '|');
    a.sched.advance(60);
    // (In the one that is looked at the panel is still folding.)
    expect([on(a), on(b), traces(b)]).toEqual([true, false, []]);
    a.tab.stop();
    b.dispose();
    a.gmail.dispose();
  });
});

describe('switched on', () => {
  it("shows Gmail as it is until ours can stand there: Gmail's column is not blanked", () => {
    const w = up(box(4), { off: true });
    key(w, '|');
    const seen = new Set<string>();
    for (let ms = 0; ms < 1000; ms++) {
      seen.add(`${stage(w)} ${root(w).getAttribute(PANEL)}`);
      w.sched.advance(1);
    }
    expect([...seen].filter((s) => s !== 'null null')).toEqual(['native null', 'list wide']);
    w.dispose();
  });

  it('while Gmail is still on its way from one of its lists to another it waits for that: Sent is not taken for the inbox', () => {
    const w = up(box(6), { off: true, at: 'sent' });
    w.gmail.visit('inbox');
    w.sched.advance(10);
    expect(w.gmail.onShow).toBe('other');
    key(w, '|');
    for (let ms = 0; ms < 2000; ms += 10) {
      w.sched.advance(10);
      const home = w.tab.app?.engine.homeView();
      if (home) expect([home === doc(w).querySelector('div.bGI[role="main"]'), w.gmail.onShow], `after ${ms} ms`).toEqual([true, 'home']);
    }
    expect(stage(w)).toBe('list');
    w.dispose();
    // An address that leaves the view as it is holds nothing up for long.
    const v = up(box(6), { off: true });
    v.gmail.quirks = { ...v.gmail.quirks, stalls: 1 };
    v.gmail.visit('inbox/p2');
    v.sched.advance(10);
    key(v, '|');
    expect(on(v)).toBe(false);
    v.sched.advance(STILL_MS);
    expect(on(v)).toBe(true);
    v.dispose();
  });
});

describe("in a tab that is on another app of Gmail's", () => {
  const sight = (w: SwitchWorld): string => `${stage(w)} ${root(w).getAttribute(PANEL)} ${doc(w).querySelectorAll('.aqk > [id^="tidings-"]').length}`;
  /** What is on show, how the panel stands, and how many elements of ours stand in Gmail's row: each once for as long as it stands, while the clock runs for `ms`. */
  function sights(w: SwitchWorld, ms: number): string[] {
    const seen: string[] = [];
    for (let at = 0; at <= ms; at += 5) {
      const now = sight(w);
      if (seen[seen.length - 1] !== now) seen.push(now);
      w.sched.advance(5);
    }
    return seen;
  }
  const NOTHING = 'null null 0';

  it('opened there, it is as it is without us but for the button, and has our list once the user goes to the mail', () => {
    const w = switchWorld(box(5), { at: 'calls' });
    expect(sights(w, 4000)).toEqual([NOTHING]);
    w.gmail.visit('inbox');
    w.sched.advance(6000);
    expect(sight(w)).toBe('list wide 4');
    expect(doc(w).querySelectorAll('#' + PANEL_ID).length).toBe(1);
    w.dispose();
  });

  it('bundles switched off and on change nothing there', () => {
    const w = up(box(5));
    w.gmail.visit('calls');
    w.sched.advance(1000);
    for (const now of [false, true]) {
      click(w, button(w));
      expect(sights(w, 1000)).toEqual([NOTHING]);
      expect([on(w), w.gmail.address]).toEqual([now, 'calls']);
    }
    w.gmail.visit('inbox');
    w.sched.advance(6000);
    expect(sight(w)).toBe('list wide 4');
    w.dispose();
  });
});

describe('the motion', () => {
  it('off: the panel folds away while our list stays, and all of it goes in one step after that', () => {
    const w = up(box(4));
    moving(w);
    key(w, '|');
    expect([root(w).hasAttribute(FOLDING), stage(w), !!doc(w).getElementById('tidings-turn')]).toEqual([true, 'list', true]);
    w.sched.advance(FOLDED_MS - 1);
    expect([root(w).hasAttribute(FOLDING), stage(w)]).toEqual([true, 'list']);
    w.sched.advance(1);
    expect([on(w), traces(w)]).toEqual([false, []]);
    w.dispose();
  });

  it('on: the panel is there at its full width, and what is beside it comes out from under it', () => {
    const w = up(box(4), { off: true });
    const runs = moving(w);
    key(w, '|');
    for (let ms = 0; ms < 100 && !root(w).hasAttribute(PANEL); ms++) w.sched.advance(1);
    const held = (): (string | undefined)[] => [PANEL_ID, HOST_ID].map((id) => doc(w).getElementById(id)?.getAttribute('style') ?? '');
    const column = doc(w).querySelector<HTMLElement>('div.nH.bkK')!;
    // Until that has been painted, it is held where Gmail's own list was.
    expect([held(), column.style.transform, runs]).toEqual([['z-index: 1;', 'transform: translateX(-248px);'], 'translateX(-248px)', []]);
    w.sched.advance(32);
    expect(runs).toContain(`${HOST_ID} translateX(-248px) > none in 200, cubic-bezier(.2,0,0,1)`);
    expect(runs).toContain('nH bkK translateX(-248px) > none in 200, cubic-bezier(.2,0,0,1)');
    expect([held()[1], column.style.transform]).toEqual(['', '']);
    w.sched.advance(400);
    expect([held(), column.getAttribute('style') ?? '']).toEqual([['', ''], '']);
    w.dispose();
  });

  it("on and off again in the middle of it leaves nothing on Gmail's column", () => {
    for (const at of [5, 20, 40, 150]) {
      const w = up(box(4), { off: true });
      const runs = moving(w);
      const column = doc(w).querySelector<HTMLElement>('div.nH.bkK')!;
      /** What holds Gmail's column aside, or moves it: what was written on it, and the motions that were begun and not ended. */
      const aside = (): string => `${column.getAttribute('style') ?? ''}${runs.filter((r) => r.startsWith('nH bkK translate')).length - runs.filter((r) => r === 'nH bkK ends').length}`;
      key(w, '|');
      w.sched.advance(at);
      key(w, '|');
      for (let ms = 0; ms < 1000 && w.tab.app; ms++) w.sched.advance(1);
      // From the very moment our screen is gone.
      expect([on(w), traces(w), aside(), says(w)], `after ${at} ms`).toEqual([false, [], '0', 'Turn on bundles, false']);
      w.sched.advance(2000);
      expect([on(w), traces(w), aside()], `after ${at} ms`).toEqual([false, [], '0']);
      w.dispose();
    }
  });
});
