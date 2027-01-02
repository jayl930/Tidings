/**
 * A click on Gmail's Back over an email beside our list does what the left
 * arrow does (lib/engine/backButton.ts), with the whole app on the stand-in
 * for Gmail's page.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { STILL_ID } from '../engine/emailStill';
import { readersButton } from '../fakepage/hands';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** The second of three is up. */
function reads(split: boolean): AppWorld {
  const w = appWorld([3, 2, 1].map((n) => mail(t(n), [], { unread: false })), { split, quirks: { bySelf: 0 } });
  worlds.push(w);
  w.sched.advance(20_000);
  w.app.core.open(t(2));
  w.sched.advance(4000);
  expect(w.gmail.opened).toBe(t(2));
  return w;
}
/** The mouse on Back. Which of it Gmail gets to hear. */
function back(w: AppWorld, button = 0): string[] {
  const { doc } = w.gmail;
  const heard: string[] = [];
  const el = readersButton(w.gmail, '19')!;
  const types = ['mousedown', 'mouseup', 'click'];
  for (const type of types) el.addEventListener(type, () => heard.push(type));
  w.gmail.byUser(() => {
    for (const type of types) el.dispatchEvent(new (doc.defaultView!.MouseEvent)(type, { button, bubbles: true, cancelable: true }) as unknown as Event);
  });
  return heard;
}

describe("Gmail's Back over an email", () => {
  it('beside our list closes it in the step of the click, and Gmail is led back after it', () => {
    const w = reads(true);
    expect(back(w)).toEqual([]);
    expect([w.app.core.view.open, w.app.core.view.cursor, w.app.core.view.zone]).toEqual([null, t(2), 'list']);
    w.sched.advance(4000);
    expect([w.gmail.opened, w.app.core.view.open]).toEqual([null, null]);
    expect(w.app.core.rows('inbox')).toEqual([t(3), t(2), t(1)]);
  });

  it('is Gmail\'s where the email has the page to itself, and leads back as well', () => {
    const w = reads(false);
    expect(back(w)).toEqual(['mousedown', 'mouseup', 'click']);
    w.sched.advance(4000);
    expect([w.gmail.opened, w.app.core.view.open]).toEqual([null, null]);
  });

  it("is Gmail's with a menu of Gmail's up, which it closes with that", () => {
    const w = reads(true);
    w.gmail.doc.body.insertAdjacentHTML('beforeend', '<div role="menu"><div role="menuitem">Mute</div></div>');
    w.gmail.doc.body.lastElementChild!.getBoundingClientRect = () => ({ height: 40, width: 100 }) as DOMRect;
    expect(back(w)).toEqual(['mousedown', 'mouseup', 'click']);
  });

  it('closes the next email too while the picture of the one before it still stands there', () => {
    const w = reads(true);
    w.app.core.move(1);
    w.sched.advance(20);
    const el = w.gmail.doc.querySelector(`#${STILL_ID} [data-tidings-back]`);
    expect(el).not.toBeNull();
    for (const type of ['mousedown', 'mouseup', 'click']) el!.dispatchEvent(new (w.gmail.doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event);
    expect(w.app.core.view.open).toBeNull();
    w.sched.advance(4000);
    expect([w.gmail.opened, w.app.core.view.open]).toEqual([null, null]);
  });

  it('with another button of the mouse does not close it', () => {
    const w = reads(true);
    back(w, 2);
    expect(w.app.core.view.open).toBe(t(2));
  });
});
