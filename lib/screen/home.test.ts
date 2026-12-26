/**
 * Home on screen, as the user has it, with everything behind it on Gmail's
 * page (lib/fakepage): what the keys and the buttons of its rows do there,
 * and where the screen goes when a bundle has nothing left, now that Home is
 * the panel's first entry and the whole inbox has none. (What is on Home is
 * tried in lib/core/onHome.test.ts, how its cards are drawn in
 * lib/engine/cards.test.ts, and where a tab starts in
 * lib/app/homeSearch.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, PANEL_ID, STAGE } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
/** Newest first. On Home: 9, 5 and 4 have a star, 6 is important. Work: 9, 7, 2. News: 8, 5. Club: 4 alone. No label: 6, 3. */
const MAILS: Facts[] = [
  mail(t(9), ['Work'], { starred: true }),
  mail(t(8), ['News']),
  mail(t(7), ['Work']),
  mail(t(6), [], { important: true }),
  mail(t(5), ['News'], { starred: true }),
  mail(t(4), ['Club'], { starred: true }),
  mail(t(3)),
  mail(t(2), ['Work']),
];

/** A tab that starts on Home, at rest, with nothing reaching Gmail's list by itself. */
function up(o: AppWorldOptions = {}, mails: readonly Facts[] = MAILS): AppWorld {
  const w = appWorld(mails, { home: true, ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(10_000);
  return w;
}

const host = (w: AppWorld): HTMLElement => w.gmail.doc.getElementById(HOST_ID)!;
const stage = (w: AppWorld): string | null => w.gmail.doc.documentElement.getAttribute(STAGE);
const ours = (w: AppWorld): HTMLElement[] => [...host(w).querySelectorAll<HTMLElement>(`[${ROW}]`)];
const row = (w: AppWorld, n: number): HTMLElement => ours(w).find((r) => r.getAttribute(ROW) === t(n))!;
/** The rows of our list by their conversations, top to bottom, with a star on the one the cursor is on. */
const rows = (w: AppWorld): string => ours(w).map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');
/** The cards, each by its heading. */
const cards = (w: AppWorld): string =>
  [...host(w).querySelectorAll<HTMLElement>('.tidings-card')]
    .filter((c) => c.style.display !== 'none')
    .map((c) => [...c.querySelectorAll('[role="heading"] > *')].map((x) => x.textContent).join(' '))
    .join(', ');
const chips = (w: AppWorld, n: number): string => [...row(w, n).querySelectorAll('.at')].map((c) => c.getAttribute('title')).join(' ');
const panelRoot = (w: AppWorld): ShadowRoot => w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!;
/** The entries of the panel with their counts, the one that is lit in brackets, and whether the keys are there. */
const panel = (w: AppWorld): string => {
  const all = [...panelRoot(w).querySelectorAll('.bun')].map((el) => {
    const said = `${el.getAttribute('data-key')!.replace('label:', '')}:${el.querySelector('.c')?.textContent ?? ''}`;
    return el.classList.contains('on') ? `[${said}]` : said;
  });
  return all.join(' ') + (panelRoot(w).querySelector('aside')!.classList.contains('focused') ? ', keys' : '');
};
const headRoot = (w: AppWorld): ShadowRoot => host(w).querySelector('.tidings-head')!.shadowRoot!;
const header = (w: AppWorld): string => headRoot(w).querySelector('h1')!.textContent!;
/** The buttons of the header, by what they say they do. */
const buttons = (w: AppWorld): string => [...headRoot(w).querySelectorAll('button')].map((b) => b.getAttribute('aria-label')).join(', ');
/** The changes Gmail made, in order. */
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`).join(', ');
const reads = (w: AppWorld): string => num(w.app.core.view.open);

/** The user presses a key, and holds it down for so many more. True: Gmail got to hear of it. */
function key(w: AppWorld, k: string, held = 0): boolean {
  const { doc } = w.gmail;
  const win = doc.defaultView!;
  let heard = false;
  const hear = (): void => void (heard = true);
  const types = ['keydown', 'keypress', ...Array.from({ length: held }, () => ['keydown', 'keypress']).flat(), 'keyup'];
  for (const type of new Set(types)) doc.body.addEventListener(type, hear);
  types.forEach((type, i) => doc.body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, shiftKey: /^[A-Z]$/.test(k), repeat: i > 1 && type !== 'keyup', bubbles: true, cancelable: true }) as unknown as Event));
  for (const type of new Set(types)) doc.body.removeEventListener(type, hear);
  return heard;
}
function click(w: AppWorld, el: Element): void {
  const win = w.gmail.doc.defaultView!;
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }) as unknown as Event);
}
/** The words that say what is on show while the clock runs for `ms`, each once for as long as it stands. */
function stages(w: AppWorld, ms: number): string[] {
  const seen: string[] = [];
  for (let i = 0; i <= ms; i += 10) {
    const now = `${stage(w)} ${num(w.gmail.onShow === 'reader' ? w.gmail.opened : null)}`;
    if (seen.at(-1) !== now) seen.push(now);
    w.sched.advance(10);
  }
  return seen;
}

/** The pages of a test are let go of only once the event loop has gone round. */
afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('with Home on screen and the keys in the panel', () => {
  it('e and d do nothing, whatever is on it and however long they are held, and Gmail gets neither; there are no buttons for all of it, and the arrows go on from it', () => {
    const w = up();
    key(w, 'ArrowLeft');
    expect([panel(w), header(w), buttons(w), rows(w)]).toEqual(['[home:4] Work:3 News:2 Club:1 nolabel:2, keys', 'Home', '', '9 5 4 6']);
    for (const k of ['e', 'd', '#']) expect(key(w, k, 3), k).toBe(false);
    w.sched.advance(3000);
    expect([did(w), panel(w), rows(w)]).toEqual(['', '[home:4] Work:3 News:2 Club:1 nolabel:2, keys', '9 5 4 6']);
    key(w, 'ArrowDown');
    expect([panel(w), buttons(w), rows(w)]).toEqual(['home:4 [Work:3] News:2 Club:1 nolabel:2, keys', 'Archive all, Trash all', '9 7 2']);
    key(w, 'ArrowUp');
    expect([panel(w), buttons(w)]).toEqual(['[home:4] Work:3 News:2 Club:1 nolabel:2, keys', '']);
    w.dispose();
  });
});

describe('the last bundle that had something in it is cleared', () => {
  /** Mail with no label is not listed, so the panel has nothing below Home once Club is empty. Home has some: 3 has a star. */
  const LAST = [mail(t(4), ['Club']), mail(t(3), [], { starred: true }), mail(t(2))];
  const start = (): AppWorld => {
    const w = up({ settings: { showNoLabel: false } }, LAST);
    key(w, 'ArrowLeft');
    key(w, 'ArrowDown');
    expect([panel(w), rows(w)]).toEqual(['home:1 [Club:1], keys', '4']);
    key(w, 'e');
    return w;
  };

  it('the whole inbox is on screen and not Home, with no entry lit and the keys still in the panel: a second press clears nothing, and one step down lands on Home', () => {
    const w = start();
    expect([panel(w), header(w), buttons(w), rows(w)]).toEqual(['home:1, keys', 'Inbox', '', '3 2']);
    for (const k of ['e', 'd']) expect(key(w, k), k).toBe(false);
    w.sched.advance(3000);
    expect([did(w), rows(w)]).toEqual(['archive 4', '3 2']);
    key(w, 'ArrowDown');
    expect([panel(w), header(w), rows(w)]).toEqual(['[home:1], keys', 'Home', '3']);
    w.dispose();
  });

  it('z has it on screen again, lit, with the keys where they were', () => {
    for (const ms of [0, 400, 5000]) {
      const w = start();
      w.sched.advance(ms);
      expect(key(w, 'z'), `${ms}ms`).toBe(false);
      expect([panel(w), header(w), rows(w)], `${ms}ms`).toEqual(['home:1 [Club:1], keys', 'Club', '4']);
      w.sched.advance(6000);
      expect([panel(w), w.gmail.box.get(t(4))!.inbox], `${ms}ms`).toEqual(['home:1 [Club:1], keys', true]);
      w.dispose();
    }
  });
});

describe('a bundle emptied from Home', () => {
  it('by the button of its only row: the bundle goes from the panel, and Home stays where it is, with that row on it', () => {
    const w = up();
    click(w, row(w, 4).querySelector('li.brq')!);
    expect([panel(w), header(w), rows(w), chips(w, 4)]).toEqual(['[home:4] Work:3 News:2 nolabel:2', 'Home', '9* 5 4 6', 'Club']);
    w.sched.advance(5000);
    expect([did(w), panel(w), rows(w), chips(w, 4)]).toEqual(['archive 4', '[home:4] Work:3 News:2 nolabel:2', '9* 5 4 6', 'Club']);
    key(w, 'z');
    expect([panel(w), rows(w), chips(w, 4)]).toEqual(['[home:4] Work:3 News:2 Club:1 nolabel:2', '9 5 4* 6', 'Inbox Club']);
    w.dispose();
  });

  it('by deleting the last row on Home, too: Home stays on screen with nothing on it, and z has both back', () => {
    const w = up({}, [mail(t(4), ['Club'], { starred: true }), mail(t(3), ['Work']), mail(t(2), ['Work'])]);
    expect([panel(w), rows(w), cards(w)]).toEqual(['[home:1] Work:2 Club:1', '4*', 'Starred 1']);
    click(w, row(w, 4).querySelector('li.bqX.bru')!);
    expect([panel(w), header(w), rows(w), cards(w)]).toEqual(['[home:] Work:2', 'Home', '', '']);
    w.sched.advance(5000);
    expect([did(w), panel(w), header(w)]).toEqual(['trash 4', '[home:] Work:2', 'Home']);
    key(w, 'z');
    expect([panel(w), rows(w), cards(w)]).toEqual(['[home:1] Work:2 Club:1', '4*', 'Starred 1']);
    w.dispose();
  });
});

describe('the keys that change mail, on a row of Home', () => {
  it('e: the row stays in its card with the cursor on it, without its Inbox chip; d: it goes, and its card with it when it was the last there; z has each back', () => {
    const w = up();
    expect([rows(w), cards(w), chips(w, 9), chips(w, 6)]).toEqual(['9* 5 4 6', 'Starred 3, Important 1', 'Inbox Work', 'Inbox']);
    key(w, 'e');
    expect([rows(w), cards(w), chips(w, 9), panel(w)]).toEqual(['9* 5 4 6', 'Starred 3, Important 1', 'Work', '[home:4] Work:2 News:2 Club:1 nolabel:2']);
    for (let i = 0; i < 3; i++) key(w, 'j');
    key(w, 'd');
    expect([rows(w), cards(w), panel(w)]).toEqual(['9 5 4*', 'Starred 3', '[home:3] Work:2 News:2 Club:1 nolabel:1']);
    w.sched.advance(6000);
    // (And so it stands once Gmail has drawn its own list anew.)
    expect([did(w), rows(w), cards(w), chips(w, 9)]).toEqual(['archive 9, trash 6', '9 5 4*', 'Starred 3', 'Work']);
    key(w, 'z');
    expect([rows(w), cards(w), chips(w, 6)]).toEqual(['9 5 4 6*', 'Starred 3, Important 1', 'Inbox']);
    key(w, 'z');
    expect([rows(w), cards(w), chips(w, 9)]).toEqual(['9* 5 4 6', 'Starred 3, Important 1', 'Inbox Work']);
    w.sched.advance(6000);
    expect([rows(w), cards(w), chips(w, 9), [9, 6].map((n) => w.gmail.box.get(t(n))!.inbox)]).toEqual(['9* 5 4 6', 'Starred 3, Important 1', 'Inbox Work', [true, true]]);
    w.dispose();
  });

  describe('e on the email that is up beside the list', () => {
    /** Whether the email's own chip "Inbox" shows, beside its subject. */
    const headChip = (w: AppWorld): boolean => {
      const chip = [...w.gmail.doc.querySelectorAll('div[role="main"] h2.hP + * .ahR')].find((c) => c.querySelector('.hN[data-name="Inbox"]'));
      return !!chip && w.gmail.doc.defaultView!.getComputedStyle(chip).display !== 'none';
    };
    /** 5 is up beside the cards, and was archived with e. */
    const archived = (o: AppWorldOptions = {}): AppWorld => {
      const w = up({ split: true, ...o });
      key(w, 'j');
      key(w, 'Enter');
      w.sched.advance(3000);
      expect([stage(w), reads(w), w.gmail.opened, chips(w, 5), headChip(w)]).toEqual(['read-split', '5', t(5), 'Inbox News', true]);
      expect(key(w, 'e')).toBe(false);
      return w;
    };

    it('its row stays, and so does the email, at every moment: Gmail, which would leave it, is not told yet; z is no matter of Gmail\'s', () => {
      const w = archived();
      const view = w.gmail.doc.querySelector('div[role="main"] h2.hP');
      const steps = w.gmail.history.length;
      expect([reads(w), rows(w), chips(w, 5), headChip(w)]).toEqual(['5', '9 5* 4 6', 'News', false]);
      expect(stages(w, 60_000)).toEqual(['read-split 5']);
      expect([did(w), w.gmail.doc.querySelector('div[role="main"] h2.hP') === view, w.gmail.history.length]).toEqual(['', true, steps]);
      key(w, 'z');
      expect([reads(w), rows(w), chips(w, 5), headChip(w)]).toEqual(['5', '9 5* 4 6', 'Inbox News', true]);
      expect(stages(w, 6000)).toEqual(['read-split 5']);
      key(w, 'Escape');
      w.sched.advance(6000);
      expect([did(w), w.gmail.box.get(t(5))!.inbox]).toEqual(['', true]);
      w.dispose();
    });

    it.each([
      ['j', '4', 'archive 5', '9 5 4* 6'],
      ['Escape', 'none', 'archive 5', '9 5* 4 6'],
      ['d', '4', 'archive 5, trash 5', '9 4* 6'],
      ['U', 'none', 'archive 5, read 5', '9 5* 4 6'],
    ])('then %s: Gmail is told of both, one after the other, and then has the mail as our list has it', (k, open, made, list) => {
      const w = archived();
      w.sched.advance(3000);
      key(w, k);
      expect([reads(w), rows(w)]).toEqual([open, list]);
      w.sched.advance(20_000);
      // (With the archive Gmail has left that email: the next one does not wait for what it could only be told there by going back. That goes in a quiet moment, with the next one up.)
      expect([did(w), reads(w), stage(w), rows(w)]).toEqual([made, open, open === 'none' ? 'list' : 'read-split', list]);
      if (open !== 'none') key(w, 'Escape');
      w.sched.advance(6000);
      const { inbox, trash, unread } = w.gmail.box.get(t(5))!;
      expect([did(w), inbox, !!trash, unread, rows(w)]).toEqual([made, false, k === 'd', k === 'U', list]);
      expect(w.app.runner.idle()).toBe(true);
      w.dispose();
    });

    it('another change to it does not wait for that: Gmail has the label at once, and the email stays; closed in that very moment, both are made', () => {
      for (const ms of [3000, 0]) {
        const w = archived();
        w.app.core.actOn([t(5)], { type: 'label', label: 'Club', on: true }, 'next');
        expect(stages(w, ms)).toEqual(['read-split 5']);
        if (ms) expect([did(w), chips(w, 5)]).toEqual(['label 5', 'Club News']);
        key(w, 'Escape');
        w.sched.advance(20_000);
        expect([did(w).split(', ').sort(), w.app.runner.idle()]).toEqual([['archive 5', 'label 5'], true]);
        expect([w.gmail.box.get(t(5))!.inbox, w.gmail.box.get(t(5))!.labels]).toEqual([false, ['News', 'Club']]);
        w.dispose();
      }
    });

    it('Gmail is told when nobody looks at the tab any more, and the email is there when they do again', () => {
      const w = archived();
      w.sched.advance(3000);
      w.sight(false);
      w.sched.advance(6000);
      expect(did(w)).toBe('archive 5');
      w.sight(true);
      expect(stages(w, 6000)).toEqual(['read-split 5']);
      expect([reads(w), rows(w), chips(w, 5), headChip(w)]).toEqual(['5', '9 5* 4 6', 'News', false]);
      w.dispose();
    });

    it('and when bundles are switched off', () => {
      const w = archived();
      let gone = false;
      w.app.leave(false, () => (gone = true));
      w.sched.advance(6000);
      expect([did(w), gone, w.gmail.doc.getElementById('tidings-head-chip')]).toEqual(['archive 5', true, null]);
      w.dispose();
    });
  });

  it('e on the email that has the screen to itself: the list is back, on that row, which stays', () => {
    const w = up();
    key(w, 'j');
    key(w, 'Enter');
    w.sched.advance(3000);
    expect([stage(w), reads(w)]).toEqual(['read', '5']);
    key(w, 'e');
    expect([stage(w), reads(w), rows(w), chips(w, 5)]).toEqual(['list', 'none', '9 5* 4 6', 'News']);
    w.sched.advance(6000);
    expect([did(w), stage(w), rows(w), chips(w, 5)]).toEqual(['archive 5', 'list', '9 5* 4 6', 'News']);
    w.dispose();
  });
});
