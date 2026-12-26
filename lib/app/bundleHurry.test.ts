/**
 * Hands that do not wait in the first seconds of a tab: one bundle clicked,
 * then another, then Home, then Enter on a row of it, all before the inbox
 * was read, at a spread of moments and paces. What is on screen at every
 * moment is what they asked for last and nothing else: its name over the
 * list, its entry marked, no row of another one, no word that there is no
 * mail, and in the end the one email they meant. (How soon a bundle clicked
 * that early has its mail is in bundleFirst.test.ts.)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME, type Facts, type ThreadId, type ViewKey } from '../core/types';
import { HOST_ID, PANEL_ID, stageOf } from '../engine/column';
import { SAYS } from '../engine/noRows';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';

vi.setConfig({ testTimeout: 60_000 });

const t = (n: number): ThreadId => 'thread-f:' + n;
/** When Gmail has its list there, ms. */
const LIST = 1_300;
/** Three pages of ten. "Far" is on the second alone, "Mixed" on all of them. Every fifth has a star. */
const labelsAt = (i: number): string[] => ([12, 14].includes(i) ? ['Far'] : [3, 13, 23].includes(i) ? ['Mixed'] : i % 3 ? ['Work'] : []);
const MAILS: Facts[] = Array.from({ length: 26 }, (_, i) => mail(t(100 - i), labelsAt(i), { unread: i % 2 === 0, starred: i % 5 === 0 }));
const HAS: Record<string, { name: string; ids: ThreadId[] }> = {
  'label:Far': { name: 'Far', ids: MAILS.filter((f) => f.labels.includes('Far')).map((f) => f.id) },
  'label:Mixed': { name: 'Mixed', ids: MAILS.filter((f) => f.labels.includes('Mixed')).map((f) => f.id) },
  [HOME]: { name: 'Home', ids: MAILS.filter((f) => f.starred).map((f) => f.id) },
};

let w: SwitchWorld;
afterEach(() => w.dispose());

const doc = (): Document => w.gmail.doc;
const rows = (): ThreadId[] => [...doc().querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => r.getAttribute(ROW)!);
const entry = (key: ViewKey): HTMLElement | null => doc().getElementById(PANEL_ID)?.shadowRoot?.querySelector<HTMLElement>(`[data-key="${key}"]`) ?? null;
const reads = (): boolean => /^read/.test(stageOf(doc()) ?? '');

/** The user's last word, and what must hold of the screen from then on. */
let wish: ViewKey;
/** The email they asked for: the one under the cursor as they pressed the key, or the first there is where there was none yet. */
let meant: ThreadId | null;
/** When the email was up. */
let up: number | null;

/** The page goes on for so long, and is looked at every 5 ms. */
function goesOn(ms: number, when: string): void {
  for (let at = 0; at < ms; at += 5) {
    w.sched.advance(5);
    const is = `${when}, ${at + 5} ms after`;
    const { name, ids } = HAS[wish]!;
    expect(doc().getElementById(HOST_ID)?.textContent ?? '', is).not.toContain(SAYS);
    expect(rows().filter((id) => !ids.includes(id)), is).toEqual([]);
    if (reads()) up ??= w.sched.now;
    if (reads()) expect([w.gmail.opened, w.app.core.view.open], is).toEqual([meant, meant]);
    else {
      expect(doc().querySelector('.tidings-head')?.shadowRoot?.querySelector('h1')?.textContent, is).toBe(name);
      expect(doc().getElementById(PANEL_ID)!.shadowRoot!.querySelector('.on[data-key]')?.getAttribute('data-key'), is).toBe(wish);
    }
  }
}

function click(key: ViewKey): void {
  entry(key)!.click();
  wish = key;
}

function enter(): void {
  const { cursor } = w.app.core.view;
  meant = rows().includes(cursor!) ? cursor : HAS[HOME]!.ids[0]!;
  const win = doc().defaultView!;
  for (const type of ['keydown', 'keyup']) doc().body.dispatchEvent(new win.KeyboardEvent(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }) as unknown as Event);
}

/** A tab of a browser that had one before, in which the first click comes `at` ms after its start, and each of the next `gap` ms after the one before. */
function hurries(at: number, gap: number, o: SwitchOptions = {}): number {
  const before = switchWorld(MAILS, { page: 10, ...o });
  before.sched.advance(15_000);
  before.dispose();
  w = switchWorld(MAILS, { page: 10, ...o, beside: before, firstList: LIST });
  w.sched.after(SECOND_MS + 200, () => w.gmail.signIn(ACCOUNT));
  [wish, meant, up] = [HOME, null, null];
  const start = w.sched.now;
  w.sched.advance(at);
  click('label:Far');
  goesOn(gap, 'the first bundle');
  click('label:Mixed');
  goesOn(gap, 'the second one');
  click(HOME);
  goesOn(gap, 'Home');
  enter();
  const pressed = w.sched.now;
  goesOn(8_000, 'Enter');
  return Math.max(pressed, start + LIST);
}

describe('a bundle, another one, Home and Enter in the first seconds of a tab', () => {
  const PACES = [30, 120, 350, 800];
  it.each([500, 900, 1_250, 1_400, 1_800, 2_300, 3_000].flatMap((at) => PACES.map((gap) => [at, gap] as const)))('from %i ms on, %i ms apart: what is on screen is what was asked for last, and the email is the one they meant', (at, gap) => {
    const ready = hurries(at, gap, { split: at % 200 === 100 });
    // (Home's own search goes before the inbox, though that is being read: it took up to 5.2s from the key.)
    expect(up! - ready).toBeLessThan(3_200);
    expect([reads(), w.gmail.opened, w.app.core.commands.failures]).toEqual([true, meant, []]);
    // Nothing else came up in Gmail's reader, and nothing was done to any mail but reading that one.
    expect(MAILS.filter((f) => JSON.stringify(w.gmail.box.get(f.id)) !== JSON.stringify(f)).map((f) => f.id).filter((id) => id !== meant)).toEqual([]);
    // Closed, Home is there as it was, and the rest of the inbox comes to be known behind it.
    w.app.core.close();
    goesOn(8_000, 'closed');
    expect([rows(), w.app.core.readThrough, w.app.core.rows('inbox').length]).toEqual([HAS[HOME]!.ids, true, MAILS.length]);
  });
});
