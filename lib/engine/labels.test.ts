/**
 * Labels through Gmail's own label menu, scene by scene: put on and taken
 * off (act/label.ts), read for the picker (labels.ts), and all of it out of
 * sight and without the user's focus (menu.ts). The page is lib/fakepage's.
 * In every scene the page is looked at every few ms: Gmail's menu is never
 * seen unless the user opened it, and the focus never moves by itself.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Facts, type Op, type ThreadId } from '../core/types';
import { ALL_QUIRKS, NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { changeOf } from './act/changes';
import { labelReader } from './act/label';
import type { Tools } from './act/way';
import { AWAY, labelMenu, listLabels, mainView, moveMenu, readerLabels } from './dom';
import { GmailPort, LABEL_MS, LATE_MS, READ_MS } from './gmailPort';
import { LabelMenu, QUIET, VEIL } from './menu';

const t = (n: number): ThreadId => 'thread-f:' + n;
const label = (name: string, on = true): Op => ({ type: 'label', label: name, on });
const CATS = ['Social', 'Promotions', 'Updates', 'Forums'];

let looks = 0;
/** What an element's sight depends on, and what came of it: working it out anew is slow here. */
const sights = new WeakMap<Element, { of: string; is: string }>();
/** Whether an element is drawn at this moment. (The document of these tests keeps what it worked out until the element itself changes: so it does.) */
const sightOf = (el: Element): string => {
  const root = el.ownerDocument.documentElement;
  const of = [el.className, el.getAttribute('style'), el.hasAttribute(AWAY), root.getAttribute(VEIL), root.hasAttribute(QUIET), root.querySelectorAll('style').length].join();
  const known = sights.get(el);
  if (known?.of === of) return known.is;
  el.setAttribute('data-looked-at', String(++looks));
  const is = el.ownerDocument.defaultView!.getComputedStyle(el).visibility;
  sights.set(el, { of, is });
  return is;
};

/** Every label menu that stands on the page, open or not. */
const standing = (doc: Document): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>('body > div.J-M.aX1')].filter((m) => m.style.display !== 'none');

