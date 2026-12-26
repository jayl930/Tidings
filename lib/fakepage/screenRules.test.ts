/**
 * The rules of random use (screenRules.ts) looked at themselves, where one of
 * them says more than that two things are the same: what it lets pass, and
 * that it still sees what it is there for.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PANEL } from '../core/panel';
import { HOME, INBOX, labelView, type ThreadId } from '../core/types';
import { HOST_ID, PANEL_ID } from '../engine/column';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';
import { gmailLongId } from './page';
import { screenAtRest, screenRules } from './screenRules';
import { pageStarted, pageWorld, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
let w: PageWorld;
afterEach(() => w.dispose());

describe("the chip that says which of Gmail's tabs mail is in", () => {
  /** 3 is in Primary, 2 in Social. */
  const tabs = (): void => {
    w = pageStarted([mail(t(3), ['A']), mail(t(2), ['A'])], { screen: true, divided: 'tabs', categories: { [t(2)]: 'Social' } });
    w.core.show(INBOX);
    w.sched.advance(1000);
  };
  const row = (n: number): HTMLElement => w.gmail.doc.querySelector<HTMLElement>(`#${HOST_ID} [${ROW}="${t(n)}"]`)!;
  const chips = (n: number): (string | null)[] => [...row(n).querySelectorAll('.at')].map((c) => c.getAttribute('title'));
  const rules = (): void => (screenRules(w), screenAtRest(w));

  it('is on our row as on that of Gmail, and the rules want it there', () => {
    tabs();
    expect([chips(3), chips(2)]).toEqual([['A'], ['Social', 'A']]);
    expect(rules).not.toThrow();
    row(2).querySelector('.at[title="Social"]')!.parentElement!.remove();
    expect(rules).toThrow(`${t(2)} shows the tab "", and Gmail has it in "Social"`);
  });

  it('stands before the labels', () => {
    tabs();
    const chip = row(2).querySelector('.at[title="Social"]')!.parentElement!;
    chip.parentElement!.append(chip);
    expect(rules).toThrow(`${t(2)} shows its tab in the wrong place: [A, Social]`);
  });

  it("may be the one before, for mail that was moved to another tab, until all is read again. One it never was in it cannot say", () => {
    tabs();
    screenRules(w);
    w.gmail.category.set(t(2), 'Updates');
    expect(() => screenRules(w)).not.toThrow();
    expect(() => screenAtRest(w)).toThrow(`${t(2)} shows the tab "Social", and Gmail has it in "Updates"`);
    row(2).querySelector('.at[title="Social"]')!.setAttribute('title', 'Forums');
    expect(() => screenRules(w)).toThrow(`${t(2)} shows the tab "Forums", and Gmail has it in "Social" or "Updates"`);
  });

  it('is on no row of an inbox without tabs', () => {
    w = pageStarted([mail(t(3), ['A'])], { screen: true });
    w.core.show(INBOX);
    w.sched.advance(1000);
    expect(rules).not.toThrow();
    row(3).querySelector('.at')!.setAttribute('title', 'Social');
    expect(rules).toThrow(t(3));
  });
});

describe('the rows of our list', () => {
  it('are all of the bundle but for an email of a further page the user went to by its address: that one gets its row with its page', () => {
    w = pageWorld([5, 4, 3, 2, 1].map((n) => mail(t(n))), { screen: true, split: true, page: 2 });
    w.core.show(INBOX);
    const there = (): (string | null)[] => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => r.getAttribute(ROW));
    while (!there().length) w.sched.advance(10);
    // (The reading of the further pages is cut short by it.)
    w.gmail.visit('inbox/' + gmailLongId(t(1)));
    const without = new Set<string>();
    for (let n = 0; n < 1000; n++) {
      w.sched.advance(20);
      screenRules(w);
      if (there().length) for (const id of w.core.rows()) if (!there().includes(id)) without.add(id);
    }
    expect([...without]).toEqual([t(1)]);
    w.core.close();
    w.runner.refresh();
    w.sched.drain();
    expect(there()).toEqual([5, 4, 3, 2, 1].map(t));
    expect(() => screenAtRest(w)).not.toThrow();
    w.gmail.doc.querySelector(`#${HOST_ID} [${ROW}="${t(3)}"]`)!.remove();
    expect(() => screenRules(w)).toThrow('our list has');
  });
});

describe('the panel, in the first moments of a tab', () => {
  it('lists Home alone until a row of the inbox is there, though a pinned label is a bundle with nothing in it. From then on every bundle has to be there', () => {
    w = pageWorld([mail(t(2), ['A']), mail(t(1))], { screen: true, grouping: { ...DEFAULT_PANEL, pinned: ['B'] } });
    const listed = (): (string | null)[] => [...(w.gmail.doc.getElementById(PANEL_ID)?.shadowRoot?.querySelectorAll(`[${KEY}]`) ?? [])].map((r) => r.getAttribute(KEY));
    while (!listed().length) w.sched.advance(1);
    expect([listed(), w.core.bundles().map((b) => b.key)]).toEqual([[HOME], [HOME, labelView('B')]]);
    expect(() => screenRules(w)).not.toThrow();
    while (listed().length < 2) w.sched.advance(5);
    expect(() => screenRules(w)).not.toThrow();
    for (const r of [...w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll(`[${KEY}]`)].slice(1)) r.remove();
    expect(() => screenRules(w)).toThrow(`the panel has [${HOME}], and the core's entries are [`);
  });
});
