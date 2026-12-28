import { it } from 'vitest';
import { INBOX, type ThreadId } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { firstTab, nextTab } from '../fakepage/leaves';
import type { SwitchWorld } from '../fakepage/switchWorld';
import { stageOf } from '../engine/column';
import { mail } from '../sim/world';
const t = (n: number): ThreadId => 'thread-f:' + n;
function key(w: SwitchWorld, k: string): void {
  const { doc } = w.gmail;
  const to = doc.activeElement ?? doc.body ?? doc.documentElement;
  for (const type of ['keydown', 'keyup']) to.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
it('looks', () => {
  const a = firstTab([8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), [])), { split: true, page: 3 });
  a.sched.advance(30_000);
  a.app.core.show(INBOX);
  a.app.core.open(t(7));
  a.sched.advance(4000);
  const before = structuredClone(a.gmail.box.get(t(7))!);
  key(a, 'e');
  a.sched.advance(30);
  const w = nextTab(a, { way: 'closed', split: true, page: 3, at: 'inbox/' + gmailLongId(t(7)), lost: [before] });
  const t0 = w.sched.now;
  w.sched.advance(Number(process.env.E ?? 500));
  key(w, 'Escape');
  let was = '';
  for (let i = 0; i < 6000; i++) {
    const { app } = w;
    const o = (app as any);
    const s = JSON.stringify([w.gmail.address, stageOf(w.gmail.doc), app?.core.view.open, app?.core.view.guest, app?.core.view.key, app?.engine.arrivesOn, app?.engine.arriving, app?.core.rows(INBOX).length, app?.core.readThrough, app?.core.commands.open().map((c) => [c.id, c.op.type, c.state, c.ids]), w.gmail.did.length, w.gmail.box.get(t(7))!.inbox, w.gmail.opened]);
    if (s !== was) console.log(w.sched.now - t0, (was = s));
    w.sched.advance(5);
  }
});
