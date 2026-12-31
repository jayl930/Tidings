/** Gmail's own views in our look, with everything behind them on Gmail's page (lib/fakepage): when the header is there, what it says, and that Gmail hears of it. (How it looks is seen in a real browser: e2e/v2-gmail-views.mjs.) */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { DRESSED, HOST_ID, VIEW_HEAD_ID } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { gmailLongId } from '../fakepage/page';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
let w: AppWorld;
function up(o: AppWorldOptions = {}): AppWorld {
  w = appWorld([4, 3, 2, 1].map((n) => mail(t(n), ['Work'])), { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(20_000);
  return w;
}
afterEach(() => w.dispose());

const go = (hash: string): void => (w.gmail.visit(hash), w.sched.advance(5000));
/** What the header says, and whether the list is in our look. */
const head = (): [string | null, boolean] => [w.gmail.doc.getElementById(VIEW_HEAD_ID)?.shadowRoot?.querySelector('h1')?.textContent ?? null, w.gmail.doc.documentElement.hasAttribute(DRESSED)];

describe("Gmail's own views in our look", () => {
  it('have a header with their name at the top of their column, and nothing of it is on the inbox', () => {
    up();
    expect(head()).toEqual([null, false]);
    for (const [hash, name] of [['sent', 'Sent'], ['drafts', 'Drafts'], ['trash', 'Trash'], ['spam', 'Spam']] as const) {
      go(hash);
      expect(head(), hash).toEqual([name, true]);
      expect(w.gmail.doc.getElementById(HOST_ID)!.parentElement!.querySelector('div.bkK')!.firstElementChild!.id).toBe(VIEW_HEAD_ID);
    }
    go('inbox');
    expect(head()).toEqual([null, false]);
  });

  it('have Gmail measure its page when the header comes and when it goes, and at no other time', () => {
    up();
    let sized = 0;
    w.gmail.doc.defaultView!.addEventListener('resize', () => sized++);
    go('sent');
    expect(sized).toBe(1);
    w.sched.advance(10_000);
    go('drafts');
    expect(sized).toBe(1);
    go('inbox');
    expect(sized).toBe(2);
  });

  it('an email opened from one has none', () => {
    up();
    go('sent');
    go('sent/' + gmailLongId(t(4)));
    expect(head()).toEqual([null, false]);
    go('sent');
    expect(head()).toEqual(['Sent', true]);
  });

  it('leave nothing behind when bundles are switched off', () => {
    up();
    go('sent');
    w.app.stop();
    expect(head()).toEqual([null, false]);
  });

  it("a search and a label's list of Gmail's are as Gmail has them", () => {
    up();
    go('search/hello');
    expect(head()).toEqual([null, false]);
  });
});
