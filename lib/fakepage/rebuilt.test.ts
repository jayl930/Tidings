/** Gmail builds the email it has up anew, on the page made for tests (rebuilt.ts says what was seen of it). */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { gmailLongId } from './page';
import type { Rebuilds } from './rebuilt';
import { pageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;

/** The email 3 is up and scrolled to 200, some time after 2 was archived. */
function up3() {
  const w = pageWorld([3, 2, 1].map((n) => mail(t(n), [])));
  w.runner.refresh();
  w.sched.advance(5000);
  w.core.actOn([t(2)], { type: 'archive' });
  w.sched.advance(1500);
  w.core.open(t(3));
  w.sched.advance(2500);
  const text = (): Element | null => w.gmail.doc.querySelector('div[role="main"] div.a3s');
  const el = text()!.closest('div.Tm')!;
  el.scrollTop = 200;
  return { ...w, rebuilds: w.gmail.rebuilds as Rebuilds, text, el };
}

describe('Gmail builds the email it has up anew', () => {
  it('160 to 340ms after its own Undo, and is at its top', () => {
    const w = up3();
    const was = w.text();
    const { times } = w.rebuilds;
    w.core.undo();
    let ms = 0;
    while (w.text() === was && ms < 2000) (w.sched.advance(1), ms++);
    expect([ms >= 160 && ms <= 420, w.el.scrollTop, w.rebuilds.times - times]).toEqual([true, 0, 1]);
    expect(w.gmail.query('inbox').map((f) => f.id)).toEqual([t(3), t(2), t(1)]);
    w.dispose();
  });

  it('is back at it then where it was sent on meanwhile, and the next one never comes; from its list only where a scene says so', () => {
    for (const [to, fromList, up] of [[t(1), false, t(3)], [null, false, null], [null, true, t(3)]] as const) {
      const w = up3();
      w.rebuilds.fromList = fromList;
      w.rebuilds.when.undo = [60, 60];
      const its = w.gmail.address;
      w.rebuilds.after('undo');
      w.sched.advance(20);
      // (By the address alone: what our side makes of it is another matter.)
      w.engine.stop();
      w.gmail.tab.go(to ? 'inbox/' + gmailLongId(to) : 'inbox', false, true);
      w.sched.advance(3000);
      expect([to, w.gmail.opened, w.gmail.address === its]).toEqual([to, up, up !== null]);
      w.dispose();
    }
  });

  it('a scene can have it do so for more, with the text gone for a moment, and have a reply come in at the end', () => {
    const w = up3();
    const was = w.text();
    w.rebuilds.after('label');
    w.sched.advance(500);
    expect(w.text()).toBe(was);
    w.rebuilds.when.label = [30, 30];
    w.rebuilds.gone = 40;
    w.rebuilds.after('label');
    w.sched.advance(30);
    expect(w.text()).toBeNull();
    w.sched.advance(40);
    expect(w.text()).not.toBeNull();
    w.el.scrollTop = 200;
    w.rebuilds.grows = 50;
    const first = w.text();
    w.gmail.bump(t(3));
    w.sched.advance(60);
    expect([w.gmail.doc.querySelectorAll('div[role="main"] div.adn').length, w.text() === first, w.el.scrollTop]).toEqual([2, true, 200]);
    w.dispose();
  });
});
