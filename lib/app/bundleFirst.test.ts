/**
 * How soon a bundle clicked in the first second of a tab has its mail, where
 * none of it is on Gmail's first page: on a page that takes as long as Gmail
 * does (lib/fakepage/page.ts), with the note of the tab before. The rules are
 * lib/core/bundleFirst.ts, and have their own test there.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_LABEL, type Facts, type ViewKey } from '../core/types';
import { HOST_ID, PANEL_ID } from '../engine/column';
import { SAYS } from '../engine/noRows';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';

// (Three pages of fifty rows, drawn in full: a scene takes a second or two of the machine.)
vi.setConfig({ testTimeout: 30_000 });

const t = (n: number): string => 'thread-f:' + n;
/** When Gmail has its list there, ms. */
const LIST = 1_300;
/** The longest such a search takes, with the way back from the one for Home before it, and a moment to draw. */
const FOUND = 780 + 200;
/** By the place in the inbox. "Far" is on the second page, "Mixed" on all three, "Near" on the first. */
const labelsAt = (i: number): string[] => (i >= 70 && i < 75 ? ['Far'] : [3, 61, 111].includes(i) ? ['Mixed'] : i === 5 ? ['Near'] : i % 3 ? ['Work'] : []);
const MAILS: Facts[] = Array.from({ length: 130 }, (_, i) => mail(t(1000 - i), labelsAt(i), { unread: false, starred: i % 20 === 0 }));
const FAR = '930 929 928 927 926';

let w: SwitchWorld;
/** Where Gmail was sent, first to last. */
let went: string[];
afterEach(() => w.dispose());

/** A tab of a browser that had one before, `at` ms after its start. */
function tab(at: number, o: SwitchOptions = {}): void {
  const before = switchWorld(MAILS, { page: 50 });
  before.sched.advance(15_000);
  before.dispose();
  w = switchWorld(MAILS, { page: 50, beside: before, firstList: LIST, ...o });
  w.sched.after(SECOND_MS + 300, () => w.gmail.signIn(ACCOUNT));
  went = [];
  w.sched.onMoment = () => {
    const at = decodeURIComponent(w.gmail.address);
    if (at !== went.at(-1)) went.push(at);
  };
  w.sched.advance(at);
}
const click = (key: ViewKey): void => w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelector<HTMLElement>(`[data-key="${key}"]`)!.click();
const rows = (): string => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => r.getAttribute(ROW)!.replace('thread-f:', '')).join(' ');
/** Every way our list stood from now on, each with the time since then. Not once does it say that there is no mail. */
function film(ms: number): { rows: string; at: number }[] {
  const seen: { rows: string; at: number }[] = [];
  for (let at = 0; at < ms; at += 5) {
    w.sched.advance(5);
    expect(w.gmail.doc.getElementById(HOST_ID)?.textContent ?? '').not.toContain(SAYS);
    if (rows() !== seen.at(-1)?.rows) seen.push({ rows: rows(), at: at + 5 });
  }
  return seen;
}

describe('a bundle clicked in the first second of a tab', () => {
  // (It took 3.2 to 4s, for its mail came with the second page.)
  it.each([
    ["before Gmail's list is there", 800, LIST - 800],
    ['while the search for Home is on its way', 1600, 0],
    ['while the further pages are read', 3600, 0],
  ])('has all its mail as soon as a search of its own is through, and never another list meanwhile: %s', (_, at, late) => {
    tab(at);
    click('label:Far');
    const seen = film(12_000);
    expect(seen.map((s) => s.rows).filter(Boolean)).toEqual([FAR]);
    expect(seen.at(-1)!.at).toBeLessThan(late + FOUND);
    expect([w.app.core.readThrough, w.app.core.rows('inbox').length, w.gmail.address]).toEqual([true, 130, 'inbox']);
  });

  it('shows what the first page has of it at once, and the rest below that', () => {
    tab(1600);
    click('label:Mixed');
    const seen = film(12_000);
    expect(seen.map((s) => s.rows)).toEqual(['997', '997 939 889']);
    expect(seen[1]!.at).toBeLessThan(FOUND);
  });

  it('"No label" has all of its mail too', () => {
    tab(1600);
    click(NO_LABEL);
    const seen = film(12_000);
    expect(seen).toHaveLength(2);
    expect(seen[1]!.rows.split(' ')).toHaveLength(MAILS.filter((f) => !f.labels.length).length);
  });

  it('another one clicked a moment later is the one that is wanted: no later than if it had been the first', () => {
    tab(1600);
    click('label:Far');
    w.sched.advance(250);
    click('label:Mixed');
    const seen = film(12_000);
    expect(seen.map((s) => s.rows).slice(-1)).toEqual(['997 939 889']);
    expect(seen.some((s) => s.rows.includes('930'))).toBe(false);
    expect(seen.at(-1)!.at).toBeLessThan(FOUND + 200);
  });

  it('what the user did before that click goes to Gmail first, and the search right after it', () => {
    tab(1600);
    w.app.core.actOn([t(999)], { type: 'archive' });
    click('label:Far');
    const seen = film(12_000);
    // (The search for Home, on its way already, comes to its end before both.)
    expect(seen.map((s) => s.rows).filter(Boolean)).toEqual([FAR]);
    expect(seen.at(-1)!.at).toBeLessThan(2_700);
    expect([w.gmail.box.get(t(999))!.inbox, went.some((h) => h.includes('label:far')), w.app.core.failures()]).toEqual([false, true, []]);
  });

  it('nothing is searched for where all of it is there already', () => {
    tab(1600);
    click('label:Near');
    film(8_000);
    expect(rows()).toBe('995');
    expect(went.join()).toContain('inbox/p3');
    expect(went.join()).not.toContain('label:near');
  });

  it('in an inbox Gmail has in tabs as well', () => {
    tab(1600, { first: (g) => void (g.divided = 'tabs') });
    click('label:Far');
    expect(film(12_000).find((s) => s.rows)).toMatchObject({ rows: FAR });
  });
});
