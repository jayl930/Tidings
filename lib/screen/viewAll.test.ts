/**
 * "View all" of a pinned bundle as the user has it, with everything behind
 * it on Gmail's page (lib/fakepage): the key v and Inbox, Sent and All after the bundle's name in the header,
 * what is on screen meanwhile, how the further pages come in, and what
 * becomes of it when an email is opened from it, mail is changed in it, or
 * Gmail cannot be asked. (Which mail is on it is tried in
 * lib/core/allMail.test.ts, how Gmail's pages are read in
 * lib/engine/search.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { allView, INBOX, type Facts, type ThreadId } from '../core/types';
import { PART } from '../engine/bar';
import { HOST_ID, PANEL_ID, STAGE } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { AGAIN_MS } from './further';
import { ROW } from './list';
import { SAYS } from '../engine/noRows';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const old = (n: number, labels: string[] = ['Work'], more: Partial<Facts> = {}): Facts => mail(t(n), labels, { inbox: false, unread: false, ...more });
/** Newest first. Work: 9 and 5 are in the inbox, 8, 6 and 2 were archived, 3 is in Trash. News: 7, and 4 archived. No label: 1. */
const MAILS: Facts[] = [mail(t(9), ['Work']), old(8), mail(t(7), ['News']), old(6, ['Work', 'Plans']), mail(t(5), ['Work']), old(4, ['News']), old(3, ['Work'], { trash: true }), old(2), mail(t(1))];
/** So many conversations of Work, two of them in the inbox, and the highest number is the newest. */
const many = (n: number): Facts[] => Array.from({ length: n }, (_, i) => (i < 2 ? mail(t(n - i), ['Work']) : old(n - i)));

