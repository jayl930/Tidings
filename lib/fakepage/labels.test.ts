/**
 * Gmail's label menu on the page made for tests, with nobody but the user
 * at it: what real Gmail was seen to do (2026-12-14 to 2026-12-24), in the
 * times measured there. The engine's scenes about labels rest on this.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { NO_QUIRKS, type Quirks } from './page';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;

function gmail(mails: readonly Facts[], seed = 1, quirks: Partial<Quirks> = {}) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0, ...quirks }, DEFAULT_GROUPING);
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
  const fire = (el: Element, ...types: string[]): void => {
    for (const type of types) el.dispatchEvent(new (el.ownerDocument.defaultView!.MouseEvent)(type, { bubbles: true }));
  };
  const menus = () => [...page.doc.querySelectorAll<HTMLElement>('body > div.J-M.agd.aYO.jQjAxd.aX1[role="menu"]')];
  const menu = () => menus().find((m) => m.style.display !== 'none');
  const box = () => menu()!.querySelector<HTMLInputElement>('input.bqf')!;
  const items = () => [...(menu()?.querySelectorAll('div.J-LC[role="menuitemcheckbox"]') ?? [])];
  const apply = () => [...menu()!.querySelectorAll<HTMLElement>('div.J-JK[role="menuitem"]')].find((e) => e.textContent!.trim() === 'Apply')!;
  return {
    page,
    sched,
    menus,
    menu,
    apply,
    tick: (n: number) => fire(page.rowEl(t(n))!.querySelector('.oZ-jc')!, 'click'),
    /** The Labels button of the toolbar on show. */
    button: () => page.doc.querySelector<HTMLElement>(`${page.opened === null ? 'div[role="main"]' : 'div.aeH'} div.T-I.J-J5-Ji.T-I-Js-Gs.mw.T-I-ax7.L3`)!,
    press: (el: Element) => fire(el, 'mousedown', 'mouseup'),
    pick(label: string) {
      fire(items().find((e) => e.getAttribute('title') === label)!, 'mousedown', 'mouseup', 'click');
    },
    fire,
    /** What the menu says, the categories left out. */
    says: () => items().map((e) => `${e.getAttribute('title')} ${e.getAttribute('aria-checked')}`).filter((l) => !/^(Social|Promotions|Updates|Forums) false/.test(l)).join(', '),
    find(text: string) {
      box().value = text;
      box().dispatchEvent(new (page.doc.defaultView!.Event)('input', { bubbles: true }));
      sched.advance(50);
    },
    escape: (at: Element = box()) => void at.dispatchEvent(new (page.doc.defaultView!.KeyboardEvent)('keydown', { key: 'Escape', keyCode: 27, bubbles: true })),
    focused: () => page.doc.activeElement === (menu() ? box() : null),
    labels: (...ns: number[]) => ns.map((n) => page.box.get(t(n))!.labels.join('+')).join(' | '),
    chips: (n: number) => [...page.rowEl(t(n))!.querySelectorAll('.at[title]')].map((e) => e.getAttribute('title')).join('+'),
    said: () => (page.doc.querySelector('.b8.UC.bAp .vh')?.textContent ?? '').replace(/\u00a0+/g, ' '),
    undo: () => fire(page.doc.querySelector('.b8.UC.bAp #link_undo')!, 'click'),
  };
}

