/** When the text of an email that has just come up stands where it stays. The page has no layout here: where it stands is said by the test. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import { HEAD_MS, TEXT_MS, TextStands } from './textStands';

/** The email came up just now. `at`: so far down the window its text stands (null: it is not there; 'none': Gmail hides it, there is an attachment alone), `email`: and its subject. Returns when it was said to stand where it stays, ms. */
function page(at: number | null | 'none', then: [ms: number, at: number, email?: number][] = []): number {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = '<div role="main"><h2 class="hP">Subject</h2><div class="adn"><div class="a3s">One</div></div></div>';
  const view = doc.querySelector<HTMLElement>('[role="main"]')!;
  const text = doc.querySelector<HTMLElement>('.a3s')!;
  const now = { at: at === 'none' ? 0 : (at ?? 0), email: 100 };
  view.querySelector('.adn')!.getBoundingClientRect = () => ({ height: 200 }) as DOMRect;
  if (at === 'none') text.style.display = 'none';
  view.querySelector('h2')!.getBoundingClientRect = () => ({ top: now.email }) as DOMRect;
  text.getBoundingClientRect = () => ({ top: now.at }) as DOMRect;
  if (at === null) text.remove();
  for (const [ms, to, email = 100] of then) sched.after(ms, () => (Object.assign(now, { at: to, email }), (text.style.display = ''), view.querySelector('.adn')!.append(text)));
  let came = -1;
  const look = (): void => {
    if (came < 0 && stands.stands(view)) came = sched.now;
  };
  const stands = new TextStands({ doc, now: () => sched.now, after: (ms, fn) => (sched.after(ms, fn), () => {}) }, look);
  look();
  sched.advance(2_000);
  return came;
}

describe('the text of an email that has just come up', () => {
  it('stands where it stays once what is above it has come, and is waited for no longer than that takes', () => {
    for (const late of [64, 107]) {
      const came = page(200, [[late, 288]]);
      expect(came - late, `${late}`).toBeGreaterThanOrEqual(0);
      expect(came - late, `${late}`).toBeLessThanOrEqual(15);
    }
  });

  it('is seen as it is where nothing comes, or where it is not there itself', () => {
    for (const [at, ms] of [[200, TEXT_MS], ['none', TEXT_MS], [null, HEAD_MS]] as const) {
      expect(page(at)).toBeGreaterThanOrEqual(ms);
      expect(page(at)).toBeLessThan(ms + 20);
    }
  });

  it('is waited for from when it is there, and not from the head of the email on, which comes before it (live round 24)', () => {
    // (Out of sight a text is at the top of the window. Hidden it can be for a frame before it comes.)
    for (const before of [null, 0, 'none'] as const) {
      const came = page(before, [[120, 200], [220, 288]]);
      expect(came).toBeGreaterThanOrEqual(220);
      expect(came).toBeLessThanOrEqual(240);
      // (A text that is late itself has nowhere it stood before.)
      expect(page(before, [[40, 288]])).toBeGreaterThanOrEqual(40 + TEXT_MS);
    }
  });

  it('has not come to its place where all of the email moves, or where only its label chips have come', () => {
    expect(page(200, [[30, 264, 164]])).toBeGreaterThanOrEqual(TEXT_MS);
    const came = page(200, [[30, 266], [90, 354]]);
    expect(came).toBeGreaterThanOrEqual(90);
    expect(came).toBeLessThanOrEqual(110);
  });
});
