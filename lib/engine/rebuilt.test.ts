/**
 * When a still picture is put over the email Gmail builds anew after its own
 * Undo (rebuilt.ts). The page has no layout here: where the line stands that is
 * read is said by the test (a picture in the mail stands for it). In a real
 * browser: e2e/v2-rebuilt.mjs, e2e/v2-late-pictures.mjs. With the screen around
 * it: lib/app/trip.test.ts.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { Sched } from '../sim/sched';
import { STILL_ID } from './emailStill';
import type { Env } from './env';
import { Picture } from './picture';
import { pick } from './press';
import { DUE_MS, Rebuilt, STANDS_MS } from './rebuilt';

const A: ThreadId = 'thread-f:1';

/** The email A is up beside our list, and Gmail's own Undo was pressed for another one. `style`: of the text of its message. */
function undone(style = '') {
  const sched = new Sched();
  const win = new Window();
  const doc = win.document as unknown as Document;
  doc.documentElement.setAttribute('data-tidings-stage', 'read-split');
  doc.body.innerHTML = `<div class="b8 UC bAp"><span id="link_undo">Undo</span></div><div class="nH bkK"><div class="nH"><div class="Tm"><div class="aeF"><div role="main"><h2 class="hP" data-thread-perm-id="${A}">Subject</h2><div class="adn"><div class="a3s" style="${style}"><img src="line"></div></div></div></div></div></div></div>`;
  const state = { line: 100 };
  const tops = new WeakMap<Element, number>();
  const proto = win.HTMLElement.prototype as unknown as HTMLElement;
  Object.defineProperty(proto, 'scrollTop', { configurable: true, get: function (this: Element) { return tops.get(this) ?? 0; }, set: function (this: Element, v: number) { tops.set(this, v); } });
  proto.getClientRects = function (this: HTMLElement) { return (this.style.display === 'none' ? [] : [{}]) as unknown as DOMRectList; };
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    if (this.closest<HTMLElement>('.a3s')?.style.display === 'none') return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 } as DOMRect;
    const still = this.closest('#' + STILL_ID);
    const top = this.matches('img') ? (still ? 100 : state.line) : 0;
    const off = this.matches('img, .a3s') ? (this.closest('.Tm')?.scrollTop ?? 0) : 0;
    return { top: top - off, bottom: top - off + (this.matches('img') ? 20 : 900), left: 0, right: 500, width: 500, height: this.matches('img') ? 20 : 900 } as DOMRect;
  };
  const watchers = new Set<() => void>();
  const env = {
    doc,
    now: () => sched.now,
    after: (ms: number, fn: () => void) => {
      let on = true;
      sched.after(ms, () => on && fn());
      return () => void (on = false);
    },
    watch: (_: unknown, fn: () => void) => (watchers.add(fn), () => watchers.delete(fn)),
    sizes: (_: unknown, fn: () => void) => (watchers.add(fn), () => watchers.delete(fn)),
  } as unknown as Env;
  const picture = new Picture(env, { open: () => A, up: () => A }, () => void picture.look());
  const rebuilt = new Rebuilt(env, { open: () => A, showing: () => A, changes: () => false }, picture);
  const email = doc.querySelector<HTMLElement>('.Tm')!;
  sched.advance(5000);
  pick(doc.getElementById('link_undo')!);
  return {
    sched, doc, state, picture, rebuilt, email,
    changed: () => [...watchers].forEach((fn) => fn()),
    hand: (type: string) => void email.dispatchEvent(new win.MouseEvent(type, { bubbles: true }) as unknown as Event),
    scrolled: () => void email.dispatchEvent(new win.Event('scroll') as unknown as Event),
  };
}

describe('the picture of an email that Gmail builds anew', () => {
  it('is there where the line the user reads stands elsewhere in a text that is still there, until it is back', () => {
    const u = undone();
    u.sched.advance(200);
    u.changed();
    expect(u.picture.on).toBe(false);
    u.state.line = 58;
    u.changed();
    expect(u.picture.on).toBe(true);
    u.sched.advance(500);
    expect(u.picture.on).toBe(true);
    u.state.line = 100;
    u.sched.advance(30);
    expect(u.picture.on).toBe(false);
    u.rebuilt.stop();
  });

  it('is kept for when Gmail does build it anew, where the email is still coming in as Undo is pressed: that motion is ours', () => {
    const u = undone();
    const all = u.email.querySelector<HTMLElement>('.aeF')!;
    for (const down of [18, 5]) {
      all.style.setProperty('translate', `0px ${down}px`);
      u.state.line = 100 + down;
      u.changed();
      expect(u.picture.on, `${down}px from its place`).toBe(false);
    }
    u.state.line = 63;
    u.changed();
    expect(u.picture.on).toBe(true);
    u.rebuilt.stop();
  });

  it('is not there where it was the user who moved it, nor where nothing moved', () => {
    const u = undone();
    u.changed();
    u.hand('mousedown');
    u.state.line = 58;
    u.changed();
    expect(u.picture.on).toBe(false);
    const v = undone();
    v.hand('wheel');
    v.email.scrollTop = 40;
    v.changed();
    v.scrolled();
    v.changed();
    v.sched.advance(DUE_MS + 100);
    v.changed();
    expect(v.picture.on).toBe(false);
    u.rebuilt.stop();
    v.rebuilt.stop();
  });

  it('goes as soon as an email with an attachment alone stands there again: its text is hidden for good', () => {
    const u = undone('display: none');
    u.changed();
    expect(u.picture.on).toBe(false);
    const message = u.email.querySelector('.adn')!;
    const again = message.cloneNode(true);
    message.remove();
    u.changed();
    expect(u.picture.on).toBe(true);
    u.sched.advance(100);
    expect(u.picture.on).toBe(true);
    u.email.append(again);
    u.changed();
    u.sched.advance(STANDS_MS - 1);
    expect(u.picture.on).toBe(true);
    u.sched.advance(1);
    expect(u.picture.on).toBe(false);
    u.rebuilt.stop();
  });

  it('goes only so long after the last time the email was built anew', () => {
    const u = undone();
    const anew = (): void => {
      const message = u.email.querySelector('.adn')!;
      message.replaceWith(message.cloneNode(true));
      u.changed();
    };
    anew();
    u.sched.advance(STANDS_MS - 10);
    anew();
    u.sched.advance(STANDS_MS - 1);
    expect(u.picture.on).toBe(true);
    u.sched.advance(1);
    expect(u.picture.on).toBe(false);
    u.rebuilt.stop();
  });

  it('is not there where one of the email before still is: that stays until this one can be read', () => {
    const u = undone();
    u.picture.show({ by: 'step', of: 'thread-f:2' }, {});
    u.sched.advance(200);
    u.state.line = 58;
    u.changed();
    expect([u.picture.of, u.doc.querySelectorAll(`[id="${STILL_ID}"]`).length]).toEqual(['thread-f:2', 1]);
    u.rebuilt.stop();
  });
});