/** At rest, with the bundle Work on screen. Nothing reaches Gmail's list by itself. */
function up(mails: readonly Facts[] = MAILS, o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { ...o, settings: { pinned: ['Work'], ...o.settings }, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(10_000);
  w.app.core.show('label:Work', 'list');
  w.sched.advance(100);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const host = (w: AppWorld): HTMLElement => doc(w).getElementById(HOST_ID)!;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
const ours = (w: AppWorld): HTMLElement[] => [...host(w).querySelectorAll<HTMLElement>(`[${ROW}]`)];
const row = (w: AppWorld, n: number): HTMLElement => ours(w).find((r) => r.getAttribute(ROW) === t(n))!;
/** The rows of our list by their conversations, with a star on the one the cursor is on. */
const rows = (w: AppWorld): string => ours(w).map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');
const last = (w: AppWorld): string => rows(w).split(' ').slice(-2).join(' ');
/** The chips of a row that are to be seen. */
const chips = (w: AppWorld, n: number): string =>
  [...row(w, n).querySelectorAll<HTMLElement>('div.ar.as')]
    .filter((c) => doc(w).defaultView!.getComputedStyle(c).display !== 'none')
    .map((c) => c.querySelector('.at')!.getAttribute('title'))
    .join(' ');
const panelRoot = (w: AppWorld): ShadowRoot => doc(w).getElementById(PANEL_ID)!.shadowRoot!;
/** The bundle that is lit, with its count, and whether the keys are in the panel. */
const lit = (w: AppWorld): string =>
  [...panelRoot(w).querySelectorAll('.bun.on')].map((el) => `${el.getAttribute('data-key')}:${el.querySelector('.c')?.textContent ?? ''}`).join(' ') + (panelRoot(w).querySelector('aside')!.classList.contains('focused') ? ', keys' : '');
const headRoot = (w: AppWorld): ShadowRoot => host(w).querySelector('.tidings-head')!.shadowRoot!;
/** One of Inbox, Sent and All after the bundle's name. */
const tab = (w: AppWorld, name: string): HTMLElement => [...headRoot(w).querySelectorAll<HTMLElement>('.bh-tab')].find((b) => b.textContent === name)!;
/** All of them, the one that is lit in brackets. */
const tabs = (w: AppWorld): string => [...headRoot(w).querySelectorAll('.bh-tab')].map((b) => (b.classList.contains('on') ? `[${b.textContent}]` : b.textContent)).join(' ');
/** What the header says and which buttons it has. */
const header = (w: AppWorld): string =>
  [headRoot(w).querySelector('h1')!.textContent, tabs(w), headRoot(w).querySelector('.bh-new')?.textContent ?? '', [...headRoot(w).querySelectorAll('.bh-acts > button')].map((b) => b.getAttribute('aria-label')).join(', ')].join(' | ');
/** What our list says for want of rows. */
const says = (w: AppWorld): string | null => host(w).querySelector('table.TB td.TC')?.textContent ?? null;
/** What Gmail's inbox says for want of rows. */
const inboxSays = (w: AppWorld): string | null => w.app.engine.homeView()?.querySelector('td.TC')?.textContent ?? null;
/** What the toolbar counts. */
const count = (w: AppWorld): string | null => {
  const place = host(w).querySelector<HTMLElement>('.tidings-band .ar5')!;
  return place.style.visibility === 'hidden' ? null : place.textContent!.trim();
};
/** The email Gmail's reader has up. (One that is not in the inbox is opened by its id.) */
const inReader = (w: AppWorld): string | null => w.gmail.visited ?? w.gmail.opened;
const reads = (w: AppWorld): string => num(w.app.core.view.open);
/** The changes Gmail made, in order. */
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`).join(', ');
const BUNDLE = 'Work | [Inbox] Sent All | 2 new | Archive all, Trash all';
const ALL = 'Work | Inbox Sent [All] |  | ';

/** The user presses a key. True: Gmail got to hear of it. */
function key(w: AppWorld, k: string): boolean {
  const win = doc(w).defaultView!;
  let heard = false;
  const hear = (): void => void (heard = true);
  for (const type of ['keydown', 'keypress', 'keyup']) {
    doc(w).body.addEventListener(type, hear);
    doc(w).body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, shiftKey: /^[A-Z]$/.test(k), bubbles: true, cancelable: true }) as unknown as Event);
    doc(w).body.removeEventListener(type, hear);
  }
  return heard;
}
function click(w: AppWorld, el: Element): void {
  const win = doc(w).defaultView!;
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 }) as unknown as Event);
}
/** The searches Gmail is sent to from now on to read them, by what the address says after "search/". (It is sent to one that was read once more, to stand on it behind our list: lib/engine/ahead.ts.) */
function searches(w: AppWorld): string[] {
  const seen: string[] = [];
  const { ahead } = w.app.engine;
  const { tells } = ahead;
  ahead.tells = (to) => {
    if (to?.startsWith('search/')) seen.pop();
    tells(to);
  };
  const { env } = w.gmail;
  const { go } = env;
  env.go = (hash, ...more) => {
    if (hash.startsWith('search/')) seen.push(decodeURIComponent(hash.slice(7)));
    go(hash, ...more);
  };
  return seen;
}

/** The pages of a test are let go of only once the event loop has gone round. */
afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('⇧v with a pinned bundle on screen', () => {
  const SENT = 'Work | Inbox [Sent] All |  | ';
  /** The user has written in every third conversation (lib/fakepage/search.ts). Work: 12 and 9 are in the inbox, 6 and 3 archived, and so are 11, 8 and 7, which are not sent. News: 15. */
  const WRITTEN: Facts[] = [mail(t(15), ['News']), mail(t(12), ['Work']), old(11), mail(t(9), ['Work']), old(8), old(7), old(6), old(3)];

  it('shows the conversations with its label the user has written in, in the inbox or not, and ⇧v again the bundle', () => {
    const w = up(WRITTEN);
    const seen = searches(w);
    expect(key(w, 'V')).toBe(false);
    // Nobody knows yet which they are.
    expect([rows(w), header(w), lit(w), count(w)]).toEqual(['', SENT, 'label:Work:2', null]);
    w.sched.advance(5000);
    expect([rows(w), header(w), lit(w), count(w), stage(w)]).toEqual(['12* 9 6 3', SENT, 'label:Work:2', '1–4 of 4', 'list']);
    expect(seen).toEqual(['in:sent']);
    key(w, 'V');
    expect([rows(w), tabs(w)]).toEqual(['12* 9', '[Inbox] Sent All']);
    // Once more: what is known of it stands there at once.
    key(w, 'V');
    expect(rows(w)).toBe('12* 9 6 3');
    w.dispose();
  });

  it('has the conversation that only the last page of all sent mail tells of, for who stays at the end of the list, and says how many there are once that is known', () => {
    // (The search for the label leaves 3 out: lib/fakepage/search.ts.)
    const w = up([mail(t(150)), ...Array.from({ length: 149 }, (_, i) => old(149 - i, 149 - i === 6 || 149 - i === 3 ? ['Work'] : []))], { page: 10 });
    const seen = searches(w);
    key(w, 'V');
    w.sched.advance(4000);
    expect([rows(w), count(w)]).toEqual(['6*', '1–1 of many']);
    w.sched.advance(10_000);
    expect([rows(w), count(w), seen]).toEqual(['6* 3', '1–2 of 2', ['in:sent', 'label:work+in:sent', ...[2, 3, 4, 5].map((n) => `in:sent/p${n}`)]]);
    w.sched.advance(20_000);
    expect(seen).toHaveLength(6);
    w.dispose();
  });

  it('goes from Sent to All and back to the row of the bundle it began at, by the keys and by a click', () => {
    const w = up(WRITTEN);
    key(w, 'j');
    expect(rows(w)).toBe('12 9*');
    key(w, 'V');
    w.sched.advance(5000);
    key(w, 'v');
    expect(tabs(w)).toBe('Inbox Sent [All]');
    w.sched.advance(5000);
    expect(rows(w)).toBe('12* 11 9 8 7 6 3');
    click(w, tab(w, 'Sent'));
    expect([rows(w), header(w)]).toEqual(['12* 9 6 3', SENT]);
    w.sched.advance(5000);
    key(w, 'Escape');
    expect([rows(w), tabs(w)]).toEqual(['12 9*', '[Inbox] Sent All']);
    w.dispose();
  });

  it('an archived one opens from there, a row that is archived stays, and one that is deleted goes and is back with z', () => {
    const w = up(WRITTEN);
    key(w, 'V');
    w.sched.advance(5000);
    for (const k of ['j', 'j', 'Enter']) key(w, k);
    w.sched.advance(3000);
    expect([reads(w), num(inReader(w))]).toEqual(['6', '6']);
    key(w, 'Escape');
    w.sched.advance(3000);
    for (const k of ['k', 'e']) key(w, k);
    w.sched.advance(3000);
    expect([rows(w), chips(w, 9), did(w)]).toEqual(['12 9* 6 3', '', 'archive 9']);
    key(w, 'd');
    w.sched.advance(3000);
    expect(rows(w)).toBe('12 6* 3');
    key(w, 'z');
    w.sched.advance(5000);
    expect(rows(w).replace('*', '')).toBe('12 9 6 3');
    w.dispose();
  });

  it('of a label the user never wrote to is empty and says so, and the panel is as it was', () => {
    const w = up([mail(t(15), ['News']), mail(t(11), ['Work'])]);
    key(w, 'V');
    w.sched.advance(5000);
    expect([rows(w), header(w), lit(w), says(w) !== null, stage(w)]).toEqual(['', SENT, 'label:Work:1', true, 'list']);
    w.dispose();
  });

  it('does nothing with the key turned off', () => {
    const w = up(WRITTEN, { prefs: { keysOff: ['viewSent'] } });
    key(w, 'V');
    expect([w.app.core.view.key, tab(w, 'Sent').getAttribute('data-tip')]).toEqual(['label:Work', 'Conversations you wrote in']);
    w.dispose();
  });
});

describe('v with a pinned bundle on screen', () => {
  it('shows every conversation with its label and v again the bundle, from the list as from the panel, and Gmail hears nothing of the key', () => {
    const w = up();
    expect([rows(w), header(w), lit(w), count(w)]).toEqual(['9* 5', BUNDLE, 'label:Work:2', '1–2 of 2']);
    expect(key(w, 'v')).toBe(false);
    // At once what is known of it. How many there are nobody has said yet.
    expect([rows(w), header(w), lit(w), count(w)]).toEqual(['9* 5', ALL, 'label:Work:2', null]);
    w.sched.advance(3000);
    expect([rows(w), header(w), lit(w), count(w), stage(w)]).toEqual(['9* 8 6 5 2', ALL, 'label:Work:2', '1–5 of 5', 'list']);
    key(w, 'v');
    expect([rows(w), header(w), lit(w), count(w)]).toEqual(['9* 5', BUNDLE, 'label:Work:2', '1–2 of 2']);
    key(w, 'ArrowLeft');
    expect(key(w, 'v')).toBe(false);
    expect([rows(w), header(w), lit(w)]).toEqual(['9 8 6 5 2', ALL, 'label:Work:2, keys']);
    key(w, 'v');
    expect([rows(w), lit(w)]).toEqual(['9 5', 'label:Work:2, keys']);
    w.dispose();
  });

  it('shows Gmail\'s chip "Inbox" on the mail that is in the inbox, as Gmail does in a search, and not that of the label itself, which every row has. The bundle has neither', () => {
    const w = up();
    key(w, 'v');
    // (What is known of the bundle already says so at once.)
    expect([9, 5].map((n) => chips(w, n))).toEqual(['Inbox', 'Inbox']);
    w.sched.advance(3000);
    expect([9, 8, 6].map((n) => chips(w, n))).toEqual(['Inbox', '', 'Plans']);
    key(w, 'v');
    expect(chips(w, 9)).toBe('');
    w.dispose();
  });

  it('Escape leads back to the bundle, and to the row it was left from. So does v', () => {
    const w = up();
    for (const back of ['Escape', 'v']) {
      w.app.core.show('label:Work', 'list');
      key(w, 'j');
      expect(rows(w)).toBe('9 5*');
      key(w, 'v');
      w.sched.advance(3000);
      for (const k of ['k', 'k', 'k']) key(w, k);
      expect(rows(w)).toBe('9* 8 6 5 2');
      expect(key(w, back)).toBe(false);
      expect([rows(w), header(w), lit(w)]).toEqual(['9 5*', BUNDLE, 'label:Work:2']);
      w.sched.advance(3000);
    }
    // In the bundle itself it does nothing.
    expect([key(w, 'Escape'), rows(w), header(w)]).toEqual([false, '9 5*', BUNDLE]);
    w.dispose();
  });

  it('Escape leaves "View all" where it is while rows are ticked in it, and closes an email first', () => {
    const w = up();
    key(w, 'v');
    w.sched.advance(3000);
    key(w, 'x');
    expect(key(w, 'Escape')).toBe(false);
    expect([header(w), w.app.core.view.picked.map(num)]).toEqual([ALL, ['9']]);
    key(w, 'x');
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'Escape');
    expect([reads(w), header(w), rows(w)]).toEqual(['none', ALL, '9* 8 6 5 2']);
    w.sched.advance(3000);
    key(w, 'Escape');
    // (The email that was read is not new any more.)
    expect([header(w), rows(w)]).toEqual([BUNDLE.replace('2 new', '1 new'), '9* 5']);
    w.dispose();
  });

  it('a row that left the bundle meanwhile gives the cursor to the next one', () => {
    const w = up();
    key(w, 'j');
    key(w, 'v');
    w.sched.advance(3000);
    for (const k of ['j', 'j', 'j']) key(w, k);
    expect(rows(w)).toBe('9 8 6 5* 2');
    key(w, 'e');
    key(w, 'Escape');
    expect(rows(w)).toBe('9*');
    w.dispose();
  });

  it('is what a click on All after its name does too, and one on Inbox leads back', () => {
    const w = up();
    click(w, tab(w, 'All'));
    w.sched.advance(3000);
    expect([rows(w), header(w)]).toEqual(['9* 8 6 5 2', ALL]);
    // (On show already.)
    click(w, tab(w, 'All'));
    expect([rows(w), header(w)]).toEqual(['9* 8 6 5 2', ALL]);
    click(w, tab(w, 'Inbox'));
    expect([rows(w), header(w)]).toEqual(['9* 5', BUNDLE]);
    w.dispose();
  });

  it('is nothing of ours where there is no such list: a bundle that is not pinned, "No label", the whole inbox, with rows ticked, or in an open email', () => {
    const w = up();
    for (const [view, name] of [['label:News', 'News'], ['nolabel', 'No label'], [INBOX, 'Inbox']] as const) {
      w.app.core.show(view, 'list');
      w.sched.advance(100);
      key(w, 'v');
      expect([w.app.core.view.key, header(w).split(' | ')[0], tabs(w)]).toEqual([view, name, '']);
    }
    w.app.core.show('label:Work', 'list');
    key(w, 'x');
    key(w, 'v');
    expect(w.app.core.view.key).toBe('label:Work');
    // (Gmail's menu Move to is on its way: a letter now would be for that.)
    key(w, 'Escape');
    key(w, 'x');
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'v');
    expect([reads(w), w.app.core.view.key]).toEqual(['9', 'label:Work']);
    w.dispose();
  });

  it('does nothing with the key turned off, and All after the name does it still, with no key named in what it says', () => {
    const w = up(MAILS, { prefs: { keysOff: ['viewAll'] } });
    key(w, 'v');
    expect([w.app.core.view.key, tab(w, 'All').getAttribute('data-tip')]).toEqual(['label:Work', 'All mail, archived too']);
    click(w, tab(w, 'All'));
    expect(header(w)).toBe(ALL);
    w.dispose();
  });

  it('shows the archived mail of a label with none in the inbox, also with nothing else in the inbox. And a label with no mail at all has an empty list', () => {
    const w = up([old(2), old(1)]);
    // An empty inbox is Gmail's own view, with the panel beside it.
    expect(stage(w)).not.toBe('list');
    key(w, 'v');
    w.sched.advance(3000);
    // (Gmail has no count over an empty inbox, and ours is made of its words.)
    expect([stage(w), rows(w), header(w), count(w), w.gmail.address]).toEqual(['list', '2* 1', ALL, null, 'search/label%3Awork']);
    // Back: Gmail was behind it on that search. Until it is on its inbox our list stands, and says what that says.
    const seen = new Set<string>();
    key(w, 'v');
    for (let i = 0; i < 300; i++) {
      seen.add(stage(w) === 'list' ? `ours, ${rows(w) || 'no rows'}: ${says(w)}` : `${stage(w)}: ${w.gmail.onShow}, ${inboxSays(w)}`);
      w.sched.advance(5);
    }
    expect([...seen]).toEqual(['ours, no rows: No new mail!', 'native: home, No new mail!']);
    w.dispose();
    const none = up([mail(t(1))]);
    key(none, 'v');
    none.sched.advance(3000);
    expect([none.app.core.view.key, rows(none), header(none), count(none)]).toEqual([allView('Work'), '', ALL, null]);
    none.dispose();
  });

  it('with nothing known of it our list says what Gmail says of a search that finds nothing, until there are rows', () => {
    // The bundle with nothing in it says so, and its "View all" goes on saying so meanwhile.
    const w = up([mail(t(9)), old(8), old(6)]);
    expect([rows(w), says(w)]).toEqual(['', SAYS]);
    key(w, 'v');
    expect([rows(w), says(w)]).toEqual(['', SAYS]);
    let last = '';
    const seen: string[] = [];
    for (let i = 0; i < 400; i++) {
      w.sched.advance(10);
      const now = `${rows(w) || 'no rows'}, ${says(w) ? 'words' : 'no words'}`;
      if (now !== last) seen.push((last = now));
    }
    expect(seen).toEqual(['no rows, words', '8* 6, no words']);
    key(w, 'v');
    expect([rows(w), says(w)]).toEqual(['', SAYS]);
    // Neither Home nor another bundle with mail says so.
    w.app.core.show(INBOX, 'list');
    expect([rows(w).replace('*', ''), says(w)]).toEqual(['9', null]);
    w.dispose();
    // A label with no mail at all: Gmail's own words, as it writes them, once it has.
    const none = up([mail(t(1))]);
    none.gmail.noMatch = 'Niets gevonden.';
    key(none, 'v');
    expect(says(none)).toBe(SAYS);
    none.sched.advance(3000);
    expect([rows(none), says(none)]).toEqual(['', 'Niets gevonden.']);
    none.dispose();
  });

  it('goes to another bundle from there as from the bundle, and that one is shown as it is', () => {
    const w = up(MAILS, { settings: { pinned: ['Work', 'News'] } });
    key(w, 'v');
    key(w, 'ArrowLeft');
    key(w, 'ArrowDown');
    expect([w.app.core.view.key, rows(w), header(w), lit(w)]).toEqual(['label:News', '7', 'News | [Inbox] Sent All | 1 new | Archive all, Trash all', 'label:News:1, keys']);
    key(w, 'ArrowUp');
    expect([w.app.core.view.key, header(w)]).toEqual(['label:Work', BUNDLE]);
    w.dispose();
  });
});

describe('the further pages of a big label', () => {
  it('come in as the user nears the end of what is there, and none before. The numbers are as Gmail says them', () => {
    const w = up(many(130), { page: 50 });
    const seen = searches(w);
    key(w, 'v');
    w.sched.advance(4000);
    expect([ours(w).length, last(w), count(w)]).toEqual([50, '82 81', '1–50 of 130']);
    w.sched.advance(20_000);
    expect(seen).toEqual(['label:work']);
    for (let i = 0; i < 33; i++) key(w, 'j');
    w.sched.advance(4000);
    expect(ours(w)).toHaveLength(50);
    key(w, 'j');
    w.sched.advance(4000);
    expect([ours(w).length, last(w), count(w), num(w.app.core.view.cursor)]).toEqual([100, '32 31', '1–100 of 130', '96']);
    expect(seen).toEqual(['label:work', 'label:work/p2']);
    for (let i = 0; i < 80; i++) key(w, 'j');
    w.sched.advance(4000);
    expect([ours(w).length, last(w), count(w)]).toEqual([130, '2 1', '1–130 of 130']);
    w.sched.advance(20_000);
    expect(seen).toHaveLength(3);
    w.dispose();
  });

  /** "View all" of 130 conversations with the first 50 read, and the email of its `n`th row up. */
  const readTo = (n: number): AppWorld => {
    const w = up(many(130), { page: 50 });
    key(w, 'v');
    w.sched.advance(4000);
    w.app.core.point(w.app.core.rows()[n - 1]!);
    key(w, 'Enter');
    w.sched.advance(4000);
    return w;
  };
  /** From email to email, with time for each of them to come up. */
  const goDown = (w: AppWorld, times: number): void => {
    for (let i = 0; i < times; i++) key(w, 'j'), w.sched.advance(1500);
  };

  it('come in too for who goes from email to email: j in the last one that was read leads to the first of the next page', () => {
    const w = readTo(30);
    goDown(w, 20);
    // While an email is up no page is read.
    expect([reads(w), num(inReader(w)), ours(w).length]).toEqual(['81', '81', 50]);
    key(w, 'j');
    w.sched.advance(100);
    // Gmail has one reader and one list: the email is closed, and the cursor is on its row until the next one is known.
    expect([reads(w), num(w.app.core.view.cursor)]).toEqual(['none', '81']);
    w.sched.advance(4000);
    expect([reads(w), num(inReader(w)), num(w.app.core.view.cursor), ours(w).length, count(w)?.endsWith('of 130') ?? true]).toEqual(['80', '80', '80', 100, true]);
    w.dispose();
  });

  it('and what is pressed on the way there counts: more steps, a step back, and nothing that changes mail', () => {
    const w = readTo(50);
    key(w, 'j');
    for (const k of ['j', 'j', 'k', 'e', 'd']) w.sched.advance(100), key(w, k);
    w.sched.advance(5000);
    expect([reads(w), num(inReader(w)), did(w)]).toEqual(['79', '79', '']);
    w.dispose();
    const v = readTo(50);
    key(v, 'j');
    v.sched.advance(300);
    key(v, 'k');
    v.sched.advance(5000);
    expect([reads(v), num(inReader(v))]).toEqual(['81', '81']);
    v.dispose();
  });

  it('and nothing opens for who does something else meanwhile, or where Gmail cannot be asked', () => {
    const w = readTo(50);
    key(w, 'j');
    w.sched.advance(200);
    w.app.core.point(t(90));
    w.sched.advance(6000);
    expect([reads(w), num(w.app.core.view.cursor), ours(w).length]).toEqual(['none', '90', 100]);
    w.dispose();
    const v = readTo(50);
    v.gmail.quirks.stalls = 9;
    key(v, 'j');
    v.sched.advance(20_000);
    expect([reads(v), num(v.app.core.view.cursor), ours(v).length]).toEqual(['none', '81', 50]);
    v.dispose();
  });

  it('are not asked for again and again while the user is in Gmail\'s search box, where each search is refused at once: that went on for ever, and the page stood still', () => {
    const w = up(many(130), { page: 50 });
    key(w, 'v');
    w.sched.advance(4000);
    const { core } = w.app;
    const goes = core.allGoes.bind(core);
    let asked = 0;
    core.allGoes = (...a) => {
      if (++asked > 20) throw new Error('asked for ever');
      goes(...a);
    };
    const box = doc(w).querySelector<HTMLInputElement>('input[name="q"]')!;
    // (By a press of theirs: a caret that comes there by itself is taken back, lib/engine/keysStay.ts.)
    click(w, box);
    box.focus();
    core.point(t(85));
    w.sched.advance(1000);
    expect([doc(w).activeElement === box, asked, ours(w).length]).toEqual([true, 1, 50]);
    // Out of the box again: the page comes in with the next of the later tries.
    box.blur();
    w.sched.advance(12_000);
    expect(ours(w)).toHaveLength(100);
    w.dispose();
  });

  it('and at the end of the list j stays with its last email', () => {
    const w = up(many(8), { page: 50 });
    key(w, 'v');
    w.sched.advance(4000);
    w.app.core.point(t(1));
    key(w, 'Enter');
    w.sched.advance(3000);
    goDown(w, 1);
    expect([reads(w), num(inReader(w))]).toEqual(['1', '1']);
    w.dispose();
  });

  it('come in with the wheel too, and at once where the window is so high that the end is in sight', () => {
    const w = up(many(130), { page: 50 });
    const list = host(w).querySelector<HTMLElement>('.tf')!;
    const proto = Object.getPrototypeOf(ours(w)[0]) as object;
    const was = Object.getOwnPropertyDescriptor(proto, 'getBoundingClientRect');
    // Rows of 40, a list with 10 of them in sight.
    const box = (height: number): DOMRect => ({ height, width: 500, top: 0, left: 0, right: 500, bottom: height, x: 0, y: 0 }) as DOMRect;
    let [sight, at] = [400, 0];
    Object.defineProperty(proto, 'getBoundingClientRect', { configurable: true, value: () => box(40) });
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => sight });
    Object.defineProperty(list, 'scrollTop', { configurable: true, get: () => at, set: (v: number) => (at = v) });
    const wheel = (to: number): void => {
      at = to;
      list.dispatchEvent(new (doc(w).defaultView!.Event)('scroll') as unknown as Event);
    };
    try {
      key(w, 'v');
      w.sched.advance(4000);
      expect(ours(w)).toHaveLength(50);
      wheel(24 * 40);
      w.sched.advance(4000);
      expect(ours(w)).toHaveLength(50);
      wheel(26 * 40);
      w.sched.advance(4000);
      expect(ours(w)).toHaveLength(100);
      sight = 95 * 40;
      wheel(0);
      w.sched.advance(4000);
      expect(ours(w)).toHaveLength(130);
    } finally {
      if (was) Object.defineProperty(proto, 'getBoundingClientRect', was);
      else Reflect.deleteProperty(proto, 'getBoundingClientRect');
      w.dispose();
    }
  });

  it('are counted as Gmail counts them where it says "many"', () => {
    const w = up(many(130), { page: 50, quirks: { many: 1 } });
    key(w, 'v');
    w.sched.advance(4000);
    expect(count(w)).toBe('1–50 of many');
    w.dispose();
  });
});

describe('while all mail of a bundle is on screen', () => {
  it.each([false, true])('an archived email opens from it and closes back to it, and j reads on in it (split layout: %s)', (split) => {
    const w = up(MAILS, { split });
    key(w, 'v');
    w.sched.advance(3000);
    key(w, 'j');
    key(w, 'Enter');
    w.sched.advance(5000);
    expect([reads(w), num(inReader(w)), stage(w)]).toEqual(['8', '8', split ? 'read-split' : 'read']);
    key(w, 'j');
    w.sched.advance(5000);
    expect([reads(w), num(inReader(w))]).toEqual(['6', '6']);
    key(w, 'u');
    w.sched.advance(5000);
    expect([reads(w), rows(w), header(w)]).toEqual(['none', '9 8 6* 5 2', ALL]);
    w.dispose();
  });

  it('e takes a row out of the inbox and leaves it there, d takes it away, z has each back', () => {
    const w = up();
    key(w, 'v');
    w.sched.advance(3000);
    // The row itself says that something was done: its chip goes with the key, and z has it back.
    expect(chips(w, 9)).toBe('Inbox');
    key(w, 'e');
    expect(chips(w, 9)).toBe('');
    w.sched.advance(5000);
    expect([did(w), rows(w).replace('*', ''), chips(w, 9), lit(w), count(w)]).toEqual(['archive 9', '9 8 6 5 2', '', 'label:Work:1', '1–5 of 5']);
    key(w, 'z');
    expect(chips(w, 9)).toBe('Inbox');
    w.sched.advance(5000);
    expect([chips(w, 9), lit(w), w.gmail.box.get(t(9))!.inbox]).toEqual(['Inbox', 'label:Work:2', true]);
    click(w, row(w, 8).querySelector('[role="checkbox"]')!);
    key(w, 'd');
    w.sched.advance(5000);
    expect([w.gmail.box.get(t(8))!.trash, rows(w).replace('*', ''), count(w)]).toEqual([true, '9 6 5 2', '1–4 of 4']);
    key(w, 'z');
    w.sched.advance(5000);
    expect([w.gmail.box.get(t(8))!.trash, rows(w).replace('*', ''), count(w)]).toEqual([false, '9 8 6 5 2', '1–5 of 5']);
    w.dispose();
  });

  it('Refresh reads it afresh: what got the label meanwhile is there, and what lost it is gone', () => {
    const w = up();
    key(w, 'v');
    w.sched.advance(3000);
    w.gmail.elsewhere(t(6), { type: 'label', label: 'Work', on: false });
    w.gmail.elsewhere(t(4), { type: 'label', label: 'Work', on: true });
    w.sched.advance(3000);
    expect(rows(w)).toBe('9* 8 6 5 2');
    click(w, host(w).querySelector(`[${PART}="refresh"]`)!);
    w.sched.advance(8000);
    expect([rows(w), count(w)]).toEqual(['9* 8 5 4 2', '1–5 of 5']);
    w.dispose();
  });

  it('a search that Gmail does not answer is made again after a while, and not for ever', () => {
    const w = up();
    w.gmail.quirks.stalls = 1;
    const seen = searches(w);
    key(w, 'v');
    for (let i = 0; i < 400 && !w.app.core.allFailed; i++) w.sched.advance(100);
    // (Before it is given up it is said once more, in other words: lib/engine/unheard.ts.)
    const once = ['label:work', '(label:work)'];
    expect([w.app.core.allFailed, seen, rows(w), header(w)]).toEqual([true, once, '9* 5', ALL]);
    w.sched.advance(AGAIN_MS + 500);
    expect(seen).toEqual([...once, once[0]]);
    // (The inbox is not looked at every two minutes meanwhile, and nothing is asked for with it.)
    w.shown = false;
    w.sched.advance(600_000);
    expect(seen).toEqual([...once, ...once, ...once, ...once]);
    w.gmail.quirks.stalls = 0;
    // Gone to anew, it is asked for anew.
    key(w, 'v');
    key(w, 'v');
    w.sched.advance(4000);
    expect(rows(w)).toBe('9* 8 6 5 2');
    w.dispose();
  });

  it('a search that could not be made as the user was in Gmail\'s search box is made as they leave it', () => {
    const w = up();
    const box = w.gmail.doc.querySelector<HTMLInputElement>('input[name="q"]')!;
    box.focus();
    w.app.core.show(allView('Work'));
    for (let i = 0; i < 400 && !w.app.core.allFailed; i++) w.sched.advance(10);
    expect([w.app.core.allFailed, rows(w)]).toEqual([true, '9* 5']);
    const seen = searches(w);
    w.sched.advance(1_000);
    expect(seen).toEqual([]);
    box.blur();
    w.sched.advance(0);
    expect(seen).toEqual(['label:work']);
    w.sched.advance(3_000);
    expect(rows(w)).toBe('9* 8 6 5 2');
    w.dispose();
  });

  it('Gmail stands on that search behind it (lib/engine/ahead.ts), and ends up on its inbox again, whenever the user leaves', () => {
    const w = up(MAILS);
    key(w, 'v');
    w.sched.advance(500);
    key(w, 'v');
    w.sched.advance(6000);
    expect([w.gmail.address, rows(w)]).toEqual(['inbox', '9* 5']);
    key(w, 'v');
    w.sched.advance(6000);
    expect(w.gmail.address).toBe('search/label%3Awork');
    key(w, 'v');
    w.sched.advance(6000);
    expect(w.gmail.address).toBe('inbox');
    w.dispose();
  });
});
