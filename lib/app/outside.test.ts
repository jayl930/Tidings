/**
 * What the app hears of the world around Gmail's page in a real tab, and
 * the first moment of a tab that runs the new structure.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { gmailColumn, STAGE, stageOf } from '../engine/column';
import { bootStage } from './boot';
import { browserOutside } from './outside';

/** A tab's window, with a say in whether the tab is on show. */
function tab() {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  let state = 'visible';
  Object.defineProperty(win.document, 'visibilityState', { get: () => state });
  return {
    win: win as unknown as Window & typeof globalThis,
    /** The tab comes to the front, or goes from it. */
    turn(to: 'visible' | 'hidden') {
      state = to;
      win.document.dispatchEvent(new win.Event('visibilitychange'));
    },
    say: (what: string) => win.dispatchEvent(new win.Event(what)),
  };
}

describe('the world around the page', () => {
  it('wakes the app when the tab comes to the front, is turned to, or the network is back', () => {
    const t = tab();
    let woken = 0;
    browserOutside(t.win as unknown as globalThis.Window & typeof globalThis, () => {}).onWake(() => woken++);
    t.turn('hidden');
    expect(woken).toBe(0);
    t.turn('visible');
    expect(woken).toBe(1);
    t.say('focus');
    expect(woken).toBe(2);
    t.say('online');
    expect(woken).toBe(3);
    // Nothing else is a wake.
    t.say('blur');
    t.say('offline');
    expect(woken).toBe(3);
  });

  it('says whether the tab is on show', () => {
    const t = tab();
    const outside = browserOutside(t.win as unknown as globalThis.Window & typeof globalThis, () => {});
    expect(outside.visible()).toBe(true);
    t.turn('hidden');
    expect(outside.visible()).toBe(false);
  });

  it('tells when the tab goes out of sight, and when it is on show again, until it is stopped', () => {
    const t = tab();
    const heard: boolean[] = [];
    const stop = browserOutside(t.win as unknown as globalThis.Window & typeof globalThis, () => {}).onSight((on) => void heard.push(on));
    t.turn('hidden');
    t.turn('visible');
    stop();
    t.turn('hidden');
    expect(heard).toEqual([false, true]);
  });

  it('is not heard any more once stopped', () => {
    const t = tab();
    let woken = 0;
    const stop = browserOutside(t.win as unknown as globalThis.Window & typeof globalThis, () => {}).onWake(() => woken++);
    stop();
    t.turn('hidden');
    t.turn('visible');
    t.say('focus');
    t.say('online');
    expect(woken).toBe(0);
  });
});

describe('the first moment of a tab that runs the new structure', () => {
  it("keeps Gmail's column out of sight before Gmail has drawn anything, and lets it come by itself if nothing of ours starts", () => {
    const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
    const doc = win.document as unknown as Document;
    bootStage(doc);
    expect(stageOf(doc)).toBe('boot');
    const css = doc.querySelector('style')!.textContent!;
    expect(css).toMatch(new RegExp(`html\\[${STAGE}="boot"\\] div\\.nH\\.bkK \\{ visibility: hidden; animation: [\\w-]+ 0s linear 6s forwards; \\}`));
    // Nothing of ours stands on the page yet, and nothing is asked of it.
    expect(gmailColumn(doc)).toBeNull();
    expect(doc.body.children.length).toBe(0);
    // Said twice, it is there once.
    bootStage(doc);
    expect(doc.querySelectorAll('style').length).toBe(1);
  });
});
