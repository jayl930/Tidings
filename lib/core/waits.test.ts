/**
 * What the runner lets wait, and what it lets nothing wait for: a change that
 * Gmail does not make at this moment.
 */
import { describe, expect, it } from 'vitest';
import { mail, started } from '../sim/world';

const five = () => ['t1', 't2', 't3', 't4', 't5'].map((id) => mail(id));

describe('a change Gmail does not make at this moment, and does in a while', () => {
  /** t2 loses its star: Gmail says once that this has to rest. */
  function resting() {
    const w = started(five().map((f) => ({ ...f, starred: f.id === 't2' })));
    w.gmail.act = (cmd) => {
      delete (w.gmail as Partial<typeof w.gmail>).act;
      w.gmail.emit({ type: 'refused', cmd, held: true, rests: true });
    };
    w.core.point('t2');
    const c = w.core.act({ type: 'star', on: false })!;
    const from = 2;
    return Object.assign(w, { c, asked: () => w.calls.slice(from).map((x) => (x.type === 'act' ? `${x.op.type} ${x.ids}` : x.type === 'open' ? `open ${x.id}` : x.type)) });
  }

  it('is not asked for again before Gmail says that it does. Everything else goes meanwhile, the inbox is not read for it, and nobody is told that it failed', () => {
    const w = resting();
    w.sched.drain();
    expect([w.asked(), w.c.state, w.c.tries, w.core.facts('t2')!.starred]).toEqual([[], 'queued', 0, false]);
    w.core.actOn(['t4'], { type: 'archive' });
    w.sched.drain();
    w.core.open('t3');
    w.sched.drain();
    w.core.close();
    w.sched.drain();
    expect([w.asked(), w.core.failures()]).toEqual([['archive t4', 'open t3', 'close'], []]);
    w.gmail.emit({ type: 'rested', cmd: w.c.id });
    w.sched.drain();
    expect([w.asked().slice(3), w.c.state, w.gmail.box.get('t2')!.starred]).toEqual([['star t2'], 'done', false]);
  });

  it('holds back what is to be done to the same star after it, and no other change to that mail', () => {
    const w = resting();
    w.core.actOn(['t2'], { type: 'label', label: 'A', on: true });
    w.core.actOn(['t2'], { type: 'star', on: true });
    w.sched.drain();
    expect(w.asked()).toEqual(['label t2']);
    w.gmail.emit({ type: 'rested', cmd: w.c.id });
    w.sched.drain();
    expect([w.asked(), w.gmail.box.get('t2')!.starred]).toEqual([['label t2', 'star t2', 'star t2'], true]);
  });
});

describe('an email the user asks for while a change is with Gmail', () => {
  it('has that hurried. What is given up for it is asked for again once the email is up or left, and not before it opens; nobody is told that it failed', () => {
    const w = started(five());
    let cmd = 0;
    w.gmail.act = (c) => {
      delete (w.gmail as Partial<typeof w.gmail>).act;
      cmd = c;
    };
    w.core.point('t2');
    const c = w.core.actOn(['t4'], { type: 'archive' })!;
    w.sched.drain();
    expect([c.state, w.hurried]).toEqual(['running', 0]);
    const from = w.calls.length;
    w.core.open('t3');
    expect(w.hurried).toBe(1);
    w.gmail.emit({ type: 'refused', cmd, held: true });
    expect(w.calls.slice(from)).toEqual([{ type: 'open', id: 't3' }]);
    w.sched.drain();
    w.core.close();
    w.sched.drain();
    expect(w.calls.slice(from).filter((x) => x.type === 'act').length).toBe(1);
    expect([c.state, w.gmail.box.get('t4')!.inbox, w.core.failures()]).toEqual(['done', false, []]);
  });
});