describe("Gmail's label menu on the page made for tests", () => {
  it('the button is on show while a row is ticked, beside Move to; the menu comes some 36ms after the press, with the focus in its filter box', () => {
    const g = gmail([mail(t(2), ['A']), mail(t(1))]);
    const group = () => g.button().closest<HTMLElement>('.G-Ni')!;
    expect([group().style.display, g.menus().length, !!g.button().querySelector('div.asb'), !!group().querySelector('.ns div.ase')]).toEqual(['none', 0, true, true]);
    g.tick(2);
    expect(group().style.display).toBe('');
    g.press(g.button());
    g.sched.advance(19);
    expect(g.menu()).toBe(undefined);
    g.sched.advance(30);
    expect([g.says(), g.focused(), g.apply().style.display]).toEqual(['A true', true, 'none']);
    // The button closes it, and it stays in the page.
    g.press(g.button());
    expect([g.menu(), g.menus().length]).toEqual([undefined, 1]);
    // Hidden by a style sheet, it does not take the focus.
    const st = g.page.doc.createElement('style');
    st.textContent = 'body > div.J-M { visibility: hidden !important; }';
    g.page.doc.head.append(st);
    g.press(g.button());
    g.sched.advance(50);
    expect([g.says(), g.focused()]).toEqual(['A true', false]);
  });

  it('with one conversation a press on a label is done at once, and the menu closes; the notice offers Undo, and the chip follows', () => {
    const g = gmail([mail(t(2), ['A']), mail(t(1), ['B'])]);
    g.tick(2);
    g.press(g.button());
    g.sched.advance(50);
    g.pick('B');
    expect([g.labels(2, 1), g.menu(), g.chips(2)]).toEqual(['A+B | B', undefined, 'A']);
    g.sched.advance(1900);
    expect([g.chips(2), g.said(), g.page.ticks()]).toEqual(['A+B', 'Conversation added to "B". Undo', [t(2)]]);
    g.undo();
    g.sched.advance(200);
    expect([g.labels(2), g.chips(2)]).toEqual(['A', 'A']);
    expect(g.page.did.map((d) => [d.op, d.ids])).toEqual([
      [{ type: 'label', label: 'B', on: true }, [t(2)]],
      [{ type: 'label', label: 'B', on: false }, [t(2)]],
    ]);
  });

  it('with several it waits for its Apply, and Undo gives back the labels each had', () => {
    const g = gmail([mail(t(3), ['A']), mail(t(2)), mail(t(1))]);
    g.tick(3);
    g.tick(2);
    g.press(g.button());
    g.sched.advance(50);
    expect(g.says()).toBe('A mixed');
    g.pick('A');
    expect([g.says(), g.labels(3, 2, 1), g.apply().style.display]).toEqual(['A true', 'A |  | ', '']);
    g.fire(g.apply(), 'mousedown', 'mouseup', 'click');
    expect([g.labels(3, 2, 1), g.menu()]).toEqual(['A | A | ', undefined]);
    g.sched.advance(1900);
    expect(g.said()).toBe('2 conversations added to "A". Undo');
    g.undo();
    g.sched.advance(200);
    expect(g.labels(3, 2, 1)).toBe('A |  | ');
  });

  it('a label it does not show is found by writing into the filter box', () => {
    const g = gmail([mail(t(1), ['A'])]);
    g.page.labels = ['Projects/Atlas'];
    g.page.tucked.add('Projects/Atlas');
    g.tick(1);
    g.press(g.button());
    g.sched.advance(50);
    expect(g.says()).toBe('A true');
    g.find('projects/at');
    expect(g.says()).toBe('Projects/Atlas false');
    g.find('');
    expect(g.says()).toBe('A true');
  });

  it("the reader's menu is another one, for the email that is up, whose head shows the label", () => {
    const g = gmail([mail(t(2)), mail(t(1), ['A'])]);
    g.fire(g.page.rowEl(t(2))!.querySelector('.bog')!, 'click');
    g.sched.advance(200);
    g.press(g.button());
    g.sched.advance(50);
    g.pick('A');
    g.sched.advance(500);
    expect([g.labels(2), [...g.page.doc.querySelectorAll('div[role="main"] .ha .hN')].map((e) => e.textContent)]).toEqual(['A', ['Inbox', 'A']]);
  });

  it('Escape closes it only in its own filter box, and only while that has the focus', () => {
    const g = gmail([mail(t(1), ['A'])]);
    g.tick(1);
    g.press(g.button());
    g.sched.advance(50);
    g.escape(g.page.doc.body);
    expect(!!g.menu()).toBe(true);
    g.menu()!.querySelector<HTMLInputElement>('input.bqf')!.blur();
    g.escape();
    expect(!!g.menu()).toBe(true);
    g.menu()!.querySelector<HTMLInputElement>('input.bqf')!.focus();
    g.escape();
    expect(!!g.menu()).toBe(false);
  });

  it('a conversation is in one category at most: another one takes it over, and nothing takes it out', () => {
    const g = gmail([mail(t(1), ['A'])]);
    g.page.category.set(t(1), 'Social');
    const pick = (label: string) => {
      g.press(g.button());
      g.sched.advance(50);
      const says = g.says();
      g.pick(label);
      return says;
    };
    g.tick(1);
    expect([pick('Forums'), g.page.category.get(t(1)), g.labels(1)]).toEqual(['A true, Social true', 'Forums', 'A']);
    expect([pick('Forums'), g.page.category.get(t(1)), g.menu()]).toEqual(['A true, Forums true', 'Forums', undefined]);
    g.sched.advance(1900);
    g.undo();
    expect(g.page.category.get(t(1))).toBe('Social');
  });

  it('what nobody asked for is written down: Create new, Manage labels, Move to, a key in its filter box', () => {
    const g = gmail([mail(t(1), ['A'])]);
    g.tick(1);
    g.press(g.button());
    g.sched.advance(50);
    for (const act of [14, 78]) g.fire(g.menu()!.querySelector(`[act="${act}"]`)!, 'mousedown', 'mouseup', 'click');
    g.menu()!.querySelector('input.bqf')!.dispatchEvent(new (g.page.doc.defaultView!.KeyboardEvent)('keydown', { key: 'w', keyCode: 87, bubbles: true }));
    g.press(g.page.doc.querySelector('div[role="main"] .ns')!);
    expect(g.page.outOfSight).toEqual(['"Create new" in Gmail\'s label menu', '"Manage labels" in Gmail\'s label menu', "the key w went into the filter box of Gmail's label menu", 'Move to']);
  });

  it('now and then it comes late, says what was before, comes back for a moment, or is let go of still up; and a tick goes as the list is drawn anew', () => {
    const late = gmail([mail(t(1), ['A'])], 1, { lateMenu: 1 });
    late.tick(1);
    late.press(late.button());
    late.sched.advance(150);
    expect(late.menu()).toBe(undefined);
    late.sched.advance(1400);
    expect(!!late.menu()).toBe(true);

    const old = gmail([mail(t(1), ['A'])], 1, { oldMenu: 1, losesTicks: 1 });
    old.tick(1);
    old.press(old.button());
    old.sched.advance(50);
    old.pick('A');
    old.press(old.button());
    old.sched.advance(50);
    expect([old.says(), old.labels(1)]).toEqual(['A true', '']);
    old.press(old.button());
    old.sched.advance(1000);
    expect(old.page.ticks()).toEqual([]);

    const back = gmail([mail(t(1), ['A'])], 1, { menuBack: 1 });
    back.tick(1);
    back.press(back.button());
    back.sched.advance(50);
    back.press(back.button());
    const up: boolean[] = [];
    for (let i = 0; i < 60; i++) {
      up.push(!!back.menu());
      back.sched.advance(20);
    }
    expect([up[0], up.includes(true), up[59]]).toEqual([false, true, false]);

    const stuck = gmail([mail(t(1), ['A'])], 1, { stuckMenu: 1 });
    stuck.tick(1);
    stuck.press(stuck.button());
    stuck.sched.advance(50);
    stuck.escape();
    expect(!!stuck.menu()).toBe(true);
    // Nothing in it does anything any more, and its button opens it afresh.
    stuck.pick('A');
    expect(stuck.labels(1)).toBe('A');
    stuck.press(stuck.button());
    stuck.sched.advance(50);
    stuck.pick('A');
    expect(stuck.labels(1)).toBe('');
  });
});