function scene(mails: readonly Facts[], o: { seed?: number; quirks?: Partial<Quirks>; labels?: string[]; tucked?: string[] } = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING);
  gmail.labels = o.labels ?? [];
  gmail.tucked = new Set(o.tucked);
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const { doc } = gmail;
  const said: PortEvent[] = [];
  let stamp = 0;
  const engine = new GmailPort(
    gmail.env,
    (ev) => {
      // Gmail was told at the press that made the change: not before it, and not later.
      if (ev.type === 'told' && !gmail.quirks.dropped) expect(gmail.did.some((d) => d.cmd === ev.cmd)).toBe(true);
      said.push(ev);
    },
    () => ++stamp,
  );
  /** What the user has the focus in. */
  const own = doc.createElement('input');
  doc.body.append(own);
  gmail.start();
  engine.start();
  engine.read(INBOX, ++stamp);
  sched.drain();
  own.focus();
  /** Every time the focus went somewhere else, or something of Gmail's label menu was seen. */
  const wrong: string[] = [];
  own.addEventListener('blur', () => blurs++);
  let blurs = 0;
  let cmd = 0;
  const s = {
    sched,
    gmail,
    engine,
    doc,
    own,
    said,
    wrong,
    get blurs() {
      return blurs;
    },
    /** The user has opened Gmail's menu: it may be seen. */
    users: false,
    pass(ms: number) {
      for (let i = 0; i < ms; i += 5) {
        sched.advance(5);
        if (!s.users && standing(doc).some((m) => sightOf(m) !== 'hidden')) wrong.push("Gmail's label menu is seen");
        if (doc.activeElement !== own) wrong.push('the focus is somewhere else');
      }
    },
    /** A change is asked for. */
    ask(op: Op, ...ns: number[]) {
      gmail.cmd = ++cmd;
      engine.act(cmd, op, ns.map(t), ++stamp);
      return cmd;
    },
    /** Time passes until this holds, or a minute is over. */
    until(holds: () => boolean) {
      for (let ms = 0; ms < 60_000 && !holds(); ms += 5) s.pass(5);
    },
    /** What became of it, time passing until it is known. */
    end(of = cmd): string {
      for (let ms = 0; ms < 60_000; ms += 5) {
        const ev = said.find((e) => (e.type === 'told' || e.type === 'refused') && e.cmd === of);
        if (ev) return ev.type;
        s.pass(5);
      }
      return 'nothing';
    },
    make(op: Op, ...ns: number[]): string {
      return s.end(s.ask(op, ...ns));
    },
    rest() {
      s.pass(LATE_MS + 5_000);
      sched.drain();
    },
    labels: () => gmail.order.map((id) => `${id.slice(9)}: ${gmail.box.get(id)!.labels.join('+')}`).join(', '),
    open(n: number) {
      engine.open(t(n));
      s.pass(2_500);
    },
    /** One is up that is not put away. */
    menuUp: () => labelMenu(doc) !== null,
    /** The Labels button on show. */
    button: () => (gmail.opened === null ? listLabels(mainView(doc)!)! : readerLabels(doc)!),
    /** The user presses one of Gmail's buttons with the mouse. */
    mouse(el: Element) {
      const win = doc.defaultView!;
      el.dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
      for (const type of ['mousedown', 'mouseup']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true }));
    },
    /** Nothing of all this is left on the page, and nothing was pressed that nobody asked for. */
    clean() {
      expect([wrong, gmail.outOfSight, gmail.ticks(), s.menuUp(), doc.documentElement.hasAttribute(VEIL)]).toEqual([[], [], [], false, false]);
    },
    dispose() {
      engine.stop();
      gmail.dispose();
    },
  };
  return s;
}

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('a label is put on and taken off', () => {
  it('on one row: that conversation alone, with its row ticked for it and unticked after it; Gmail is told once, and its Undo is on offer', () => {
    const s = scene([mail(t(3), ['A']), mail(t(2)), mail(t(1), ['B'])]);
    expect(s.make(label('A'), 2)).toBe('told');
    s.rest();
    // (That Gmail is slow over it depends on when its notice comes.)
    expect([s.labels(), s.gmail.did, s.said.filter((e) => 'cmd' in e && e.type !== 'slow')]).toEqual([
      '3: A, 2: A, 1: B',
      [{ cmd: 1, op: label('A'), ids: [t(2)] }],
      [
        { type: 'told', cmd: 1 },
        { type: 'acked', cmd: 1, undo: true },
      ],
    ]);
    expect(s.make(label('A', false), 3)).toBe('told');
    s.rest();
    expect(s.labels()).toBe('3: , 2: A, 1: B');
    s.clean();
    expect(s.blurs).toBe(0);
    s.dispose();
  });

  it('on several rows: exactly these, in one go with one Undo, through the Apply of the menu', () => {
    const s = scene([mail(t(4)), mail(t(3), ['A']), mail(t(2)), mail(t(1))]);
    // A row ticked by someone else is not labelled with them.
    s.gmail.rowEl(t(1))!.querySelector<HTMLElement>('.oZ-jc')!.click();
    expect(s.make(label('B'), 4, 3)).toBe('refused');
    s.gmail.labels = ['B'];
    s.rest();
    expect(s.make(label('B'), 4, 3)).toBe('told');
    s.rest();
    expect([s.labels(), s.gmail.did.map((d) => d.ids)]).toEqual(['4: B, 3: A+B, 2: , 1: ', [[t(4), t(3)]]]);
    s.clean();
    s.dispose();
  });

  it('only some of them have it: it is put on all, and taken off all, whatever a press makes of it in between', () => {
    for (const on of [true, false]) {
      const s = scene([mail(t(3), ['A']), mail(t(2)), mail(t(1), ['A'])]);
      expect(s.make(label('A', on), 3, 2)).toBe('told');
      s.rest();
      expect([on, s.labels()]).toEqual([on, on ? '3: A, 2: A, 1: A' : '3: , 2: , 1: A']);
      s.clean();
      s.dispose();
    }
  });

  it('in the very step in which the menu comes: over the list, and in the reader, whose toolbar stands in none of the views', () => {
    for (const reads of [false, true]) {
      for (let seed = 1; seed <= 6; seed++) {
        const s = scene([mail(t(2)), mail(t(1), ['A'])], { seed });
        if (reads) s.open(2);
        s.ask(label('A'), 2);
        let stood = 0;
        s.sched.onMoment = () => void (!s.said.some((e) => e.type === 'told') && standing(s.doc).length && stood++);
        expect([s.end(), stood], `${reads}, seed ${seed}`).toEqual(['told', 0]);
        s.sched.onMoment = null;
        s.rest();
        expect([s.labels(), s.sched.ends.size]).toEqual(['2: A, 1: A', 0]);
        s.dispose();
      }
    }
  });

  it('on the email in the reader, with the menu of its own toolbar', () => {
    const s = scene([mail(t(3)), mail(t(2)), mail(t(1), ['A'])]);
    s.open(2);
    expect(s.make(label('A'), 2)).toBe('told');
    s.pass(3_000);
    expect(s.make(label('A', false), 2)).toBe('told');
    s.pass(3_000);
    expect(s.make(label('A'), 2)).toBe('told');
    s.rest();
    expect([s.labels(), s.gmail.opened]).toEqual(['3: , 2: A, 1: A', t(2)]);
    s.clean();
    s.dispose();
  });

  it("on an email the user leaves with Gmail's own Back meanwhile: the reading is over from that moment on, and the label goes on in the list", () => {
    for (const ms of [5, 10, 15]) {
      const s = scene([mail(t(2)), mail(t(1))], { labels: ['A'] });
      s.open(2);
      const from = s.said.length;
      s.ask(label('A'), 2);
      s.pass(ms);
      s.gmail.back();
      s.pass(5);
      expect(s.said.slice(from).map((e) => e.type), `${ms}ms`).toEqual(['left']);
      expect([s.end(), s.gmail.opened]).toEqual(['told', null]);
      s.rest();
      expect(s.said.slice(from).filter((e) => e.type === 'opened' || e.type === 'left')).toHaveLength(1);
      expect(s.labels()).toBe('2: A, 1: ');
      s.clean();
      s.dispose();
    }
  });

  it('Gmail draws its list anew for it 0.9s later: a row it was told to take out by then, and has yet to, is no news', () => {
    let between = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = scene([mail(t(3)), mail(t(2)), mail(t(1))], { seed, labels: ['A'] });
      s.make(label('A'), 2);
      s.pass(700 + 5 * seed);
      const from = s.said.length;
      s.ask({ type: 'archive' }, 2);
      s.end();
      s.rest();
      const since = s.said.slice(from).slice(s.said.slice(from).findIndex((e) => e.type === 'told'));
      const news = since.flatMap((e) => (e.type === 'news' ? [e.rows.map((f) => f.id)] : []));
      expect(news.flat(), `seed ${seed}`).not.toContain(t(2));
      expect(since.filter((e) => e.type === 'gone'), `seed ${seed}`).toEqual([{ type: 'gone', ids: [t(2)] }]);
      if (since.slice(0, since.findIndex((e) => e.type === 'gone')).some((e) => e.type === 'page')) between++; // (Gmail drew its list anew in between: told as 'page'. It is no 'news' any more, for every row says what it said: lib/app/redrawn.test.ts.)
      s.dispose();
    }
    expect(between).toBeGreaterThan(5);
  });

  it('nor is it one where Gmail draws that row anew with another preview in it', () => {
    let stood = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = scene([mail(t(3)), mail(t(2)), mail(t(1))], { seed });
      s.ask({ type: 'archive' }, 2);
      s.end();
      const from = s.said.length;
      if (s.gmail.rowEl(t(2))) stood++;
      s.gmail.reword(t(2), 'other words', true);
      s.rest();
      expect(s.said.slice(from).flatMap((e) => (e.type === 'news' ? e.rows.map((f) => f.id) : [])), `seed ${seed}`).not.toContain(t(2));
      s.dispose();
    }
    expect(stood).toBeGreaterThan(5);
  });

  it('and once it was told to bring such a row back, that one drawn anew is the mail being there again', () => {
    let stood = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = scene([mail(t(3)), mail(t(2)), mail(t(1))], { seed, labels: ['A'] });
      s.make(label('A'), 2);
      s.pass(500 + 5 * seed);
      const archive = s.ask({ type: 'archive' }, 2);
      s.end();
      const was = s.gmail.rowEl(t(2));
      s.gmail.cmd = 90;
      s.engine.undo(90, archive);
      expect(s.end(90)).toBe('told');
      const from = s.said.length;
      if (s.gmail.rowEl(t(2)) === was) stood++;
      s.rest();
      const news = s.said.slice(from).flatMap((e) => (e.type === 'news' ? e.rows.map((f) => f.id) : []));
      expect(news.includes(t(2)), `seed ${seed}`).toBe(s.gmail.rowEl(t(2)) !== was);
      expect(s.labels()).toBe('3: , 2: A, 1: ');
      s.dispose();
    }
    // (Seldom: Gmail mostly takes the row out before its Undo can be pressed.)
    expect(stood).toBeGreaterThan(0);
  });

  it('the label is the one with exactly that path, not one that only looks like it; one the menu keeps back is found with its filter box', () => {
    const s = scene([mail(t(2)), mail(t(1), ['A', 'Work/A', 'A/B'])], { labels: ['a', 'Deep/Down/A', 'Play/Work', 'Work'], tucked: ['Deep/Down/A'] });
    // (Before Work the menu has Play/Work, and behind it Work/A.)
    for (const name of ['Work/A', 'Deep/Down/A', 'Work']) {
      expect(s.make(label(name), 2)).toBe('told');
      s.rest();
    }
    expect(s.labels()).toBe('2: Work/A+Deep/Down/A+Work, 1: A+Work/A+A/B');
    s.clean();
    s.dispose();
  });

  it('a label Gmail does not have cannot be put on: refused in good time, with the menu closed and nothing pressed', () => {
    for (const reader of [false, true]) {
      const s = scene([mail(t(2)), mail(t(1), ['A'])]);
      if (reader) s.open(2);
      const at = s.sched.now;
      expect(s.make(label('Nope'), 2)).toBe('refused');
      expect([s.sched.now - at < LABEL_MS, s.menuUp(), s.gmail.did]).toEqual([true, false, []]);
      s.rest();
      s.clean();
      s.dispose();
    }
  });

  it('a conversation that has the label already, unknown to us, does not lose it by it: refused', () => {
    for (const ns of [[2], [2, 1]]) {
      const s = scene([mail(t(2)), mail(t(1)), mail(t(0), ['A'])]);
      for (const n of ns) s.gmail.elsewhere(t(n), label('A'));
      expect(s.make(label('A'), ...ns)).toBe('refused');
      s.rest();
      expect([s.gmail.box.get(t(2))!.labels, s.gmail.did]).toEqual([['A'], []]);
      s.clean();
      s.dispose();
    }
  });

  it('the menu says what was before the last change: it is opened again until it does not, and nothing is turned over by mistake', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = scene([mail(t(2), ['A']), mail(t(1))], { seed, quirks: { oldMenu: 0.8, noNotice: 0 } });
      for (const on of [false, true, false]) {
        expect([seed, s.make(label('A', on), 2)]).toEqual([seed, 'told']);
        // (The next one waits for the notice of this one, as from the core.)
      }
      s.rest();
      expect([seed, s.labels(), s.gmail.did.map((d) => (d.op as { on: boolean }).on)]).toEqual([seed, '2: , 1: ', [false, true, false]]);
      s.clean();
      s.dispose();
    }
  });

  it('a tick that goes while the menu is on its way: the menu is opened afresh once the rows are ticked again', () => {
    const s = scene([mail(t(3)), mail(t(2)), mail(t(1), ['A'])], { quirks: { lateMenu: 1 } });
    let opened = 0;
    s.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw')?.querySelector('.asb') && opened++));
    s.ask(label('A'), 3, 2);
    s.until(() => opened > 0);
    expect(s.gmail.ticks()).toEqual([t(3), t(2)]);
    s.gmail.rowEl(t(2))!.querySelector<HTMLElement>('.oZ-jc')!.click();
    expect(s.gmail.ticks()).toEqual([t(3)]);
    s.pass(150);
    // (The second press closes the menu that is on its way for the one row, the third opens it for both.)
    expect([s.gmail.ticks(), opened, s.gmail.did]).toEqual([[t(3), t(2)], 3, []]);
    expect(s.end()).toBe('told');
    s.rest();
    expect(s.labels()).toBe('3: A, 2: A, 1: A');
    s.clean();
    s.dispose();
  });

  it('in a reader it goes by the email that is up, whatever the address says: with another one up nothing is pressed', () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    s.open(2);
    const view = mainView(s.doc)!;
    for (const [id, become] of [[t(2), 'opens the menu'], [t(1), 'refused']] as const) {
      const did: string[] = [];
      const tools = {
        loop: { env: { doc: s.doc, now: () => 0 }, limit: () => {}, late: () => false, over: (ev: PortEvent) => did.push(ev.type) },
        menu: { taken: () => false, up: () => null, open: () => (did.push('opens the menu'), null), close: () => {} },
      } as unknown as Tools;
      labelReader({ type: 'act', cmd: 1, op: label('A'), ids: [id], stamp: 0, sent: false, trip: null, ticking: false }, view, changeOf(label('A'))!, tools);
      expect(did).toEqual([become]);
    }
    s.dispose();
  });

  it("one of Gmail's categories: the conversation moves there; out of the one it is in it cannot be taken", () => {
    const s = scene([mail(t(2), ['A']), mail(t(1))]);
    expect(s.make(label('Social'), 2)).toBe('told');
    s.rest();
    expect([s.gmail.category.get(t(2)), s.labels()]).toEqual(['Social', '2: A, 1: ']);
    expect(s.make(label('Social', false), 2)).toBe('refused');
    expect(s.gmail.category.get(t(2))).toBe('Social');
    s.rest();
    s.clean();
    s.dispose();
  });

  it('whatever Gmail does with its menu, its ticks and its presses: nothing but what was asked for is ever changed, on no other mail, and it ends as asked', () => {
    let refused = 0;
    let made = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = scene([mail(t(4)), mail(t(3), ['A']), mail(t(2)), mail(t(1), ['B'])], { seed, quirks: { ...ALL_QUIRKS, bySelf: 0, refused: 0, lateMenu: 0.3, menuBack: 0.4, stuckMenu: 0.4, oldMenu: 0.5, losesTicks: 0.6 } });
      const reader = seed % 3 === 0;
      if (reader) s.open(4);
      const jobs: [Op, number[]][] = reader ? [[label('B'), [4]], [label('A'), [4]], [label('B', false), [4]]] : [[label('B'), [4, 3]], [label('A'), [4]], [label('B', false), [4]]];
      for (const [op, ns] of jobs) {
        const got = s.make(op, ...ns);
        if (got === 'refused') refused++;
        else made++;
      }
      s.rest();
      const at = `seed ${seed}`;
      for (const d of s.gmail.did) {
        const [op, ns] = jobs[d.cmd - 1]!;
        expect([at, d.op, d.ids.every((id) => ns.map(t).includes(id))]).toEqual([at, op, true]);
      }
      expect([at, s.gmail.box.get(t(2))!.labels, s.gmail.box.get(t(1))!.labels]).toEqual([at, [], ['B']]);
      expect([at, s.wrong, s.gmail.outOfSight, s.gmail.ticks(), s.menuUp()]).toEqual([at, [], [], [], false]);
      s.dispose();
    }
    // (The core tries a refused one again. Nine in ten are made at the first try.)
    expect([made + refused, refused < 12]).toEqual([120, true]);
  }, 60_000);
});

