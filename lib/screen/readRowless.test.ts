/**
 * An email that is read with no row from the start of the tab: it was
 * archived before the tab was loaded anew. Nobody sees it leave the list
 * then, so the key itself has to say that the next email takes its place.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { owedNotesIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
/** (On Home 3 and 2 have a star and stand in a bundle all the same: nothing comes after 2 there, and archived with e it stays up.) */
const MAILS = [mail(t(3), ['Work'], { starred: true }), mail(t(2), ['Work'], { starred: true }), mail(t(1))];
const tab = (o: AppWorldOptions): AppWorld => appWorld(MAILS, { split: true, quirks: { bySelf: 0 }, ...o });

let world: AppWorld | null = null;
let proto: Record<string, unknown> | null = null;
afterEach(() => {
  world?.dispose();
  if (proto) Reflect.deleteProperty(proto, 'animate');
  world = proto = null;
});

function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}

/** What the browser holds when 2 was archived with e, stayed up, and the tab is gone. */
function closed(): Record<string, string> {
  const w = tab({ home: true });
  w.sched.advance(10_000);
  w.app.core.open(t(2));
  w.sched.advance(3000);
  key(w, 'e');
  w.sched.advance(3000);
  const kept = owedNotesIn(w.gmail.doc.defaultView!.localStorage);
  w.dispose();
  return kept;
}

/** The next tab, opened on that email. `came`: what the browser was asked to move of the email that comes up, each once. */
function again(): { w: AppWorld; came: string[] } {
  const w = (world = tab({ stored: closed(), home: false, at: 'inbox/' + gmailLongId(t(2)) }));
  const win = w.gmail.doc.defaultView! as unknown as { HTMLElement: { prototype: Record<string, unknown> }; matchMedia: () => { matches: boolean } };
  win.matchMedia = () => ({ matches: false });
  const came: string[] = [];
  proto = win.HTMLElement.prototype;
  proto.animate = function (this: HTMLElement, frames: Keyframe[], how: KeyframeAnimationOptions) {
    if (this.matches('div.aeF')) came.push(`${w.gmail.opened}: ${String(frames[0]!.translate)} > ${String(frames.at(-1)!.translate)}, ${how.duration}`);
    return { startTime: null, finished: new Promise(() => {}), onfinish: null, effect: { getComputedTiming: () => ({ progress: null }) }, cancel: () => {} };
  };
  w.sched.advance(10_000);
  came.length = 0;
  return { w, came };
}

describe('an email that is read with no row since the tab was loaded', () => {
  it('deleted with d, it makes way for the next one with the motion any other has', () => {
    const { w, came } = again();
    expect([w.app.core.view.open, w.gmail.opened, w.app.core.rows().includes(t(2))]).toEqual([t(2), t(2), false]);
    key(w, 'd');
    w.sched.advance(4000);
    expect(w.gmail.opened).toBe(w.app.core.view.open);
    expect(w.gmail.opened).not.toBe(t(2));
    expect(came.at(-1)).toBe(`${w.gmail.opened}: 0 18px > 0 0px, 220`);
  });
});
