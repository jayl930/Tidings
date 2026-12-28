import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, labelView, type Facts, type ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { owedIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { besideIt, firstTab, nextTab } from '../fakepage/leaves';
import type { SwitchWorld } from '../fakepage/switchWorld';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { writeFileSync, appendFileSync } from 'node:fs';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null | undefined): string => id?.slice(9) ?? '-';
const MAILS: Facts[] = Array.from({ length: Number(process.env.COUNT ?? 12) }, (_, i) => Number(process.env.COUNT ?? 12) - i).map((n) => mail(t(n), n % 2 ? [] : ['Work'], { unread: false }));
const worlds: SwitchWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
const keep = (w: SwitchWorld): SwitchWorld => (worlds.push(w), w);
function key(w: SwitchWorld, k: string, shiftKey = false): void {
  const { doc } = w.gmail;
  const to = doc.activeElement ?? doc.body ?? doc.documentElement;
  for (const type of ['keydown', 'keyup']) to.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, shiftKey, bubbles: true, cancelable: true }) as unknown as Event);
}
const notes = (w: SwitchWorld): string => owedIn(w.gmail.doc.defaultView!.localStorage).map(({ id, op }) => `${op.type} ${num(id)}`).join(', ');
const did = (w: SwitchWorld): string => w.gmail.did.map((d) => `${d.op.type}${'on' in d.op ? (d.op.on ? '+' : '-') : ''} ${d.ids.map(num).join(' ')}`).join(', ');
const rows = (w: SwitchWorld): string => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');
const face = (f: Facts): string => `${f.inbox ? 'in' : 'out'}${f.unread ? ' unread' : ''}${f.starred ? ' star' : ''} [${[...f.labels].sort().join()}]`;
const LOG = '/tmp/t/w36/owed/matrix.log';

const KEYS = (process.env.KEYS ?? 'e,s,U,z,zz').split(',');
const TIMES = (process.env.TIMES ?? '0,30,400').split(',').map(Number);
const WHERE = (process.env.WHERE ?? 'f5,same,other,bundle,home').split(',');
const TABS = (process.env.TABS ?? 'none').split(',');
const LAY = (process.env.LAY ?? 'split,alone').split(',');
const LOST = (process.env.LOST ?? 'kept,lost').split(',');
const PAGES = (process.env.PAGES ?? '5').split(',').map(Number);
const NS = (process.env.MAILN ?? '8').split(',').map(Number);
const ESCS = (process.env.ESC ?? '5000').split(',').map(Number);
const COUNT = Number(process.env.COUNT ?? 12);

describe('matrix', () => {
  for (const lay of LAY) for (const k of KEYS) for (const ms of TIMES) for (const where of WHERE) for (const tabs of TABS) for (const lost of LOST) for (const page of PAGES) for (const N of NS) for (const esc0 of ESCS)
    it([lay, k, ms, where, tabs, lost, page, N, esc0].join(' '), () => {
      const split = lay === 'split';
      const a = keep(firstTab(MAILS, { split, page }));
      a.sched.advance(30_000);
      let b: SwitchWorld | null = null;
      if (tabs !== 'none') {
        b = keep(besideIt(a, { split, page }));
        b.sched.advance(30_000);
        if (tabs === 'reads') b.app.core.open(t(11)), b.sched.advance(3000);
      }
      a.app.core.show(INBOX);
      a.app.core.open(t(N));
      a.sched.advance(4000);
      expect(num(a.gmail.opened)).toBe(String(N));
      let before = structuredClone([a.gmail.box.get(t(N))!]);
      const want = structuredClone(a.gmail.box.get(t(N))!);
      if (k === 'e') key(a, 'e'), (want.inbox = false);
      if (k === 's') key(a, 's'), (want.starred = true);
      if (k === 'U') key(a, 'U', true), (want.unread = true);
      if (k === 'z') key(a, 'e'), a.sched.advance(3000), (before = structuredClone([a.gmail.box.get(t(N))!])), key(a, 'z');
      if (k === 'zz') key(a, 'e'), a.sched.advance(60_000), (before = structuredClone([a.gmail.box.get(t(N))!])), key(a, 'z');
      if (k === 'l') a.app.core.act({ type: 'label', label: 'Work', on: false }, 'stay' as never), (want.labels = []);
      a.sched.advance(ms);
      const at = where === 'f5' ? a.gmail.address : where === 'same' ? 'inbox/' + gmailLongId(t(N)) : where === 'other' ? 'inbox/' + gmailLongId(t(10)) : 'inbox';
      const stood = notes(a);
      const toldA = did(a);
      const w = keep(nextTab(a, { way: where === 'f5' ? 'anew' : 'closed', split, page, at, lost: lost === 'lost' ? before : [] }));
      if (where === 'bundle') w.sched.advance(700), w.app.core.show(labelView('Work'));
      if (esc0 > 0) w.sched.advance(esc0);
      else for (let i = 0; i < 3000 && w.app?.core.view.open == null; i++) w.sched.advance(5);
      w.sched.advance(esc0 < 0 ? -esc0 : 0);
      const mid = `open ${num(w.app?.core.view.open)} rows ${rows(w)} box ${face(w.gmail.box.get(t(N))!)}`;
      key(w, 'Escape');
      w.sched.advance(200);
      const esc = rows(w);
      if (w.app.core.view.open !== null || w.app.engine.arrivesOn !== null) w.sched.advance(4000), key(w, 'Escape');
      w.sched.advance(14_800);
      const f = w.gmail.box.get(t(N))!;
      const soon = face(f);
      if (b && tabs === 'reads') key(b, 'Escape');
      w.sched.advance(60_000);
      const line = `${soon === face(want) ? 'ok  ' : face(f) === face(want) ? 'late' : 'LOST'} ${[lay, k, ms, where, tabs, lost, page, N, esc0].join(' ')} | want ${face(want)} | is ${soon} -> ${face(f)} | noted: ${stood} | a did ${toldA} | w did ${did(w)}${b ? ' | b did ' + did(b) : ''} | ${mid} | esc ${esc} | end ${rows(w)} left: ${notes(w)}`;
      appendFileSync(LOG, line + '\n');
      const all = [...w.gmail.did, ...(b?.gmail.did ?? [])].filter((d) => d.ids.includes(t(N)));
      expect([soon, notes(w), all.length < 2], line).toEqual([face(want), '', true]);
    });
});
