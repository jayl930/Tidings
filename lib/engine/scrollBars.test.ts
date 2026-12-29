/**
 * When the scroll bars of our list and of the email are seen. How they look,
 * and that they fade: e2e/v2-scroll-bars.mjs (this page paints none).
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { STAGE } from './column';
import { ScrollBars, scrollBarsCss } from './scrollBars';

function page() {
  const doc = new Window().document as unknown as Document;
  doc.documentElement.setAttribute(STAGE, 'read-split');
  doc.body.innerHTML = '<div id="tidings-list"><div class="tf"><i>Row</i></div></div><div class="nH bkK"><div class="nH"><div class="Tm"><div class="aeF"><b>Text</b></div></div></div></div><p>Elsewhere</p>';
  const runs: { on: string; frames: Keyframe[]; ms: number; currentTime: number; played: number }[] = [];
  (doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement).animate = function (this: HTMLElement, frames: Keyframe[], how: KeyframeAnimationOptions): Animation {
    const run = { on: this.className, frames, ms: how.duration as number, currentTime: 0, played: 0, play: () => void run.played++ };
    runs.push(run);
    return run as unknown as Animation;
  } as typeof HTMLElement.prototype.animate;
  const bars = new ScrollBars(doc);
  const send = (on: string, type: string): boolean => doc.querySelector(on)!.dispatchEvent(new (doc.defaultView! as unknown as typeof globalThis).Event(type, { bubbles: true, cancelable: true }));
  return { doc, runs, bars, send };
}

describe('a scroll bar', () => {
  it('is seen while the wheel turns over what it scrolls, stays 0.7 s, and goes in 0.2 s', () => {
    const { runs, send } = page();
    send('i', 'wheel');
    send('b', 'wheel');
    expect(runs.map((r) => r.on)).toEqual(['tf', 'Tm']);
    for (const { frames, ms } of runs) expect([ms, frames.map((f) => [f['--tidings-bar-seen'], f.offset])]).toEqual([900, [[1, undefined], [1, 7 / 9], [0, undefined]]]);
  });

  it('stays for as long as it turns on: the time begins anew, also once it was gone', () => {
    const { runs, send } = page();
    for (const ms of [0, 500, 900]) {
      if (runs[0]) runs[0].currentTime = ms;
      send('i', 'wheel');
      expect([runs.length, runs[0]!.currentTime]).toEqual([1, 0]);
    }
    expect(runs[0]!.played).toBe(2);
  });

  it('is not seen for a key, a click, or the list or the email scrolling by itself, nor for the wheel elsewhere', () => {
    const { runs, send } = page();
    for (const type of ['keydown', 'mousedown', 'scroll']) for (const on of ['i', 'b', '.tf', '.Tm']) send(on, type);
    send('p', 'wheel');
    expect(runs).toEqual([]);
  });

  it("is Gmail's own again without us", () => {
    const { doc, runs, bars, send } = page();
    expect(doc.querySelector('style')!.textContent).toBe(scrollBarsCss());
    bars.stop();
    send('i', 'wheel');
    expect([runs, doc.querySelector('style')]).toEqual([[], null]);
  });

  it('has its room all the time, and neither of the properties that switch these rules off', () => {
    expect(scrollBarsCss()).toContain('{ overflow-y: scroll !important;');
    expect(scrollBarsCss()).not.toMatch(/scrollbar-(width|color)/);
  });
});