describe("the user's focus, and what is seen", () => {
  it('the focus is where it was, to the last letter: nothing is typed into Gmail\'s filter box, and it is not even away for a moment while the menu comes up', () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    s.own.value = 'atlas';
    s.own.setSelectionRange(2, 4);
    s.ask(label('A'), 2);
    // It comes up under the veil, with the focus where it was.
    s.pass(LABEL_MS);
    expect([s.blurs, s.own.selectionStart, s.own.selectionEnd]).toEqual([0, 2, 4]);
    // Closed with nothing picked in it, its own box has the focus for the one step that takes.
    s.engine.labels.readLabels();
    s.pass(READ_MS);
    expect([s.engine.labels.labels()?.length, s.blurs, s.doc.activeElement === s.own]).toEqual([5, 1, true]);
    s.rest();
    s.clean();
    s.dispose();
  });

  it('while a syllable is being put together the focus is not taken even for that step, and the menu works at once the next time, whether it is over by then or not', () => {
    for (const over of [true, false]) {
      const s = scene([mail(t(2)), mail(t(1), ['A'])]);
      const compose = (type: string) => s.own.dispatchEvent(new (s.doc.defaultView!.Event)(type, { bubbles: true }));
      compose('compositionstart');
      s.engine.labels.readLabels();
      s.pass(READ_MS);
      // Gmail still counts it as open: a press on its button alone would only close it.
      const button = s.doc.querySelector('div[role="main"] .mw')!;
      expect([s.engine.labels.labels()?.map((l) => l.label), s.blurs, s.menuUp(), button.getAttribute('aria-expanded')]).toEqual([['A', ...CATS], 0, false, 'true']);
      if (over) {
        // It is closed as soon as that breaks nothing off.
        compose('compositionend');
        s.pass(5);
        expect([button.getAttribute('aria-expanded'), s.blurs]).toEqual(['false', 1]);
      }
      const at = s.sched.now;
      // (Closed first where it is open still, and opened in the same step.)
      expect([over, s.make(label('A'), 2), s.sched.now - at < 70, s.blurs]).toEqual([over, 'told', true, over ? 1 : 0]);
      if (!over) compose('compositionend');
      s.rest();
      expect(s.labels()).toBe('2: A, 1: A');
      s.clean();
      s.dispose();
    }
  });

  it('a tick that goes while the menu is on its way for the very first time, and is not there again as it comes: it is not seen, and the label goes on', () => {
    // (Found by random use, seed 713: Gmail drew the row anew, for an Undo the user had just pressed.)
    let came = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const s = scene([mail(t(2)), mail(t(1), ['A'])], { seed });
      let opened = 0;
      s.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw')?.querySelector('.asb') && opened++));
      s.ask(label('A'), 2);
      s.until(() => opened > 0);
      expect(standing(s.doc), 'it was never up before').toEqual([]);
      // (The row is without its tick for as long as Gmail takes over it.)
      const box = () => s.gmail.rowEl(t(2))!.querySelector<HTMLElement>('.oZ-jc')!;
      for (let ms = 0; ms < 60; ms += 5) {
        if (s.gmail.ticks().length) box().click();
        s.pass(5);
        // (Ours is done with it in the step in which it comes: it stands there no longer than that.)
        if (s.doc.querySelector('body > div.J-M.aX1')) came++;
      }
      expect(s.end()).toBe('told');
      s.rest();
      expect(s.labels()).toBe('2: A, 1: A');
      s.clean();
      s.dispose();
    }
    expect(came).toBeGreaterThan(0);
  });

  it('a menu that comes only when nobody wants it any more is closed, and never seen', () => {
    let late = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = scene([mail(t(2)), mail(t(1), ['A'])], { seed, quirks: { lateMenu: 1, menuBack: 1 } });
      s.engine.labels.readLabels();
      s.pass(300);
      // The picker is closed and Gmail's list left: the reading is over, the menu may still be on its way.
      // (By a link of ours: a press on Gmail's page closes its menus.)
      s.gmail.env.go('sent', true, true);
      for (let i = 0; i < 400; i++) {
        s.pass(5);
        if (s.menuUp()) late++;
      }
      s.gmail.visit('inbox');
      s.rest();
      s.clean();
      s.dispose();
    }
    expect(late).toBeGreaterThan(0);
  });

  it('one closed before it was up, by a button that never opened it before, comes back and is not seen either', () => {
    const s = scene([mail(t(1), ['A'])]);
    for (let i = 0; i < 2; i++) {
      s.engine.labels.readLabels([t(1)]);
      s.pass(LATE_MS + 1_000);
    }
    expect(standing(s.doc)).toEqual([]);
    s.engine.stop();
    const its = s.doc.querySelector<HTMLElement>('body > div.J-M.aX1')!;
    const menu = new LabelMenu(s.gmail.env, () => menu.tend());
    menu.start();
    // (Another list of Gmail's has a button of its own, for the same menu.)
    const button = s.doc.createElement('div');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('mousedown', () => button.setAttribute('aria-expanded', 'true'));
    s.doc.body.append(button);
    expect(menu.open(button, [t(1)])).toBeNull();
    s.pass(15);
    menu.close();
    // (Gmail leaves that list: it closes the menu, which was not up yet, and has it on show a moment later.)
    button.setAttribute('aria-expanded', 'false');
    menu.tend();
    s.pass(80);
    its.style.display = '';
    s.pass(500);
    expect([standing(s.doc), s.wrong, sightOf(its)]).toEqual([[its], [], 'hidden']);
    menu.stop();
    s.dispose();
  });

  it("the user's own label menu is seen as ever, and a label waits until it is closed", () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    s.open(2);
    s.own.blur();
    s.users = true;
    s.mouse(readerLabels(s.doc)!);
    s.sched.advance(50);
    const seen = () => sightOf(labelMenu(s.doc)!);
    expect(seen()).toBe('visible');
    s.ask(label('A'), 2);
    s.sched.advance(3_000);
    expect([seen(), s.gmail.did, s.said.some((e) => e.type === 'told' || e.type === 'refused')]).toEqual(['visible', [], false]);
    s.mouse(readerLabels(s.doc)!);
    s.users = false;
    s.own.focus();
    expect([s.end(), s.labels()]).toEqual(['told', '2: A, 1: A']);
    // Opened right after a change of ours, it is the user's all the same.
    s.pass(500);
    s.users = true;
    s.mouse(readerLabels(s.doc)!);
    s.sched.advance(50);
    expect(seen()).toBe('visible');
    s.dispose();
  });

  it("the user's own label menu that Gmail closed as it went elsewhere, and has put back on show, keeps no label waiting", () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    s.open(2);
    s.own.blur();
    s.users = true;
    s.mouse(readerLabels(s.doc)!);
    s.sched.advance(50);
    // (By the browser's own Back: nothing on the page is pressed, so nobody here puts it away.)
    s.gmail.browserBack();
    s.sched.advance(3_000);
    expect([s.gmail.opened, s.menuUp()]).toEqual([null, true]);
    s.own.focus();
    expect([s.make(label('A'), 2), s.labels()]).toEqual(['told', '2: A, 1: A']);
    s.dispose();
  });

  /** One of the picker's readings, and all that comes of it. */
  const read = (s: ReturnType<typeof scene>, n: number, ms = 300) => {
    s.engine.labels.readLabels([t(n)]);
    s.pass(ms);
  };
  /** What the page says of its label menus: how each is drawn, and what the button on show says. */
  const says = (s: ReturnType<typeof scene>) => [standing(s.doc).map(sightOf), s.button().getAttribute('aria-expanded')];

  it('the menu Gmail puts back on show by itself after it was closed for the first time is never seen, and nothing of it is written over: the next press on its button opens it, and that is one press', () => {
    for (const reader of [false, true]) {
      for (let seed = 1; seed <= 10; seed++) {
        const s = scene([mail(t(2)), mail(t(1), ['A'])], { seed });
        if (reader) s.open(2);
        read(s, 2, 3_000);
        const menu = standing(s.doc)[0]!;
        expect([menu.style.display, menu.style.visibility]).toEqual(['', 'visible']);
        let presses = 0;
        s.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw') && presses++));
        const at = s.sched.now;
        expect([seed, s.make(label('A'), 2), s.sched.now - at <= 80, presses]).toEqual([seed, 'told', true, 1]);
        s.rest();
        expect(s.labels()).toBe('2: A, 1: A');
        s.clean();
        s.dispose();
      }
    }
  });

  it('while it stands there it says how the mail before stood: it is not read and nothing in it is pressed until it was drawn for the mail at hand, however slow Gmail is', () => {
    for (const lateMenu of [0, 1]) {
      for (let seed = 1; seed <= 10; seed++) {
        const s = scene([mail(t(3), ['A']), mail(t(2)), mail(t(1), ['B'])], { seed, quirks: { lateMenu } });
        for (const [n, on] of [[3, 'A'], [2, ''], [1, 'B'], [3, 'A']] as const) {
          read(s, n, READ_MS + 200);
          const said = s.engine.labels.checks([t(n)]);
          expect([seed, n, said && [...said].filter(([, v]) => v !== 'off').map(([l]) => l).join()]).toEqual([seed, n, on]);
        }
        // (The stand-in writes down a press on a label that was drawn for other mail: `clean`.)
        for (const n of [2, 1]) expect([seed, n, s.make(label('A'), n)]).toEqual([seed, n, 'told']);
        expect([seed, s.make(label('A', false), 3)]).toEqual([seed, 'told']);
        s.rest();
        expect([seed, s.labels()]).toEqual([seed, '3: , 2: A, 1: B+A']);
        s.clean();
        s.dispose();
      }
    }
  }, 30_000);

  it('mail that stands just as the mail before did: nothing in the menu tells that Gmail drew it anew, but its button does. It is opened once, for whichever mail', () => {
    // (Gmail may well leave rows as they are that say the same. The page made for tests draws them all anew: here they are put back.)
    for (const other of [false, true]) {
      const s = scene([mail(t(2)), mail(t(1))], { labels: ['A', 'B'] });
      read(s, 2, 1_000);
      const menu = standing(s.doc)[0]!;
      const list = menu.querySelector('.fake-labels')!;
      const rows = [...list.children];
      list.replaceChildren = () => {};
      let presses = 0;
      s.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw') && presses++));
      const at = s.sched.now;
      expect([other, s.make(label('A'), other ? 1 : 2), s.sched.now - at <= 45, presses]).toEqual([other, 'told', true, 1]);
      expect([...list.children]).toEqual(rows);
      s.rest();
      expect(s.labels()).toBe(other ? '2: , 1: A' : '2: A, 1: ');
      s.clean();
      s.dispose();
    }
  });

  it("the user presses Gmail's Labels button while that menu stands there out of sight, or while ours is open: it opens with the focus in its box, says how their mail stands, and is seen; and one press closes it", () => {
    // (Every moment of a reading and of what comes after it, with a syllable being put together or not. In the reader: over our own list nobody sees the button.)
    for (const composing of [false, true]) {
      for (let ms = 0; ms <= 260; ms += 5) {
        const s = scene([mail(t(2), ['A']), mail(t(1))]);
        const at = [composing, ms];
        s.open(2);
        if (composing) s.own.dispatchEvent(new (s.doc.defaultView!.Event)('compositionstart', { bubbles: true }));
        s.engine.labels.readLabels([t(2)]);
        s.pass(ms);
        s.users = true;
        s.own.blur();
        s.mouse(s.button());
        s.sched.advance(50);
        const box = s.doc.activeElement!;
        expect([at, says(s), box.matches('.J-M input.bqf')]).toEqual([at, [['visible'], 'true'], true]);
        expect([at, box.closest('.J-M')!.querySelector('.J-LC[title="A"]')!.getAttribute('aria-checked')]).toEqual([at, 'true']);
        s.sched.advance(3_000);
        expect([at, says(s), s.doc.activeElement === box]).toEqual([at, [['visible'], 'true'], true]);
        s.mouse(s.button());
        expect([at, s.button().getAttribute('aria-expanded'), s.gmail.outOfSight]).toEqual([at, 'false', []]);
        s.dispose();
      }
    }
  }, 60_000);

  it("the mouse goes down on that button and up somewhere else: nothing was opened, and nothing comes into sight for longer than that", () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    s.open(2);
    read(s, 2, 1_000);
    s.users = true;
    const win = s.doc.defaultView!;
    for (const type of ['pointerdown', 'mousedown']) s.button().dispatchEvent(new win.MouseEvent(type, { bubbles: true }));
    for (const type of ['pointerup', 'mouseup']) s.own.dispatchEvent(new win.MouseEvent(type, { bubbles: true }));
    s.sched.advance(100);
    s.users = false;
    s.own.focus();
    s.pass(500);
    expect(says(s)).toEqual([['hidden'], 'false']);
    s.clean();
    s.dispose();
  });

  it("opened by a key of Gmail's, or by a button of another list that opens the same menu, it is the user's just as well: seen, with the focus in its box, whether or not it had to be drawn anew", () => {
    for (const [other, drawn] of [[false, true], [true, true], [true, false]] as const) {
      const at = [other, drawn];
      const s = scene([mail(t(2)), mail(t(1), ['A'])]);
      s.open(2);
      read(s, 2, 1_000);
      if (!drawn) standing(s.doc)[0]!.querySelector('.fake-labels')!.replaceChildren = () => {};
      const button = s.button();
      if (other) {
        // (The same menu, with another button than the one it was opened with before.)
        const next = button.cloneNode(true) as HTMLElement;
        for (const type of ['mousedown', 'mouseup']) next.addEventListener(type, (e) => button.dispatchEvent(new (s.doc.defaultView!.MouseEvent)(e.type)));
        const set = button.setAttribute.bind(button);
        button.setAttribute = (name, value) => (set(name, value), next.setAttribute(name, value));
        button.replaceWith(next);
      }
      s.users = true;
      s.own.blur();
      const press = (type: string) => s.button().dispatchEvent(new (s.doc.defaultView!.MouseEvent)(type));
      // Gmail opens it at its own key: no mouse goes down anywhere.
      s.doc.body.dispatchEvent(new (s.doc.defaultView!.KeyboardEvent)('keydown', { key: 'l', keyCode: 76, bubbles: true }));
      for (const type of ['mousedown', 'mouseup']) press(type);
      s.sched.advance(120);
      expect([at, says(s), s.doc.activeElement === standing(s.doc)[0]!.querySelector('input')]).toEqual([at, [['visible'], 'true'], true]);
      // It is left alone from then on, and a label waits for it.
      s.ask(label('A'), 2);
      s.sched.advance(2_500);
      expect([at, says(s), s.gmail.did]).toEqual([at, [['visible'], 'true'], []]);
      s.dispose();
    }
  });

  it("Gmail's menu Move to is the user's: opened right after a label it is seen at once with the focus in its box, and one Escape closes it", () => {
    for (const reader of [true, false]) {
      const s = scene([mail(t(2)), mail(t(1), ['A'])]);
      if (reader) s.open(2);
      expect(s.make(label('A'), 2)).toBe('told');
      expect(s.doc.querySelectorAll(`[${AWAY}]`)).toHaveLength(1);
      s.own.blur();
      if (!reader) s.gmail.rowEl(t(1))!.querySelector<HTMLElement>('.oZ-jc')!.click();
      s.gmail.moveTo();
      s.sched.advance(30);
      const menu = moveMenu(s.doc)!;
      expect([sightOf(menu), s.doc.activeElement === menu.querySelector('input')]).toEqual(['visible', true]);
      s.sched.advance(3_000);
      expect([sightOf(menu), s.doc.activeElement === menu.querySelector('input')]).toEqual(['visible', true]);
      menu.querySelector('input')!.dispatchEvent(new (s.doc.defaultView!.KeyboardEvent)('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      expect([moveMenu(s.doc), s.gmail.outOfSight]).toEqual([null, []]);
      s.dispose();
    }
  });

  it("Gmail's key for Move to, pressed a moment before our press on the Labels button or after it: that menu comes all the same, and the label after it", () => {
    for (let ms = 0; ms <= 60; ms += 5) {
      const s = scene([mail(t(2)), mail(t(1), ['A'])]);
      s.gmail.keys = true;
      s.open(2);
      s.own.blur();
      const win = s.doc.defaultView!;
      const v = () => {
        for (const type of ['keydown', 'keypress', 'keyup']) s.doc.body.dispatchEvent(new win.KeyboardEvent(type, { key: 'v', keyCode: type === 'keypress' ? 118 : 86, bubbles: true }));
      };
      // (The label is asked for with the key, up to 60ms before it: anywhere in what is done for it.)
      s.ask(label('A'), 2);
      s.sched.advance(ms);
      const told = s.said.some((e) => e.type === 'told');
      v();
      s.sched.advance(1_000);
      expect([ms, moveMenu(s.doc)?.contains(s.doc.activeElement), s.said.some((e) => e.type === 'told')]).toEqual([ms, true, told]);
      s.gmail.moveTo();
      s.own.focus();
      expect([ms, s.end(), s.labels()]).toEqual([ms, 'told', '2: A, 1: A']);
      s.rest();
      s.clean();
      s.dispose();
      // And the key first, the label right behind it.
      const r = scene([mail(t(2)), mail(t(1), ['A'])]);
      r.gmail.keys = true;
      r.open(2);
      r.own.blur();
      const view = r.doc.defaultView!;
      for (const type of ['keydown', 'keypress', 'keyup']) r.doc.body.dispatchEvent(new view.KeyboardEvent(type, { key: 'v', keyCode: type === 'keypress' ? 118 : 86, bubbles: true }));
      r.sched.advance(ms / 4);
      r.ask(label('A'), 2);
      r.sched.advance(1_000);
      expect([ms / 4, moveMenu(r.doc)?.contains(r.doc.activeElement), r.gmail.did]).toEqual([ms / 4, true, []]);
      r.dispose();
    }
  }, 30_000);

  it('a label asked for while Move to is open waits until that is closed, and does not close it', () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    s.open(2);
    s.gmail.moveTo();
    s.sched.advance(30);
    s.ask(label('A'), 2);
    s.engine.labels.readLabels();
    s.sched.advance(1_000);
    expect([!!moveMenu(s.doc), labelMenu(s.doc), s.gmail.did]).toEqual([true, null, []]);
    s.gmail.moveTo();
    s.own.focus();
    expect([s.end(), s.labels()]).toEqual(['told', '2: A, 1: A']);
    s.rest();
    // Nobody is in it any more: a label does not wait for one that was left standing.
    s.gmail.moveTo();
    s.sched.advance(30);
    s.own.focus();
    expect([s.make(label('A', false), 2), moveMenu(s.doc)]).toEqual(['told', null]);
    s.rest();
    s.clean();
    s.dispose();
  });

  it("Gmail's notices are out of sight for as long as that is asked for, our own notice is not", () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    s.engine.labels.quiet(true);
    s.make(label('A'), 2);
    s.pass(1_900);
    const notice = () => sightOf(s.doc.querySelector('div.b8.UC.bAp')!);
    expect(notice()).toBe('hidden');
    s.engine.labels.quiet(false);
    expect(notice()).not.toBe('hidden');
    s.dispose();
  });

  it("stopped in the middle of it, nothing of it is left on the page, no menu comes into sight, and Gmail's button works for the user at once", () => {
    for (const reader of [false, true]) {
      for (const ms of [0, 5, 20, 25, 30, 40, 60, 100, 200]) {
        const s = scene([mail(t(2)), mail(t(1), ['A'])]);
        const at = [reader, ms];
        if (reader) s.open(2);
        s.engine.labels.quiet(true);
        s.engine.labels.readLabels();
        s.ask(label('A'), 2);
        s.pass(ms);
        s.engine.stop();
        s.pass(300);
        expect([at, s.gmail.ticks(), s.doc.documentElement.hasAttribute(VEIL), s.doc.documentElement.hasAttribute(QUIET), !!s.doc.getElementById('tidings-menu'), !!s.doc.querySelector(`[${AWAY}]`)]).toEqual([at, [], false, false, false, false]);
        expect([at, s.wrong, s.gmail.outOfSight]).toEqual([at, [], []]);
        s.own.blur();
        if (!reader) s.gmail.rowEl(t(2))!.querySelector<HTMLElement>('.oZ-jc')!.click();
        s.mouse(s.button());
        s.sched.advance(50);
        expect([at, says(s)]).toEqual([at, [['visible'], 'true']]);
        s.gmail.dispose();
      }
    }
  });
});

