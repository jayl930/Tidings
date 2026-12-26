/**
 * Gmail's menu Move to as the user opens it themselves, with Gmail's button or
 * its key over an email (closed.ts). Closed too soon after it came Gmail puts it
 * back on show by itself, and then nothing the user did took it away any more:
 * neither Escape nor the mouse beside it, nor going on to another email (random
 * use, seeds 920,paged, 929, 929,calm and 931).
 */
import { describe, expect, it } from 'vitest';
import { labelView, type ThreadId } from '../../core/types';
import { readersButton } from '../../fakepage/hands';
import { appWorld, type AppWorld } from '../../fakepage/world';
import { mail } from '../../sim/world';
import { inView } from '../came';
import { stageOf } from '../column';
import { AWAY, isList, mainView } from '../dom';
import { COMES_MS } from './closed';

const t = (n: number): ThreadId => 'thread-f:' + n;
const doc = (w: AppWorld): Document => w.gmail.doc;
const button = (w: AppWorld): HTMLElement => readersButton(w.gmail, 'Move to')!;
const menu = (w: AppWorld): HTMLElement => doc(w).querySelector<HTMLElement>('body > .aX2')!;

/** An email is up, beside our list or alone. */
function reading(split = true): AppWorld {
  const w = appWorld([3, 2, 1].map((n) => mail(t(n), ['A'], { unread: false })), { split, quirks: { bySelf: 0 } });
  w.gmail.keys = w.gmail.moves = true;
  w.sched.advance(5_000);
  w.app.core.open(t(3));
  w.sched.advance(3_000);
  expect([w.gmail.opened, w.app.core.view.open]).toEqual([t(3), t(3)]);
  return w;
}
function mouse(w: AppWorld, el: Element): void {
  const win = doc(w).defaultView!;
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, composed: true }) as unknown as Event);
}
function key(w: AppWorld, k: string, more: { isComposing?: boolean } = {}): void {
  const win = doc(w).defaultView!;
  const n = k === 'Escape' ? 27 : k.toUpperCase().charCodeAt(0);
  for (const type of ['keydown', ...(k.length === 1 ? ['keypress'] : []), 'keyup']) {
    const e = new win.KeyboardEvent(type, { key: k, keyCode: type === 'keypress' ? k.charCodeAt(0) : n, bubbles: true, cancelable: true, composed: true });
    if (more.isComposing) Object.defineProperty(e, 'isComposing', { value: true });
    (doc(w).activeElement ?? doc(w).body).dispatchEvent(e as unknown as Event);
  }
}
/** It is seen at some moment from now on, or has the keys. */
function seen(w: AppWorld, ms: number): string[] {
  const out = new Set<string>();
  for (let i = 0; i < ms; i++) {
    w.sched.advance(1);
    if (inView(menu(w))) out.add(`seen after ${i + 1}ms`);
    if (menu(w).contains(doc(w).activeElement)) out.add(`the keys after ${i + 1}ms`);
  }
  return [...out].slice(0, 3);
}
const opens: Record<string, (w: AppWorld) => void> = { 'its button': (w) => mouse(w, button(w)), 'its key': (w) => key(w, 'v') };

