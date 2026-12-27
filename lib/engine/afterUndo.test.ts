/**
 * The user takes two emails back with a third one open beside the list, and
 * goes on at once: z z, and a key or a click right behind it. Gmail's own Undo
 * for the first z has Gmail build the open email anew 160 to 340ms later, and
 * Gmail is back at that then, whatever it was sent to meanwhile
 * (lib/fakepage/rebuilt.ts, live round 25). The last key decides which email is
 * read (strays.ts, `anew`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { gmailLongId } from '../fakepage/page';
import { letGo, num, t, watchedTab } from '../fakepage/watchedTab';

afterEach(letGo);

type Tab = ReturnType<typeof watchedTab>;

/** 8 and 7 are archived, 6 is up. `late`: how often what Gmail is sent on from comes up all the same. */
function third(seed: number, late = 0): Tab {
  const s = watchedTab(seed, late, { page: 9 });
  s.to(8);
  s.key('e');
  s.pass(200);
  s.key('e');
  s.pass(1500);
  s.key('Enter');
  s.pass(2500);
  expect([num(s.core.view.open), s.up()]).toEqual(['6', '6']);
  s.seen();
  return s;
}

const click = (s: Tab, n: number): void => {
  const row = s.doc.querySelector<HTMLElement>(`#tidings-list [data-tidings-row="${t(n)}"]`)!;
  for (const type of ['mousedown', 'mouseup', 'click']) row.dispatchEvent(new (s.doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event);
};

/** What the user does, and the email they read from then on, for good. */
const ON: [what: string, does: (s: Tab) => void, to: string][] = [
  ['j', (s) => s.key('j'), '5'],
  ['k', (s) => s.key('k'), '7'],
  ['j j', (s) => s.key('j', 'j'), '4'],
  ['a click on a row further down', (s) => click(s, 3), '3'],
  ['Escape', (s) => s.key('Escape'), '-'],
  ['e', (s) => s.key('e'), '5'],
];

describe('z z with an email open, and on from it at once', () => {
  it.each(ON)('%s: it counts, however soon Gmail builds the email anew and goes back to it', (what, does, to) => {
    let back = 0;
    // (So long after the press of its Undo, ms, and so long between the keys.)
    for (const [ms, pace] of [[20, 5], [60, 15], [160, 15], [200, 60], [250, 100], [340, 15], [340, 160]] as const) {
      const s = third(ms);
      const { rebuilds, tab } = s.gmail;
      rebuilds.when.undo = [ms, ms];
      rebuilds.fromList = true;
      const its = s.gmail.address;
      s.key('z');
      s.pass(pace);
      s.key('z');
      s.pass(pace);
      does(s);
      const go = tab.go.bind(tab);
      tab.go = (hash, step, ours, ...more) => (!ours && hash === its && back++, go(hash, step, ours, ...more));
      // (3s after that it is left for the trip.)
      s.pass(2000, () => expect([ms, num(s.core.view.open)]).toEqual([ms, to]));
      expect([ms, s.up(), num(s.w.app.engine.showing()), s.seen().native], `${s.gmail.address}`).toEqual([ms, to, to, false]);
      s.pass(12_000);
      const inbox = s.gmail.query('inbox').map((f) => num(f.id)).join(' ');
      expect([ms, num(s.core.view.open), s.up(), inbox]).toEqual([ms, to, to, what === 'e' ? '9 8 7 5 4 3 2 1' : '9 8 7 6 5 4 3 2 1']);
    }
    // (Told that it is archived Gmail leaves the email before that.)
    if (what !== 'e') expect(back).toBeGreaterThan(0);
  }, 60_000);

  it('Gmail takes several times to let go of it, and the next one can come up twice', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const s = third(seed, 1);
      s.gmail.rebuilds.when.undo = [150, 150];
      s.key('z', 'z', 'j');
      s.pass(150);
      s.gmail.rebuilds.after('undo');
      s.pass(2500, () => expect(num(s.core.view.open), `seed ${seed}`).toBe('5'));
      expect([s.up(), s.seen().native], `seed ${seed}`).toEqual(['5', false]);
    }
  }, 60_000);

  it("Gmail's own Undo pressed by the user, and j behind it", () => {
    const s = third(1);
    s.key('Escape');
    s.pass(1500);
    s.key('e');
    s.pass(700);
    s.key('Enter');
    s.until(() => s.up() === '5');
    s.pass(200);
    const link = s.doc.getElementById('link_undo')!;
    for (const type of ['mousedown', 'mouseup', 'click']) link.dispatchEvent(new (s.doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event);
    s.pass(30);
    s.key('j');
    s.pass(4000, () => expect(num(s.core.view.open)).toBe('4'));
    expect(s.up()).toBe('4');
    expect(s.gmail.query('inbox').map((f) => num(f.id)).join(' ')).toBe('9 6 5 4 3 2 1');
  });

  it('back to it by the browser is the user going there', () => {
    const s = third(1);
    s.key('z', 'z', 'j');
    s.pass(1500);
    expect(s.up()).toBe('5');
    s.gmail.visit('inbox/' + gmailLongId(t(6)));
    s.pass(2000);
    expect([num(s.core.view.open), s.up()]).toEqual(['6', '6']);
  });
});