/** What the test's own hand does to the page of a scene before anything is asked of it. */
type Hand = (s: ReturnType<typeof scene>) => void;
/** Gmail does not take the first press on the Labels button after each time it was left alone for two seconds. */
const lost: Hand = (s) => {
  let at = -Infinity;
  s.doc.addEventListener(
    'mousedown',
    (e) => {
      if (!(e.target as Element).closest('.mw')) return;
      if (s.sched.now - at > 2_000) e.stopImmediatePropagation();
      at = s.sched.now;
    },
    true,
  );
};
/** The button says nothing of its menu. */
const mute: Hand = (s) => {
  for (const b of s.doc.querySelectorAll('.mw')) {
    const set = b.setAttribute.bind(b);
    b.removeAttribute('aria-expanded');
    b.setAttribute = (name, value) => (name === 'aria-expanded' ? undefined : set(name, value));
  }
};

describe("Gmail's menu when it is slow or comes back, and its button when a press is lost", () => {
  /** The longest a label took, from being asked for to Gmail being told, on a row and in the reader, and how often the button was pressed for one label at the most. */
  const longest = (quirks: Partial<Quirks>, seeds = 24, hand: Hand = () => {}): { ms: number; presses: number } => {
    const most = { ms: 0, presses: 0 };
    for (let seed = 1; seed <= seeds; seed++) {
      const s = scene([mail(t(2)), mail(t(1), ['A'])], { seed, quirks });
      if (seed % 3 === 0) s.open(2);
      let presses = 0;
      s.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw') && presses++), true);
      hand(s);
      for (const on of [true, false, true]) {
        presses = 0;
        const at = s.sched.now;
        expect([seed, s.make(label('A', on), 2)]).toEqual([seed, 'told']);
        most.ms = Math.max(most.ms, s.sched.now - at);
        most.presses = Math.max(most.presses, presses);
        s.pass(2_500);
      }
      s.rest();
      expect([seed, s.labels()]).toEqual([seed, '2: A, 1: A']);
      s.clean();
      s.dispose();
    }
    return most;
  };
  it('its button is pressed a moment after the row was ticked, not in the same step: Gmail has its toolbar to see to first', () => {
    const s = scene([mail(t(2)), mail(t(1), ['A'])]);
    const [ticked, pressed]: number[][] = [[], []];
    s.doc.addEventListener('click', (e) => void ((e.target as Element).closest('.oZ-jc') && ticked!.push(s.sched.now)));
    s.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw') && pressed!.push(s.sched.now)));
    s.make(label('A'), 2);
    s.rest();
    s.engine.labels.readLabels();
    s.pass(READ_MS);
    // (Each ticks the row, presses the button, and takes the tick off again.)
    expect([ticked!.length, pressed!.length]).toEqual([4, 2]);
    for (const [i, at] of pressed!.entries()) expect(at).toBeGreaterThan(ticked![2 * i]!);
    s.rest();
    s.clean();
    s.dispose();
  });

  it('with nothing odd: less than a tenth of a second and one press, also where the menu stands there from the time before', () => {
    const { ms, presses } = longest({});
    expect([ms <= 80, presses]).toEqual([true, 1]);
  }, 30_000);

  it('a press that Gmail does not take is made again at once', () => {
    const { ms, presses } = longest({}, 12, lost);
    expect([ms <= 150, presses]).toEqual([true, 2]);
  }, 30_000);

  it('the menu is slow every time: it is waited for, and its button is not pressed a second time', () => {
    const { ms, presses } = longest({ lateMenu: 1 });
    expect([ms <= 1_650, presses]).toEqual([true, 1]);
    const s = scene([mail(t(2)), mail(t(1), ['A'])], { quirks: { lateMenu: 1 } });
    let once = 0;
    s.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw') && once++));
    expect([s.make(label('A'), 2), once]).toEqual(['told', 1]);
    s.dispose();
  }, 30_000);

  it('where the button says nothing of its menu it takes longer, and still gets there', () => {
    for (const quirks of [{}, { stuckMenu: 1, menuBack: 1 }, { lateMenu: 1, stuckMenu: 1 }]) {
      const { ms } = longest(quirks, 12, mute);
      expect([quirks, ms < LABEL_MS]).toEqual([quirks, true]);
    }
    expect(longest({}, 12, (s) => (mute(s), lost(s))).ms).toBeLessThan(1_700);
  }, 60_000);

  it.each<[string, Hand]>([
    ['the button says that it is closed', lost],
    ['the button says nothing', (s) => (mute(s), lost(s))],
  ])('a menu that stands there from the time before, while the press was lost, is not worked with: nothing in it does anything (%s)', (_what, hand) => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = scene([mail(t(4)), mail(t(3)), mail(t(2)), mail(t(1))], { seed, labels: ['A'], quirks: { menuBack: 1 } });
      hand(s);
      // (Said to be told, and Gmail was not: `scene` finds that out.)
      for (const n of [4, 3, 2, 1]) {
        expect([seed, n, s.make(label('A'), n)]).toEqual([seed, n, 'told']);
        s.pass(2_100);
      }
      s.rest();
      expect([seed, s.labels()]).toEqual([seed, '4: A, 3: A, 2: A, 1: A']);
      s.clean();
      s.dispose();
    }
  }, 30_000);

  it('a menu that Gmail let go of, or that came back, is not taken for the one that was asked for', () => {
    const { ms } = longest({ stuckMenu: 1, menuBack: 1, oldMenu: 0.5 });
    expect(ms).toBeLessThan(1_500);
  }, 30_000);
});

