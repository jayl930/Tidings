/**
 * An email that is closed and opened again in the next moment is there at
 * once, as a picture (reopen.ts), on the whole app. How it looks, frame by
 * frame: e2e/v2-give-way.mjs.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { LONG_MS } from './reading';
import { KEPT_MS, WAIT_MS } from './reopen';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';

let world: AppWorld | null = null;
afterEach(() => (world?.dispose(), (world = null)));

/** Six emails, the first of them up, at rest. */
function tab(o: AppWorldOptions = {}) {
  const w = (world = appWorld([6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, ...o, quirks: { bySelf: 0, ...o.quirks } }));
  const { doc } = w.gmail;
  w.sched.advance(10_000);
  const key = (...keys: string[]): void => {
    for (const k of keys) for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
  };
  key('Enter');
  w.sched.advance(4000);
  const still = (): HTMLElement | null => doc.getElementById(STILL_ID);
  /** What stands there: the word of the stage, and the email that is seen. */
  const sees = (): string => {
    const stage = doc.documentElement.getAttribute(STAGE)!;
    return `${stage}${stage !== 'read-split' ? '' : still() ? ` picture of ${still()!.querySelector('h2.hP')!.textContent!.slice(-1)}` : ` ${num(w.app.engine.showing())}`}`;
  };
  /** That over the next `ms`, each once. */
  const over = (ms: number): string[] => {
    const seen = [sees()];
    for (let i = 0; i < ms; i += 5) {
      w.sched.advance(5);
      if (sees() !== seen.at(-1)) seen.push(sees());
    }
    return seen;
  };
  return { w, doc, key, still, sees, over };
}

describe('an email that is closed and opened again', () => {
  it('is there at once, and stays until Gmail has it again', () => {
    for (const gap of [20, 300, 1500]) {
      const s = tab();
      s.key('Escape');
      expect([s.sees(), s.still()]).toEqual(['list', null]);
      s.w.sched.advance(gap);
      s.key('Enter');
      expect(s.over(3000), `${gap}`).toEqual(['read-split picture of 6', 'read-split 6']);
      expect([num(s.w.gmail.opened), num(s.w.app.core.view.open)]).toEqual(['6', '6']);
      // Nothing on it is found for Gmail's own.
      s.w.dispose();
    }
  });

  it('nothing on the picture is found for what is Gmail\'s', () => {
    const s = tab();
    s.key('Escape');
    s.w.sched.advance(300);
    s.key('Enter');
    expect(s.still()!.querySelectorAll('[role="main"], [act], [gh], [data-thread-perm-id], [id]')).toHaveLength(0);
  });

  it('not when it was closed longer ago, nor another email', () => {
    const s = tab();
    s.key('Escape');
    s.w.sched.advance(KEPT_MS + 20);
    s.key('Enter');
    expect(s.over(3000)).toEqual(['list', 'read-split 6']);
    s.key('Escape');
    s.w.sched.advance(300);
    s.key('j', 'Enter');
    expect(s.over(3000)).toEqual(['list', 'read-split 5']);
  });

  it('not where anything about it has changed since', () => {
    const s = tab();
    s.key('Escape');
    s.w.sched.advance(300);
    s.key('s', 'Enter');
    expect(s.over(4000).filter((x) => x.includes('picture'))).toEqual([]);
    expect(num(s.w.gmail.opened)).toBe('6');
  });

  it('what is known of it is only said in another way: the picture stands there', () => {
    const s = tab();
    const { core } = s.w.app;
    const facts = core.facts.bind(core);
    let more: Partial<Facts> = { labels: ['One', 'Two'] };
    core.facts = (id) => ({ ...facts(id)!, ...more });
    // (Nor is a box in the way that Gmail has ready there, out of sight.)
    const box = s.doc.createElement('textarea');
    box.getClientRects = () => [] as unknown as DOMRectList;
    s.doc.querySelector('div[role="main"] div.bh')!.append(box);
    s.key('Escape');
    s.w.sched.advance(300);
    more = { labels: ['Two', 'One'], trash: false, star: null };
    s.key('Enter');
    expect(s.sees()).toBe('read-split picture of 6');
  });

  it('nor where a reply was being written in it', () => {
    const s = tab();
    const box = s.doc.createElement('div');
    box.setAttribute('contenteditable', 'true');
    s.doc.querySelector('div[role="main"] div.bh')!.append(box);
    s.key('Escape');
    s.w.sched.advance(300);
    s.key('Enter');
    expect(s.over(4000).filter((x) => x.includes('picture'))).toEqual([]);
  });

  it('Gmail does not bring it: our list is back after a while', () => {
    const s = tab();
    s.key('Escape');
    s.w.sched.advance(500);
    s.w.gmail.quirks.refused = 1;
    s.key('Enter');
    expect(s.over(WAIT_MS - 20)).toEqual(['read-split picture of 6']);
    s.w.sched.advance(30);
    expect(s.sees()).not.toContain('picture');
  });

  it('a key on the picture is about that email. Closed, the picture is gone. Gone on from, it stays until the next one is there, pale once that takes long', () => {
    for (const [k, then, open] of [['Escape', ['list'], '-'], ['j', ['read-split picture of 6', 'read-split 5'], '5']] as const) {
      const s = tab();
      s.key('Escape');
      s.w.sched.advance(500);
      s.key('Enter');
      s.w.sched.advance(20);
      expect(s.sees()).toBe('read-split picture of 6');
      s.w.gmail.newAfter = [900, 900];
      s.key(k);
      expect(num(s.w.app.core.view.open)).toBe(open);
      const pale = (): boolean => !!s.still()?.querySelector('[style*="opacity: 0.4"]');
      expect([pale(), !!s.still()]).toEqual([false, k === 'j']);
      s.w.sched.advance(LONG_MS + 5);
      expect(pale()).toBe(k === 'j');
      expect(s.over(4000)).toEqual(then);
      expect(num(s.w.gmail.opened)).toBe(open);
      s.w.dispose();
    }
  });
});
