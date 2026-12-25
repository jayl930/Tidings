/** What is kept until the page changes is what looking again would find, whatever changes on it and however. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { rng } from '../sim/sched';
import { keptBy } from './changed';

const page = (): Document => new Window().document as unknown as Document;

describe('what a rule reads off the page is kept until the page changes', () => {
  it('nothing is looked up twice while the page is the same, and what the look writes itself is no change', () => {
    const doc = page();
    let looks = 0;
    const count = keptBy((d) => {
      d.body.setAttribute('data-looks', String(++looks));
      return d.querySelectorAll('b').length;
    });
    expect([count(doc), count(doc), looks]).toEqual([0, 0, 1]);
    doc.body.append(doc.createElement('b'));
    expect([count(doc), count(doc), looks]).toEqual([1, 1, 2]);
  });

  it('for any change, of whatever kind and however deep: the same as looking every time, also where it is only about some elements, and those are looked for seldom', async () => {
    const rand = rng(3);
    const some = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
    const read = (d: Document): string =>
      [...d.querySelectorAll<HTMLElement>('.n, [mark]')].map((e) => `${e.className} ${e.getAttribute('mark')} ${e.style.display} ${e.textContent} ${[...e.querySelectorAll('i')].map((i) => i.title).join()}`).join(' / ');
    for (let round = 0; round < 40; round++) {
      const doc = page();
      let [all, few, steps] = [0, 0, 0];
      const every = keptBy((d) => (all++, read(d)));
      const about = keptBy((d) => (few++, read(d)), '.n, [mark]');
      /** Elements that are on the page, or were. */
      const els: HTMLElement[] = [doc.body];
      for (let n = 0; n < 120; n++) {
        const el = some(els);
        const make = (): HTMLElement => {
          const e = doc.createElement(some(['div', 'i', 'p']));
          if (rand() < 0.2) e.className = 'n';
          els.push(e);
          return e;
        };
        const change = some<() => void>([
          () => el.append(make()),
          () => {
            const whole = make();
            whole.append(make());
            el.prepend(whole);
          },
          () => el !== doc.body && el.remove(),
          () => (el.className = some(['n', 'x', 'n x', ''])),
          () => el.classList.toggle('n'),
          () => el.toggleAttribute('mark'),
          () => (el.style.display = some(['none', ''])),
          () => (el.title = String(n)),
          () => !el.children.length && (el.textContent = `t${n}`),
          () => el.append(doc.createTextNode('+')),
          () => el.firstChild?.nodeType === 3 && ((el.firstChild as Text).data = `d${n}`),
          () => {},
        ]);
        change();
        // (Now and then the page tells of its changes before anybody asks.)
        if (rand() < 0.05) await new Promise((done) => setTimeout(done, 0));
        if (rand() < 0.5) continue;
        steps++;
        const is = read(doc);
        expect([every(doc), about(doc)], `round ${round}, change ${n}`).toEqual([is, is]);
      }
      expect(few).toBeLessThanOrEqual(all);
      expect(all).toBeLessThanOrEqual(steps);
    }
  });
});
