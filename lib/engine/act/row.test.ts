/** A row of Gmail's that says a change is made, and it is not (row.ts): the mail was changed elsewhere, and the row does not follow. */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type ThreadId } from '../../core/types';
import { pageStarted, type PageWorld } from '../../fakepage/world';
import { mail } from '../../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
let w: PageWorld;
afterEach(() => w.dispose());

/** What the engine answers to the change with this number, asked for now. (Nothing else is asked of it in between.) */
function asks(cmd: number, on: boolean): string {
  const from = w.said.length;
  w.engine.act(cmd, { type: 'read', on }, [t(2)], w.core.mail.tick());
  for (let ms = 0; ms < 5000; ms++) {
    const answer = w.said.slice(from).find((ev) => 'cmd' in ev && ev.cmd === cmd);
    if (answer) return answer.type;
    w.sched.advance(1);
  }
  return 'nothing';
}

describe('a row that says a change is made', () => {
  it.each([true, false])('is gone by once, for what is known here may be old, and then the change is made by the id (read: %s)', (on) => {
    w = pageStarted([3, 2, 1].map((n) => mail(t(n), [], { unread: !on })), { quirks: { bySelf: 0 } });
    w.sched.advance(8000);
    // It was so, and was changed elsewhere: the row does not follow.
    w.gmail.elsewhere(t(2), { type: 'read', on: !on });
    // (A search has said so.)
    w.core.news(INBOX, [{ ...w.core.facts(t(2))!, unread: on }]);
    expect([w.gmail.rowEl(t(2))!.classList.contains('zE'), w.gmail.box.get(t(2))!.unread]).toEqual([!on, on]);
    expect(asks(901, on)).toBe('refused');
    expect(asks(901, on)).toBe('told');
    expect(w.gmail.box.get(t(2))!.unread).toBe(!on);
  });
});
