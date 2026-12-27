/**
 * The first moment of a tab: what of ours stands on Gmail's page before
 * anything can be asked, that it goes over into our screen with nothing of it
 * leaving the page, and what is there when Gmail is slow, or nothing comes
 * after the first script. The two scripts of a tab run one after the other
 * here as they do in the browser (lib/fakepage/switchWorld.ts). Where it all
 * stands, frame by frame, is looked at in a browser (e2e/v2-first-frame.mjs).
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { PART } from '../engine/bar';
import { EARLY, FIRST, GLIDE, HOST_ID, PANEL, PANEL_ID, STAGE, THEME } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { ONOFF_ID } from '../widgets/onOff';
import { SLOW_MS } from './app';
import { HINT_KEY } from './atHand';
import { ORPHAN_MS } from './boot';
import { FIRST_NOTE, firstLooks, SLOT_NOTE } from './firstLook';
import { SOUGHT_MS } from './inboxNote';
import { SHAPE_KEY } from './lastHome';
import { ON_KEY } from './onOff';
import { PREFS_KEY } from './stored';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS: Facts[] = [mail(t(6), ['Work'], { starred: true }), mail(t(5), ['Travel']), mail(t(4), []), mail(t(3), ['Work'], { unread: true, starred: true }), mail(t(2), ['Bills']), mail(t(1), [])];
const PINNED = { pinned: ['Bills'] };

const doc = (w: SwitchWorld): Document => w.gmail.doc;
const root = (w: SwitchWorld): HTMLElement => doc(w).documentElement;
const host = (w: SwitchWorld, id: string): HTMLElement => doc(w).getElementById(id)!;
/** What the page says of itself: the stage, how it looks in the first moment, the panel. */
const words = (w: SwitchWorld): string => [STAGE, FIRST, PANEL].map((name) => root(w).getAttribute(name) ?? '-').join(' ');
const panelW = (w: SwitchWorld): string => root(w).style.getPropertyValue('--tidings-panel-w');
const head = (w: SwitchWorld): string | null => doc(w).querySelector('.tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null;
/** The entries of the panel from the top: the names of the bundles, a line between two groups, a row in grey. */
const entries = (w: SwitchWorld): string => [...(host(w, PANEL_ID)?.shadowRoot?.querySelector('.list')?.children ?? [])].map((x) => (x.className === 'sep' ? '|' : (x.querySelector('.name')?.textContent ?? (x.getAttribute('aria-hidden') ? '.' : x.getAttribute('aria-label') ?? x.className)))).join(' ');
/** Home's cards in grey: each name and its number. */
const grey = (w: SwitchWorld): string[] => [...(doc(w).querySelector('.tidings-band > [data-grey]')?.shadowRoot?.querySelectorAll('.name') ?? [])].map((x) => x.textContent!);
const rows = (w: SwitchWorld): number => doc(w).querySelectorAll(`#${HOST_ID} [${ROW}]`).length;
/** Everything of ours on the page but the button. */
const traces = (w: SwitchWorld): string[] => [
  ...[...doc(w).querySelectorAll('[id^="tidings-"]')].filter((x) => x.id !== ONOFF_ID).map((x) => x.id),
  ...[...root(w).attributes].filter((a) => a.name.startsWith('data-tidings') || (a.name === 'style' && a.value)).map((a) => a.name),
];

/** A tab that was up for a while, and the next one of the same browser, at the moment its first script has run. `o`: how both are; `next`: what is another way in the second. */
function next(o: SwitchOptions = {}, more: SwitchOptions = {}): { before: SwitchWorld; w: SwitchWorld } {
  const before = switchWorld(MAILS, { settings: PINNED, ...o });
  before.sched.advance(10_000);
  const w = switchWorld(MAILS, { ...o, beside: before, ...more });
  // (Less motion is asked for: what goes is gone in one step.)
  Object.assign(doc(w).defaultView!, { matchMedia: () => ({ matches: true }) });
  return { before, w };
}
const over = (...all: SwitchWorld[]): void => all.forEach((w) => w.dispose());

describe('the first frame of a tab', () => {
  it('has the panel as it stood last, Home in it with its count, a row in grey for each bundle, our header, and the cards of Home in grey', () => {
    const { before, w } = next({ prefs: { width: 300 } });
    expect(words(before)).toBe('list - wide');
    expect(words(w)).toBe('boot list wide');
    expect([panelW(w), head(w), grey(w)]).toEqual(['300px', 'Home', ['Starred2']]);
    // One pinned, two others and "No label".
    expect(entries(w)).toBe('Home | . | . . .');
    expect(host(w, PANEL_ID).shadowRoot!.querySelector('.bun.home.on .c')!.textContent).toBe('2');
    // All of it right before Gmail's column.
    expect(host(w, PANEL_ID).nextElementSibling === host(w, HOST_ID)).toBe(true);
    expect(rows(w)).toBe(0);
    over(w, before);
  });

  it('says nothing of the names of labels, neither on the page nor in what is kept for it on the site', () => {
    const { before, w } = next();
    const kept = [...w.site].map(([k, v]) => `${k}: ${v}`).join('\n');
    for (const name of ['Work', 'Travel', 'Bills']) {
      expect(kept).not.toContain(name);
      expect(host(w, PANEL_ID).shadowRoot!.innerHTML).not.toContain(name);
    }
    over(w, before);
  });

  it('has the rail where the user folded the panel by hand, not where an email folded it', () => {
    const { before, w } = next({ prefs: { collapsed: true } });
    expect(words(w)).toBe('boot list rail');
    over(w, before);
    const read = switchWorld(MAILS, { split: true });
    read.sched.advance(10_000);
    read.app.core.show('inbox');
    read.app.core.open(t(5));
    read.sched.advance(5_000);
    expect(words(read)).toBe('read-split - rail');
    const after = switchWorld(MAILS, { split: true, beside: read });
    expect(words(after)).toBe('boot list wide');
    over(after, read);
  });

  it('in the split layout has the empty pane beside our list, with the share it had, where the user has one', () => {
    const { before, w } = next({ split: true, prefs: { hideEmptyPane: false } });
    expect(words(before)).toBe('list-split - wide');
    expect(words(w)).toBe('boot list-split wide');
    const share = (x: SwitchWorld): string[] => ['--tidings-list-grow', '--tidings-pane-grow'].map((name) => root(x).style.getPropertyValue(name));
    expect(share(w)).toEqual(share(before));
    expect(Number(share(w)[0])).toBeGreaterThan(0);
    expect(doc(w).querySelector('[data-grey]')!.shadowRoot!.querySelector('.cards.narrow') !== null).toBe(true);
    over(w, before);
  });

  it("on an email's address has Gmail's card, empty, beside the panel; on another view of Gmail's own that view", () => {
    const { before, w } = next({}, { at: 'inbox/' + gmailLongId(t(5)) });
    expect([words(w), entries(w), head(w), grey(w)]).toEqual(['boot email wide', 'Home | . | . . .', null, []]);
    w.sched.advance(5_000);
    expect(words(w)).toBe('read - wide');
    for (const at of ['sent', 'search/words', 'all/' + gmailLongId(t(5))]) {
      const other = switchWorld(MAILS, { beside: before, at });
      expect([words(other), entries(other), head(other)], at).toEqual(['native - wide', 'Home | . | . . .', null]);
      over(other);
    }
    const second = switchWorld(MAILS, { beside: before, at: 'inbox/p2' });
    expect([words(second), head(second), grey(second)]).toEqual(['boot list wide', 'Inbox', []]);
    over(second, w, before);
  });

  it("on an email's address has the rows in grey until the bundles are in their places: never the words of an inbox that was not read", () => {
    const { before, w } = next({}, { at: 'inbox/' + gmailLongId(t(5)) });
    const says = (): string => `${entries(w)}${host(w, PANEL_ID).shadowRoot!.querySelector('.words')?.textContent ?? ''}`;
    const seen = [says()];
    w.sched.onMoment = () => void (says() !== seen.at(-1) && seen.push(says()));
    w.sched.advance(10_000);
    expect(seen).toEqual(['Home | . | . . .', 'Home | Bills | Work Travel No label']);
    over(w, before);
  });

  it.each(['sent', 'label/Work'])("on another view of Gmail's own (%s) has them the same way: never the words that the inbox was not opened yet", (at) => {
    const { before, w } = next({}, { at });
    const says = (): string => `${entries(w)}${host(w, PANEL_ID).shadowRoot!.querySelector('.words')?.textContent ?? ''}`;
    const seen = [says()];
    w.sched.onMoment = () => void (says() !== seen.at(-1) && seen.push(says()));
    w.sched.advance(10_000);
    expect(seen).toEqual(['Home | . | . . .', 'Home | Bills | Work Travel No label']);
    over(w, before);
  });

  it('there those words come once it is known that there is no note, or was waited for long enough', () => {
    const told = switchWorld(MAILS, { at: 'sent' });
    const mute = switchWorld(MAILS, { at: 'sent', first: (gmail) => void (gmail.account = null) });
    const words = (w: SwitchWorld): string | undefined => host(w, PANEL_ID)?.shadowRoot?.querySelector('.words')?.textContent?.slice(0, 15);
    told.sched.advance(4_000);
    mute.sched.advance(SECOND_MS + SOUGHT_MS - 100);
    expect([words(told), words(mute)]).toEqual(['Open your inbox', undefined]);
    mute.sched.advance(200);
    expect(words(mute)).toBe('Open your inbox');
    over(told, mute);
  });

  it.each([[true], [false]])('never come while the inbox itself is on show: an empty one is said to be empty, and nothing before that is known (split %s)', (split) => {
    const w = switchWorld([], { split });
    const words = (): string => host(w, PANEL_ID)?.shadowRoot?.querySelector('.words')?.textContent ?? '';
    const seen = [words()];
    w.sched.onMoment = () => void (words() !== seen.at(-1) && seen.push(words()));
    w.sched.advance(20_000);
    expect(seen).toEqual(['', '✓Inbox zeroEvery bundle is clear.']);
    over(w);
  });

  it("on an email's address in the split layout says how much our list has in the frame its rows and the email come in", () => {
    const { before, w } = next({ split: true }, { at: 'inbox/' + gmailLongId(t(5)) });
    // (The toolbar too: over the grey list it had a button for 0.2s that it has not beside an email.)
    const tools = (): string => [...doc(w).querySelectorAll(`.tidings-band [${PART}]:not([hidden])`)].map((b) => b.getAttribute(PART)).join(' ');
    const says = (): string => `${words(w)}: ${doc(w).querySelector('.tidings-head')!.shadowRoot!.querySelector('section')!.textContent}, ${doc(w).querySelector('.tidings-band')!.textContent!.trim()}, ${tools()}`;
    const seen = [says()];
    w.sched.onMoment = () => void (says() !== seen.at(-1) && seen.push(says()));
    w.sched.advance(10_000);
    expect(seen).toEqual(['boot list-split rail: Inbox, , ', 'read-split - rail: Inbox5 new, 1–6 of 6, select refresh pager pager aside aside aside aside']);
    over(w, before);
  });

  it("on an email's address in the split layout stands from the start as it does with the email up: the rail, our list's card, an empty pane, each as wide as then", () => {
    const { before, w } = next({ split: true }, { at: 'inbox/' + gmailLongId(t(5)) });
    const share = (x: SwitchWorld): string[] => ['--tidings-list-grow', '--tidings-pane-grow'].map((name) => root(x).style.getPropertyValue(name));
    expect([words(before), words(w), share(w)]).toEqual(['list - wide', 'boot list-split rail', share(before)]);
    expect(Number(share(w)[0])).toBeGreaterThan(0);
    // The panel, folded or not, and what stands beside it are never another way until the email is in its place.
    const seen = [words(w)];
    w.sched.onMoment = () => void (words(w) !== seen.at(-1) && seen.push(words(w)));
    w.sched.advance(10_000);
    // (Our list and the email come in one step.)
    expect(seen).toEqual(['boot list-split rail', 'read-split - rail']);
    expect([w.app.core.view.open, w.app.core.view.cursor]).toEqual([t(5), t(5)]);
    // Closed, the page is as it is after any other email.
    w.app.core.close();
    w.sched.advance(1_000);
    expect(words(w)).toBe('list - wide');
    // The tab after it goes by how the last one stood, whatever that has on show.
    const again = switchWorld(MAILS, { split: true, beside: w, at: 'inbox/' + gmailLongId(t(4)) });
    expect(words(again)).toBe('boot list-split rail');
    over(again, w, before);
  });

  it('there the panel is wide where no email folds it, and a rail where the user folded it by hand', () => {
    for (const [prefs, is] of [[{ autoCollapse: false }, 'wide'], [{ autoCollapse: false, collapsed: true }, 'rail'], [{ hideEmptyPane: false }, 'rail']] as const) {
      const { before, w } = next({ split: true, prefs }, { at: 'inbox/' + gmailLongId(t(5)) });
      const at = JSON.stringify(prefs);
      expect(words(w), at).toBe(`boot list-split ${is}`);
      w.sched.advance(10_000);
      expect(words(w), at).toBe(`read-split - ${is}`);
      over(w, before);
    }
  });

  it("has nothing of ours but the button with bundles switched off, or on another app of Gmail's", () => {
    const { before, w } = next({}, { at: 'calls' });
    expect(traces(w)).toEqual([]);
    before.kept.set(ON_KEY, false);
    before.sched.advance(1_000);
    w.site.set(HINT_KEY, 'Ask Gmail');
    const off = switchWorld(MAILS, { beside: before });
    for (let ms = 0; ms < 3_000; ms += 10) {
      expect([traces(off), off.gmail.search.input.placeholder], `after ${ms} ms`).toEqual([[], 'Search mail']);
      off.sched.advance(10);
    }
    over(off, w, before);
  });

  it('has the colours of the last time, dark ones too', () => {
    const before = switchWorld(MAILS, { first: (gmail) => gmail.theme('div.aeF { background-color: rgb(32, 33, 36); }') });
    before.sched.advance(10_000);
    const w = switchWorld(MAILS, { beside: before });
    expect([root(w).getAttribute(THEME), root(w).style.getPropertyValue('--tidings-card')]).toEqual(['dark', 'rgb(32, 33, 36)']);
    expect([PANEL_ID, HOST_ID].map((id) => (id === PANEL_ID ? host(w, id) : doc(w).querySelector('.tidings-head'))!.getAttribute('data-theme'))).toEqual(['dark', 'dark']);
    over(w, before);
  });

  describe('by a note that has the wrong theme', () => {
    /** Gmail's card, in a colour of its own from the moment it is on the page. */
    const card = (color: string) => ({ first: (gmail: SwitchWorld['gmail']) => gmail.theme(`div.bkK > div.nH { background-color: ${color}; }`) });
    const [LIGHT, DARK] = ['rgb(255, 255, 255)', 'rgb(31, 31, 31)'];
    /** The page, the panel, our header, and the colour of our card. */
    const worn = (w: SwitchWorld): string => [root(w).getAttribute(THEME) ?? 'light', host(w, PANEL_ID).getAttribute('data-theme'), doc(w).querySelector('.tidings-head')!.getAttribute('data-theme'), root(w).style.getPropertyValue('--tidings-card')].join(' ');

    it('a Gmail that is dark by now has everything dark from the first frame, long before it has a list', () => {
      const { before, w } = next(card(LIGHT), { ...card(DARK), firstList: 4000 });
      expect(worn(before)).toBe(`light light light ${LIGHT}`);
      for (let ms = 0; ms < 8000; ms += 20) {
        expect(worn(w), `after ${ms} ms`).toBe(`dark dark dark ${DARK}`);
        w.sched.advance(20);
      }
      expect(rows(w)).toBe(2);
      over(w, before);
    });

    it("so it does where Gmail's style sheets come a moment later: in the frame they are there", () => {
      const { before, w } = next(card(LIGHT), { ...card(LIGHT), firstList: 4000 });
      w.sched.advance(1500);
      expect([worn(w), rows(w)]).toEqual([`light light light ${LIGHT}`, 0]);
      card(DARK).first(w.gmail);
      w.sched.advance(16);
      expect([worn(w), rows(w)]).toEqual([`dark dark dark ${DARK}`, 0]);
      over(w, before);
    });

    it('a page that is white is no proof of a light one until its list is there: any page is, while it loads', () => {
      const { before, w } = next(card(DARK), { ...card(LIGHT), firstList: 4000 });
      for (let ms = 0; ms < 3900; ms += 20) {
        expect(worn(w), `after ${ms} ms`).toBe(`dark dark dark ${DARK}`);
        w.sched.advance(20);
      }
      w.sched.advance(3000);
      expect([worn(w), rows(w)]).toEqual([`light light light ${LIGHT}`, 2]);
      over(w, before);
    });
  });

  it("has the words in Gmail's search box that Gmail settled on last time, and leaves what Gmail says from then on", () => {
    const { before, w } = next();
    before.gmail.hint('Ask Gmail');
    before.sched.advance(100);
    const tab = switchWorld(MAILS, { beside: before });
    const says = (): string => tab.gmail.search.input.placeholder;
    // (The box comes with Gmail's top bar.)
    while (!tab.gmail.search.input.isConnected) tab.sched.advance(1);
    tab.sched.advance(1);
    expect(says()).toBe(before.site.get(HINT_KEY));
    tab.gmail.hint('Another word');
    tab.sched.advance(100);
    expect([says(), before.site.get(HINT_KEY)]).toEqual(['Another word', 'Another word']);
    over(tab, w, before);
  });

  it('is as before where nothing is known of a time before: nothing of ours until it is', () => {
    const w = switchWorld(MAILS);
    expect([words(w), doc(w).getElementById(PANEL_ID)]).toEqual(['boot - -', null]);
    w.sched.advance(10_000);
    expect(words(w)).toBe('list - wide');
    over(w);
  });

  it('goes by what the structure in use noted last', () => {
    const w = switchWorld(MAILS, { site: { [SLOT_NOTE]: '{"w":64,"bg":"color-mix(in srgb, rgb(250, 250, 250) 96%, #6f8fbf)","mb":"16px"}', [SHAPE_KEY]: '[{"n":"Starred","c":3}]' } });
    expect([words(w), grey(w), root(w).style.getPropertyValue('--tidings-card')]).toEqual(['boot list rail', ['Starred3'], 'rgb(250, 250, 250)']);
    over(w);
  });

  it('has no grey cards where nothing was on Home: which there are the first script does not know', () => {
    const w = switchWorld(MAILS, { site: { [SLOT_NOTE]: '{"w":64,"bg":"rgb(250, 250, 250)","mb":"16px"}', [SHAPE_KEY]: '[]' } });
    expect(doc(w).querySelector('[data-grey]')).toBeNull();
    over(w);
  });
});

describe('from there on', () => {
  /** What must not change from the first frame until our rows are there: said at every moment. */
  const stands = (w: SwitchWorld): unknown[] => [root(w).getAttribute(PANEL), root(w).getAttribute(PANEL) === 'rail' || panelW(w), root(w).hasAttribute(GLIDE), head(w), grey(w), host(w, PANEL_ID).shadowRoot!.querySelector('.title')?.textContent, colours(w)];
  /** Whether the page, the panel, our header and the grey cards are drawn for a dark theme. */
  const colours = (w: SwitchWorld): boolean[] => [root(w), host(w, PANEL_ID), doc(w).querySelector('.tidings-head')!, doc(w).querySelector('[data-grey]')!].map((el) => el.getAttribute(el === root(w) ? THEME : 'data-theme') === 'dark');

  it.each([['alone', {}], ['on the rail', { prefs: { collapsed: true } }], ['in the split layout', { split: true, prefs: { hideEmptyPane: false } }], ['of a tab nobody looks at', {}], ['in the dark', { first: (gmail: SwitchWorld['gmail']) => gmail.theme('div.aeF { background-color: rgb(32, 33, 36); }') }]] as const)('nothing of it leaves the page or changes until the rows are there, %s', (name, o) => {
    const { before, w } = next(o);
    if (name === 'of a tab nobody looks at') w.shown = false;
    const first = stands(w);
    expect(colours(w)).toEqual(Array(4).fill(name === 'in the dark'));
    const were = [PANEL_ID, HOST_ID].map((id) => host(w, id)).concat(doc(w).querySelector<HTMLElement>('[data-grey]')!);
    let last = '';
    const seen: string[] = [];
    for (let ms = 0; ms < 10_000 && !rows(w); ms += 5) {
      w.sched.advance(5);
      const now = words(w);
      if (now !== last) seen.push((last = now));
      if (rows(w)) break;
      expect(stands(w), `after ${ms} ms`).toEqual(first);
      expect([PANEL_ID, HOST_ID].map((id) => host(w, id)).concat(doc(w).querySelector<HTMLElement>('[data-grey]')!).map((x, i) => x === were[i]), `after ${ms} ms`).toEqual([true, true, true]);
    }
    expect(rows(w)).toBe(2);
    expect(seen.length).toBe(2);
    expect(seen[1]!.replace(/ - /, ' ')).toBe(seen[0]!.replace('boot ', ''));
    expect(doc(w).querySelectorAll(`[${EARLY}]`).length).toBe(0);
    w.sched.advance(2_000);
    expect(entries(w)).toBe(o === undefined || !('prefs' in o) || !('collapsed' in o.prefs) ? 'Home | Bills | Work Travel No label' : entries(before));
    over(w, before);
  });

  it('the panel takes the width it was given meanwhile, elsewhere, in one step', () => {
    const { before, w } = next({ prefs: { width: 300 } }, {});
    w.site.set(SLOT_NOTE, w.site.get(SLOT_NOTE)!);
    before.kept.set(PREFS_KEY, { width: 220 });
    const widths = new Set<string>();
    let glided = false;
    for (let ms = 0; ms < 3_000; ms += 5) {
      w.sched.advance(5);
      widths.add(panelW(w));
      glided ||= root(w).hasAttribute(GLIDE);
    }
    expect([[...widths], glided]).toEqual([['300px', '220px'], false]);
    over(w, before);
  });

  it('all of it goes, and Gmail is as it is without us, when the script that starts everything never comes', () => {
    const { before, w } = next({}, { alone: true });
    w.sched.advance(ORPHAN_MS - 10);
    expect(words(w)).toBe('boot list wide');
    w.sched.advance(20);
    expect(traces(w)).toEqual([]);
    before.dispose();
    w.gmail.dispose();
  });

  it('and at once when bundles turn out to be off', () => {
    const { before, w } = next();
    before.kept.set(ON_KEY, false);
    before.site.set('gb-off', '0');
    expect(words(w)).toBe('boot list wide');
    w.sched.advance(SECOND_MS + 100);
    expect(traces(w)).toEqual([]);
    over(w, before);
  });

  describe("where Gmail's row comes when our second script is there already", () => {
    const ROW_MS = SECOND_MS + 300;

    it('all of it stands there in the same frame, and the second one goes on with it at once', () => {
      const { before, w } = next({}, { row: ROW_MS, firstList: 5_000 });
      w.sched.advance(ROW_MS - 1);
      expect(doc(w).getElementById(PANEL_ID)).toBeNull();
      w.sched.advance(1);
      const first = stands(w);
      expect([words(w), head(w), grey(w), entries(w)]).toEqual(['boot list wide', 'Home', ['Starred2'], 'Home | . | . . .']);
      expect(doc(w).querySelectorAll(`[${EARLY}]`).length).toBe(0);
      while (!rows(w)) {
        expect(stands(w)).toEqual(first);
        w.sched.advance(10);
      }
      expect(words(w)).toBe('list - wide');
      over(w, before);
    });

    it('it stays there as long as Gmail has no list', () => {
      const { before, w } = next({}, { row: ROW_MS, firstList: null });
      w.sched.advance(ROW_MS);
      const panel = host(w, PANEL_ID);
      for (let ms = ROW_MS; ms < SLOW_MS + 5_000; ms += 100) {
        w.sched.advance(100);
        expect([host(w, PANEL_ID) === panel && panel.isConnected, root(w).getAttribute(PANEL), doc(w).querySelectorAll('style#tidings-stage').length], `after ${ms} ms`).toEqual([true, 'wide', 1]);
      }
      expect(words(w)).toBe('native - wide');
      over(w, before);
    });

    it('nothing of it comes when bundles have turned out to be off', () => {
      const { before, w } = next({}, { row: ROW_MS });
      before.kept.set(ON_KEY, false);
      before.site.set('gb-off', '0');
      w.sched.advance(ROW_MS - 50);
      for (let ms = 0; ms < 2_000; ms += 10) {
        expect(traces(w)).toEqual([]);
        w.sched.advance(10);
      }
      over(w, before);
    });
  });
});

describe('a key pressed before there is a row', () => {
  /** The key goes down and up. Returns what Gmail heard of it. */
  function press(w: SwitchWorld, key: string, shift = false, el: HTMLElement = doc(w).body): string {
    const win = doc(w).defaultView!;
    const heard: string[] = [];
    const gmail = (e: Event): void => void heard.push(e.type);
    const code = /^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : key;
    for (const type of ['keydown', 'keypress', 'keyup']) {
      doc(w).body.addEventListener(type, gmail);
      el.dispatchEvent(new win.KeyboardEvent(type, { key, code, shiftKey: shift, bubbles: true, cancelable: true }) as unknown as Event);
      doc(w).body.removeEventListener(type, gmail);
    }
    return heard.join(' ');
  }
  const ALL = 'keydown keypress keyup';
  const at = (w: SwitchWorld): (string | null)[] => [w.app.core.view.key, w.app.core.view.cursor, w.app.core.view.open];
  /** The moments: only the first script has run, or both have and Gmail's list is not there yet. */
  const MOMENTS = [
    ['before our keys are here', 0],
    ['after that', SECOND_MS + 50],
  ] as const;

  describe.each(MOMENTS)('%s', (_when, ms) => {
    /** A tab at that moment, in which Gmail's list comes a second later. */
    function tab(o: SwitchOptions = {}): { w: SwitchWorld; end: () => void } {
      const { before, w } = next(o, { firstList: 1_000 });
      w.sched.advance(ms);
      expect([words(w).startsWith('boot'), rows(w)]).toEqual([true, 0]);
      return { w, end: () => over(w, before) };
    }

    it('moves in our list or opens an email once there are rows, and Gmail does not hear of it', () => {
      const { w, end } = tab();
      // (On Home are the two with a star, 6 and 3.)
      expect([press(w, 'ArrowDown'), press(w, 'Enter')]).toEqual(['', '']);
      w.sched.advance(5_000);
      expect([at(w), w.gmail.did]).toEqual([['home', t(3), t(3)], []]);
      end();
    });

    it('is done in its turn: down, down, up is the first row', () => {
      const { w, end } = tab();
      for (const key of ['j', 'j', 'k', 'x']) expect(press(w, key)).toBe('');
      w.sched.advance(5_000);
      expect([at(w), [...w.app.core.view.picked]]).toEqual([['home', t(6), null], [t(6)]]);
      end();
    });

    it.each([['e'], ['y'], ['d'], ['#'], ['s'], ['l'], ['I', true], ['U', true]])('changes no mail by %s, nobody has seen the row, and what is pressed after it is not done', (key, shift = false) => {
      const { w, end } = tab();
      for (const [k, s] of [['j'], [key, shift], ['j'], ['Enter']] as [string, boolean?][]) expect(press(w, k, s), k).toBe('');
      w.sched.advance(5_000);
      expect([at(w), w.gmail.did, w.app.core.commands.failures]).toEqual([['home', t(3), null], [], []]);
      // From there on the keys are as ever.
      press(w, 'k');
      expect(at(w)).toEqual(['home', t(6), null]);
      end();
    });

    it('l and the name of a label: no letter of it does anything to the rows that come meanwhile, up to the first pause', () => {
      const { w, end } = tab();
      press(w, 'l');
      let there = 0;
      for (let i = 0; i < 60; i++) {
        w.sched.advance(60);
        expect(press(w, 'e')).toBe('');
        if (rows(w)) there++;
      }
      w.sched.advance(5_000);
      expect([there > 10, at(w), w.gmail.did]).toEqual([true, ['home', t(6), null], []]);
      press(w, 'e');
      w.sched.advance(5_000);
      expect(w.gmail.did.map((d) => d.op.type)).toEqual(['archive']);
      end();
    });

    it('is Gmail\'s where it is Gmail\'s in our list too, and where something is typed', () => {
      // (Each by itself: what is typed right behind c or / is for the box that is to come, replyKeys.ts.)
      for (const key of ['c', '/']) {
        const { w, end } = tab();
        expect(press(w, key), key).toBe(ALL);
        end();
      }
      const { w, end } = tab();
      for (const key of ['?', ' ']) expect(press(w, key), key).toBe(ALL);
      expect([press(w, 'g'), press(w, 's')]).toEqual([ALL, ALL]);
      const field = doc(w).createElement('input');
      doc(w).body.append(field);
      field.focus();
      for (const key of ['e', 'j', 'Enter']) expect(press(w, key, false, field), key).toBe(ALL);
      field.remove();
      w.sched.advance(5_000);
      expect([at(w), w.gmail.did]).toEqual([['home', t(6), null], []]);
      end();
    });

    it('folds the panel and hands the keys to it at once, or as soon as our keys are here', () => {
      const { w, end } = tab();
      expect(press(w, '\\')).toBe('');
      w.sched.advance(SECOND_MS + 50);
      expect([words(w), rows(w)]).toEqual(['boot list rail', 0]);
      expect(press(w, 'ArrowLeft')).toBe('');
      expect([words(w), w.app.core.view.zone]).toEqual(['boot list wide', 'panel']);
      end();
    });

    it('is not done when the user has gone on to a bundle meanwhile, or types something by the time there are rows', () => {
      const a = tab();
      press(a.w, 'j');
      a.w.sched.advance(SECOND_MS + 50);
      a.w.app.core.show('label:Work');
      a.w.sched.advance(5_000);
      expect(at(a.w)).toEqual(['label:Work', t(6), null]);
      a.end();
      const b = tab();
      press(b.w, 'j');
      const field = doc(b.w).createElement('input');
      doc(b.w).body.append(field);
      field.focus();
      b.w.sched.advance(5_000);
      expect(at(b.w)).toEqual(['home', t(6), null]);
      b.end();
    });

    it("is Gmail's in a tab opened on an email", () => {
      const { before, w } = next({}, { firstList: 1_000, at: 'inbox/' + gmailLongId(t(5)) });
      w.sched.advance(ms);
      for (const key of ['r', 'ArrowDown']) expect(press(w, key), key).toBe(ALL);
      over(w, before);
    });
  });

  it('is done once where our keys were here before our card was', () => {
    const { before, w } = next({}, { row: SECOND_MS + 300, firstList: 1_000 });
    w.sched.advance(SECOND_MS + 350);
    expect([words(w), press(w, 'j')]).toEqual(['boot list wide', '']);
    w.sched.advance(5_000);
    expect([at(w), press(w, 'k'), at(w)]).toEqual([['home', t(3), null], '', ['home', t(6), null]]);
    over(w, before);
  });

  it('held down while our keys come is ours to its end', () => {
    const { before, w } = next({}, { firstList: 1_000 });
    const win = doc(w).defaultView!;
    const heard: string[] = [];
    for (const type of ['keydown', 'keyup']) doc(w).body.addEventListener(type, (e) => heard.push(e.type));
    const send = (type: string, repeat = false): void => void doc(w).body.dispatchEvent(new win.KeyboardEvent(type, { key: 'j', code: 'KeyJ', repeat, bubbles: true, cancelable: true }) as unknown as Event);
    send('keydown');
    w.sched.advance(SECOND_MS + 50);
    send('keyup');
    w.sched.advance(5_000);
    expect([heard, at(w)]).toEqual([[], ['home', t(3), null]]);
    over(w, before);
  });

  it("is Gmail's again when nothing of ours comes", () => {
    const { before, w } = next({}, { alone: true });
    expect(press(w, 'j')).toBe('');
    w.sched.advance(ORPHAN_MS + 10);
    expect(press(w, 'j')).toBe(ALL);
    before.dispose();
    w.gmail.dispose();
  });
});

describe('a slow start', () => {
  it("Gmail's list comes after eight seconds: the grey cards stand until then, and our list is there", () => {
    const { before, w } = next({}, { firstList: 8_000 });
    w.sched.advance(7_990);
    expect([words(w), head(w), grey(w)]).toEqual(['boot list wide', 'Home', ['Starred2']]);
    w.sched.advance(5_000);
    expect([words(w), rows(w), grey(w)]).toEqual(['list - wide', 2, []]);
    over(w, before);
  });

  it("no list comes at all: Gmail's own page is on show in the end, beside our panel, and ours still comes when the list does", () => {
    const { before, w } = next({}, { firstList: null });
    w.sched.advance(SLOW_MS);
    expect([words(w), grey(w)]).toEqual(['boot list wide', ['Starred2']]);
    w.sched.advance(SECOND_MS + 10);
    expect(words(w)).toBe('native - wide');
    // The network is back, and the user goes to the inbox once more.
    w.gmail.firstList = undefined;
    w.gmail.visit('sent');
    w.sched.advance(2_000);
    w.gmail.visit('inbox');
    w.sched.advance(10_000);
    expect(words(w)).toBe('list - wide');
    over(w, before);
  });

  it("no list comes at all in a tab that nothing is known of: Gmail's own page is on show in the end, and our panel beside it", () => {
    const w = switchWorld(MAILS, { settings: PINNED, firstList: null });
    w.sched.advance(SLOW_MS - 100);
    expect(words(w)).toBe('boot - -');
    w.sched.advance(SECOND_MS + 200);
    expect(words(w)).toBe('native - wide');
    over(w);
  });
});

describe('the note of how our screen stood', () => {
  const held = (slot: string | null, first: string | null = null) => firstLooks(() => ({ getItem: (key) => (key === SLOT_NOTE ? slot : key === FIRST_NOTE ? first : null), setItem: () => {} })).read();
  const SLOT = '{"w":264,"bg":"color-mix(in srgb, rgb(255, 255, 255) 96%, #6f8fbf)","mb":"16px"}';

  it('is nothing where it cannot be read, or is no such thing', () => {
    for (const slot of [null, 'no', '[]', '{}', '{"w":0,"bg":"red"}', '{"w":264,"bg":"red"}', SLOT.replace('264', '9000'), SLOT.replace('264', '"264"')]) expect(held(slot), String(slot)).toBeNull();
    expect(
      firstLooks(() => {
        throw new Error('blocked');
      }).read(),
    ).toBeNull();
    expect(held(SLOT, '{"list":-1,"pane":3,"pinned":"many","others":-4}')).toEqual({ width: 264, card: 'rgb(255, 255, 255)', shares: null, mail: null, bundles: [0, 0], cards: true });
    expect(held(SLOT, '{"mail":{"list":40,"pane":60,"rail":true}}')?.mail).toEqual({ list: 40, pane: 60, rail: true });
    expect(held(SLOT, '{"mail":{"list":40,"rail":true}}')?.mail).toBe(null);
    expect(held(SLOT.replace('264', '64'), '{"list":40,"pane":60,"pinned":1,"others":7,"cards":false}')).toEqual({ width: null, card: 'rgb(255, 255, 255)', shares: { list: 40, pane: 60 }, mail: null, bundles: [1, 7], cards: false });
  });

  it('is written when something of it is another than before, in the words of the structure in use', () => {
    const wrote: string[] = [];
    const looks = firstLooks(() => ({ getItem: () => null, setItem: (key, value) => void wrote.push(`${key} ${value}`) }));
    const look = { width: 300, card: 'rgb(255, 255, 255)', shares: null, mail: null, bundles: [1, 2], cards: true } as const;
    looks.keep(look);
    looks.keep({ ...look });
    expect(wrote).toEqual([`${SLOT_NOTE} ${SLOT.replace('264', '300')}`, `${FIRST_NOTE} {"mail":null,"pinned":1,"others":2,"cards":true}`]);
    looks.keep({ ...look, width: null });
    expect(wrote[2]).toBe(`${SLOT_NOTE} ${SLOT.replace('264', '64')}`);
  });
});