describe('the labels are read', () => {
  const reading = (s: ReturnType<typeof scene>, ...ns: number[]) => {
    let answers = 0;
    const at = s.sched.now;
    let took = -1;
    s.engine.labels.onLabels = () => {
      answers++;
      took = s.sched.now - at;
    };
    s.engine.labels.readLabels(ns.map(t));
    return { answers: () => answers, took: () => took };
  };
  const names = (s: ReturnType<typeof scene>) => s.engine.labels.labels()?.map((l) => l.label).join(' ');

  it("Gmail's own list of them, in its order, with its categories; nothing is changed, and it is over in a moment", () => {
    const s = scene([mail(t(2), ['B']), mail(t(1), ['A'])], { labels: ['Projects/Atlas'] });
    expect(s.engine.labels.labels()).toBe(null);
    s.gmail.category.set(t(2), 'Updates');
    const r = reading(s, 2);
    s.pass(READ_MS + 200);
    expect([r.answers(), r.took() < 200, names(s), s.gmail.did]).toEqual([1, true, 'A B Projects/Atlas Social Promotions Updates Forums', []]);
    // How they stand is known for that mail, and for no other.
    const on = (ns: number[]) => {
      const c = s.engine.labels.checks(ns.map(t));
      return c && [...c].filter(([, v]) => v !== 'off').map(([l, v]) => `${l} ${v}`).join(', ');
    };
    expect([on([2]), on([1]), on([2, 1])]).toEqual(['B on, Updates on', null, null]);
    s.rest();
    reading(s, 2, 1);
    s.pass(READ_MS);
    expect(on([1, 2])).toBe('A some, B some, Updates some');
    s.rest();
    s.clean();
    s.dispose();
  });

  it('with an email up it is read from there; for mail that is not in the list, for the first row', () => {
    const s = scene([mail(t(2), ['B']), mail(t(1), ['A'])]);
    s.open(1);
    reading(s, 1);
    s.pass(READ_MS);
    expect([names(s), s.engine.labels.checks([t(1)])?.get('A'), s.gmail.opened]).toEqual(['A B Social Promotions Updates Forums', 'on', t(1)]);
    s.engine.close();
    s.rest();
    const r = reading(s, 9);
    s.pass(READ_MS);
    expect([r.answers(), r.took() < 200, s.engine.labels.checks([t(9)])]).toEqual([1, true, null]);
    s.rest();
    s.clean();
    s.dispose();
  });

  it('it is answered in any case, within two seconds: with no mail at all, in some other place of Gmail\'s, with a menu that does not come', () => {
    const none = scene([]);
    const a = reading(none);
    none.pass(2_000);
    expect([a.answers(), names(none)]).toEqual([1, undefined]);
    none.dispose();

    const away = scene([mail(t(1), ['A'])]);
    away.gmail.visit('sent');
    away.pass(1_000);
    const b = reading(away, 1);
    away.pass(2_000);
    expect([b.answers(), names(away)]).toEqual([1, undefined]);
    away.dispose();

    const dead = scene([mail(t(1), ['A'])]);
    reading(dead, 1);
    dead.pass(READ_MS);
    expect(names(dead)).toBe('A Social Promotions Updates Forums');
    dead.rest();
    dead.doc.querySelector('div[role="main"] .mw')!.remove();
    const c = reading(dead, 1);
    dead.pass(2_000);
    // What was read before is still known.
    expect([c.answers(), names(dead)]).toEqual([1, 'A Social Promotions Updates Forums']);
    dead.rest();
    dead.clean();
    dead.dispose();
  });

  it('it comes after the change that is being made, and before the next one', () => {
    const s = scene([mail(t(3)), mail(t(2)), mail(t(1), ['A'])]);
    const first = s.ask({ type: 'archive' }, 3);
    const r = reading(s, 2);
    s.end(first);
    // The next change is asked for at once, and waits for the reading: not for its answer, for the menu to be free.
    const next = s.ask(label('A'), 2);
    s.pass(READ_MS);
    expect([r.answers(), names(s)]).toEqual([1, 'A Social Promotions Updates Forums']);
    expect(s.end(next)).toBe('told');
    s.rest();
    expect([s.gmail.box.get(t(3))!.inbox, s.labels()]).toEqual([false, '3: , 2: A, 1: A']);
    s.clean();
    s.dispose();
  });

  it("the user leaves the email with Gmail's own Back while they are read: the reading is over from that moment on, not once the menu is done with, also with a change waiting for it", () => {
    for (const waits of [false, true]) {
      const s = scene([mail(t(2)), mail(t(1))], { labels: ['A'], quirks: { lateMenu: 1 } });
      s.open(2);
      const from = s.said.length;
      const r = reading(s, 2);
      if (waits) s.ask(label('A'), 2);
      s.pass(30);
      s.gmail.back();
      s.pass(5);
      expect([s.said.slice(from).map((e) => e.type), r.answers()], `with a change: ${waits}`).toEqual([['left'], 0]);
      if (waits) expect(s.end()).toBe('told');
      s.rest();
      expect(s.said.slice(from).filter((e) => e.type === 'opened' || e.type === 'left')).toHaveLength(1);
      expect([r.answers(), s.labels()]).toEqual([1, `2: ${waits ? 'A' : ''}, 1: `]);
      s.clean();
      s.dispose();
    }
  });

  it('asked for in the middle of a change, it leaves that alone: no row but those of the change is ticked until Gmail was told', () => {
    const s = scene([mail(t(3)), mail(t(2)), mail(t(1), ['A'])], { quirks: { lateMenu: 1 } });
    const change = s.ask(label('A'), 3, 2);
    s.until(() => s.gmail.ticks().length === 2);
    const r = reading(s, 1);
    const ticked = new Set<string>();
    s.until(() => {
      ticked.add(s.gmail.ticks().join(' '));
      return s.said.some((e) => e.type === 'told' && e.cmd === change);
    });
    expect([[...ticked].filter((ids) => ids.includes(t(1))), s.gmail.did.length]).toEqual([[], 1]);
    s.rest();
    expect([r.answers(), s.labels()]).toEqual([1, '3: A, 2: A, 1: A']);
    s.clean();
    s.dispose();
  });

  it('right after a label that was not found, or that was put on, with Gmail slow to draw its menu: what stands there from before is not taken for how things are', () => {
    const ways: [string, (s: ReturnType<typeof scene>) => string | undefined, string][] = [
      // (What was looked for stays in its filter box, and nothing else is listed.)
      ['Work', names, 'Homework Social Promotions Updates Forums'],
      // (The menu goes with the press, and says to the end what was before it.)
      ['Social', (s) => s.engine.labels.checks([t(2)])?.get('Social'), 'on'],
    ];
    for (const [name, is, right] of ways) {
      const said = new Set<string | undefined>();
      // (And where the button says nothing, and a press on it is lost: what stands there is as old as it was.)
      for (let seed = 1; seed <= 24; seed++) {
        const s = scene([mail(t(2)), mail(t(1), ['Homework'])], { seed });
        expect([name, s.make(label(name), 2)]).toEqual([name, name === 'Work' ? 'refused' : 'told']);
        s.pass(200);
        expect(standing(s.doc).length).toBe(1);
        s.gmail.quirks.lateMenu = 1;
        if (seed > 12) (mute(s), lost(s));
        reading(s, 2);
        s.pass(READ_MS);
        said.add(is(s));
        s.rest();
        s.clean();
        s.dispose();
      }
      // (Slower than a reading may take, Gmail has said nothing.)
      expect([name, [...said].filter((x) => x !== undefined)]).toEqual([name, [right]]);
    }
  }, 30_000);

  it('asked for again meanwhile, it is one reading and one answer, for the mail asked for last', () => {
    const s = scene([mail(t(2), ['B']), mail(t(1), ['A'])]);
    s.engine.labels.readLabels([t(2)]);
    s.pass(30);
    const r = reading(s, 1);
    s.pass(READ_MS + 200);
    expect([r.answers(), s.engine.labels.checks([t(1)])?.get('A'), s.engine.labels.checks([t(2)])]).toEqual([1, 'on', null]);
    s.rest();
    s.clean();
    s.dispose();
  });
});
