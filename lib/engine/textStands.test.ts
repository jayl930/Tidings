/** When the text of an email that has just come up stands where it stays. The page has no layout here: where it stands is said by the test. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import { LATE_MS } from './emailPlace';
import { TextStands } from './textStands';

/** The email came up just now. `at`: so far down the window its text stands (null: it is not there), `email`: and its subject. Returns when it was said to stand where it stays, ms. */
function page(at: number | null, then: [ms: number, at: number, email?: number][] = []): number {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = '<div role="main"><h2 class="hP">Subject</h2><div class="a3s">One</div></div>';
  const view = doc.querySelector<HTMLElement>('[role="main"]')!;
  const text = doc.querySelector<HTMLElement>('.a3s')!;
  const now = { at: at ?? 0, email: 100 };
  view.querySelector('h2')!.getBoundingClientRect = () => ({ top: now.email }) as DOMRect;
  text.getBoundingClientRect = () => ({ top: now.at }) as DOMRect;
  if (at === null) text.remove();
  for (const [ms, to, email = 100] of then) sched.after(ms, () => (Object.assign(now, { at: to, email }), view.append(text)));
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
    for (const at of [200, null]) {
      expect(page(at)).toBeGreaterThanOrEqual(LATE_MS);
      expect(page(at)).toBeLessThan(LATE_MS + 20);
    }
    // (A text that is late itself has nowhere it stood before.)
    expect(page(null, [[40, 288]])).toBeGreaterThanOrEqual(LATE_MS);
  });

  it('has not come to its place where all of the email moves', () => {
    expect(page(200, [[30, 264, 164]])).toBeGreaterThanOrEqual(LATE_MS);
  });
});