describe("the user's own Move to, over an email", () => {
  it.each(Object.keys(opens))('closed by an Escape a moment after it came, it stays closed, and opens as ever the next time (%s)', (by) => {
    for (const split of [true, false]) {
      const w = reading(split);
      for (const ms of [0, 30, 60, 140, 400]) {
        opens[by]!(w);
        w.sched.advance(25 + ms);
        const at = [split, ms];
        expect([at, inView(menu(w)), menu(w).contains(doc(w).activeElement)]).toEqual([at, true, true]);
        key(w, 'Escape');
        w.sched.advance(1);
        expect([at, seen(w, 500)]).toEqual([at, []]);
        // (The Escape was the menu's, and the email is still up.)
        expect([at, w.app.core.view.open]).toEqual([at, t(3)]);
      }
      opens[by]!(w);
      w.sched.advance(3_000);
      expect([split, inView(menu(w)), menu(w).contains(doc(w).activeElement)]).toEqual([split, true, true]);
      w.dispose();
    }
  });

  it('one that stands there all the same goes at the next Escape, and at the mouse beside it', () => {
    for (const how of ['Escape', 'mouse']) {
      const w = reading();
      opens['its button']!(w);
      w.sched.advance(30);
      // (Gmail does not hear this Escape as we do: nobody closed it but Gmail.)
      menu(w).style.display = '';
      const page = menu(w).cloneNode(true) as HTMLElement;
      menu(w).replaceWith(page);
      if (how === 'Escape') {
        page.querySelector('input')!.focus();
        key(w, 'Escape');
      } else mouse(w, doc(w).body);
      w.sched.advance(1);
      expect([how, inView(page), page.hasAttribute(AWAY)]).toEqual([how, false, true]);
      w.dispose();
    }
  });

  it('put away, it is not seen at a v that is not for it: over our list while Gmail is behind it for a change, and where none of its menus comes of it', () => {
    const w = reading();
    opens['its button']!(w);
    w.sched.advance(60);
    key(w, 'Escape');
    w.sched.advance(200);
    expect(menu(w).style.display).not.toBe('none');
    // (Gmail's keys are turned off.)
    w.gmail.keys = false;
    key(w, 'v');
    w.sched.advance(COMES_MS);
    expect(seen(w, 300)).toEqual([]);
    // An email that was archived comes back, a while after another change: Gmail is sent to it for that, and our list stands in front.
    w.app.core.act({ type: 'archive' }, 'list');
    w.sched.advance(3_000);
    w.app.core.act({ type: 'star', on: true });
    w.sched.advance(3_000);
    w.app.core.show(labelView('A'), 'panel');
    w.sched.advance(500);
    for (const k of ['z', 'z']) key(w, k);
    let away = 0;
    for (let i = 0; i < 120; i++) {
      if (!isList(mainView(doc(w))!) && stageOf(doc(w))!.startsWith('list')) away++;
      key(w, 'v');
      expect([i, inView(menu(w)), seen(w, 25)]).toEqual([i, false, []]);
    }
    expect(away).toBeGreaterThan(0);
    w.dispose();
  });

  it('an Escape while a syllable is being put together in its box is for that: the menu stays', () => {
    const w = reading();
    opens['its key']!(w);
    w.sched.advance(200);
    const box = menu(w).querySelector('input')!;
    box.addEventListener('keydown', (e) => e.isComposing && e.stopPropagation());
    key(w, 'Escape', { isComposing: true });
    w.sched.advance(300);
    expect([inView(menu(w)), menu(w).hasAttribute(AWAY)]).toEqual([true, false]);
    w.dispose();
  });

  it('what is picked in it is done, and the menu opens again at once after that', () => {
    const w = reading();
    w.gmail.labels = ['A'];
    opens['its button']!(w);
    w.sched.advance(30);
    mouse(w, [...menu(w).querySelectorAll('.J-N')].find((x) => x.textContent!.trim() === 'Trash')!);
    w.sched.advance(2_000);
    expect(w.gmail.box.get(t(3))!.trash).toBe(true);
    w.app.core.open(t(2));
    w.sched.advance(2_000);
    opens['its button']!(w);
    w.sched.advance(30);
    expect([inView(menu(w)), menu(w).hasAttribute(AWAY)]).toEqual([true, false]);
    // (Its button closes it, and opens it again.)
    mouse(w, button(w));
    w.sched.advance(30);
    if (!inView(menu(w))) mouse(w, button(w));
    w.sched.advance(30);
    expect([inView(menu(w)), menu(w).hasAttribute(AWAY)]).toEqual([true, false]);
    w.dispose();
  });
});
