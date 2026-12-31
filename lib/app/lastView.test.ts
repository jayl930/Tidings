/**
 * F5: the tab comes up on the screen it was on (lib/app/lastView.ts). In a real
 * browser: e2e/v2-same-screen.mjs.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { allView, HOME, INBOX, labelView, type Facts, type ThreadId, type ViewKey } from '../core/types';
import { HOST_ID, STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { lastView, sameTab, VIEW_NOTE } from './lastView';
import { STEPS_NOTE } from './steps';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null | undefined): string => id?.slice(9) ?? '-';
/** Work has the odd ones, Bills the fours. */
const MAILS: Facts[] = Array.from({ length: 12 }, (_, i) => 12 - i).map((n) => mail(t(n), [...(n % 2 ? ['Work'] : []), ...(n % 4 ? [] : ['Bills'])]));
const WORK = labelView('Work');

const worlds: SwitchWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(o: SwitchOptions = {}): SwitchWorld {
  const w = switchWorld(MAILS.map((f) => ({ ...f })), { split: true, ...o });
  worlds.push(w);
  w.sched.after(SECOND_MS + 100, () => w.gmail.signIn(ACCOUNT));
  return w;
}
/** A tab that has been there for a while, on this screen with the cursor on this mail, or with it up. */
function on(key: ViewKey, cursor: number | null, open = false, o: SwitchOptions = {}): SwitchWorld {
  const w = tab(o);
  w.sched.advance(15_000);
  w.app.core.show(key);
  w.sched.advance(1_000);
  if (cursor !== null) w.app.core.point(t(cursor));
  if (open) w.app.core.open(t(cursor!));
  w.sched.advance(3_000);
  return w;
}
/** F5. */
function anew(was: SwitchWorld, o: SwitchOptions = {}): SwitchWorld {
  was.dispose();
  return tab({ anew: was, ...o });
}
const header = (w: SwitchWorld): string => {
  const root = [...w.gmail.doc.querySelectorAll(`#${HOST_ID} > .tidings-head`)].map((x) => x.shadowRoot)[0];
  const dot = root?.querySelector<HTMLElement>('.bh-dot');
  return root?.querySelector('h1') ? [root.querySelector('h1')!.textContent, dot?.style.getPropertyValue('--sw'), root.querySelector('.bh-new')?.textContent, root.querySelector('.bh-tab.on:not([data-part="inbox"])')?.textContent].filter((x) => x).join(' ') : '';
};
const rows = (w: SwitchWorld): string => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => num(r.getAttribute(ROW))).join(' ');
const at = (w: SwitchWorld): string => `${w.app.core.view.key} ${num(w.app.core.view.cursor)} ${num(w.app.core.view.open)}`;
/** All that is seen of our list from the first moment on, each once. */
function film(w: SwitchWorld, ms = 12_000): string[] {
  const seen: string[] = [];
  for (let i = 0; i < ms; i += 2) {
    const now = header(w) && `${header(w)} | ${rows(w)}`;
    if (now && now !== seen.at(-1)) seen.push(now);
    w.sched.advance(2);
  }
  return seen;
}

describe('a tab that is loaded anew', () => {
  it('on a bundle has it on show from its first frame on, with the cursor on the same mail', () => {
    const w = anew(on(WORK, 5));
    const seen = film(w);
    expect(seen.filter((s) => !s.startsWith('Work #ddd'))).toEqual([]);
    expect(seen.filter((s) => s.includes('All clear'))).toEqual([]);
    expect(seen.at(-1)).toMatch(/\| 11 9 7 5 3 1$/);
    expect(at(w)).toBe(`${WORK} 5 -`);
  });

  it('on the whole inbox has that on show, and on Home, Home', () => {
    for (const [key, name] of [[INBOX, 'Inbox'], [HOME, 'Home']] as const) {
      const w = anew(on(key, null));
      expect(film(w).filter((s) => !s.startsWith(name)), name).toEqual([]);
      expect(w.app.core.view.key).toBe(key);
    }
  });

  it('with an email up has the bundle it was opened from beside it', () => {
    const was = on(WORK, 7, true);
    const w = anew(was, { at: `inbox/${gmailLongId(t(7))}` });
    const seen = film(w);
    expect(seen.filter((s) => !s.startsWith('Work #ddd'))).toEqual([]);
    expect([at(w), w.gmail.doc.documentElement.getAttribute(STAGE), rows(w)]).toEqual([`${WORK} 7 7`, 'read-split', '11 9 7 5 3 1']);
  });

  it('on "View all" of a bundle has all of its mail on show again, and with an email of it up the bundle beside that', () => {
    const w = anew(on(allView('Work'), 5));
    expect(film(w).filter((s) => !s.startsWith('Work #ddd All'))).toEqual([]);
    expect([w.app.core.view.key, rows(w)]).toEqual([allView('Work'), '11 9 7 5 3 1']);
    const x = anew(on(allView('Work'), 5, true), { at: `inbox/${gmailLongId(t(5))}` });
    x.sched.advance(12_000);
    expect(at(x)).toBe(`${WORK} 5 5`);
  });

  it('is on the next mail of the bundle where the other is not in it any more, and where the user has gone on meanwhile they stay', () => {
    const was = on(WORK, 5);
    const w = anew(was);
    w.gmail.box.get(t(5))!.inbox = false;
    w.sched.advance(12_000);
    expect(at(w)).toBe(`${WORK} 3 -`);
    const x = anew(on(WORK, 5));
    x.sched.advance(SECOND_MS + 50);
    x.app.core.show(labelView('Bills'));
    x.sched.advance(12_000);
    expect(at(x)).toBe(`${labelView('Bills')} 12 -`);
  });

  it('a new tab, also one the browser copied, begins on Home', () => {
    const was = on(WORK, 5);
    const w = tab({ beside: was });
    expect(film(w).filter((s) => !s.startsWith('Home'))).toEqual([]);
    for (const [how, kept] of [['reload', true], ['back_forward', true], ['navigate', false], ['prerender', false], [undefined, false]] as const) {
      const own = new Map([[VIEW_NOTE, 'x']]);
      sameTab(() => ({ getItem: () => null, setItem: () => {}, removeItem: (key) => void own.delete(key) }), how);
      expect(own.size === 1, String(how)).toBe(kept);
    }
  });

  it("a label's name is in the tab's own storage alone, and what is there from elsewhere is no note", () => {
    const was = on(WORK, 5);
    expect([...was.own].filter(([, v]) => v.includes('Work')).map(([k]) => k)).toEqual([VIEW_NOTE, STEPS_NOTE]);
    expect([...was.site].filter(([, v]) => v.includes('Work'))).toEqual([]);
    const read = (value: string | null) => lastView(() => ({ getItem: () => value, setItem: () => {}, removeItem: () => {} })).read();
    for (const bad of [null, '', '{', '[]', '{"key":3}', '{"key":"home","kind":"other","name":"x"}', '{"key":"","kind":"home","name":"x"}']) expect(read(bad), String(bad)).toBeNull();
    const blocked = lastView(() => {
      throw new Error('denied');
    });
    expect(blocked.read()).toBeNull();
    expect(() => blocked.keep({ key: HOME, cursor: null, bundle: { kind: 'home', name: 'Home', color: '' } })).not.toThrow();
  });
});
