/**
 * What was pressed on the picture of an email, found again in the email
 * itself. (How it comes to that: lib/app/trip.test.ts.)
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { foundIn, noted } from './heldPress';

/** Two messages, each with its star, one of them folded, and an address in the second. `more`: what the email has besides. */
const card = (more = ''): HTMLElement => {
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = `<div class="nH">${more}
    <div class="adn"><span class="gD">Someone</span><span class="T-KT" role="checkbox" aria-label="Not starred"><img class="f"></span><div class="a3s">One</div></div>
    <div class="adn"><span class="gD">Someone</span><span class="T-KT" role="checkbox" aria-label="Not starred"><img class="f"></span><div class="a3s">Two <a href="mailto:someone@example.com">mail</a></div></div>
    <div class="kv"><span class="g2">Folded</span></div></div>`;
  return doc.body.firstElementChild as HTMLElement;
};

describe('what was pressed on the picture of an email', () => {
  it('is found by its name, and by which of its kind it is', () => {
    const [picture, email] = [card(), card()];
    for (const [at, nth, is] of [['.f', 1, '.T-KT'], ['.f', 0, '.T-KT'], ['a', 0, 'a'], ['.g2', 0, '.g2']] as const) {
      const was = noted(picture.querySelectorAll(at)[nth]!, picture);
      expect([at, nth, foundIn(email, was!)]).toEqual([at, nth, email.querySelectorAll(is)[nth]]);
    }
  });

  it('is nowhere where that cannot be said for sure: the email has another number of them, or says another thing by now', () => {
    const picture = card();
    const star = noted(picture.querySelectorAll('.T-KT')[1]!, picture)!;
    expect(foundIn(card('<span class="T-KT" role="checkbox" aria-label="Not starred"></span>'), star)).toBeNull();
    const email = card();
    email.querySelectorAll('.T-KT')[1]!.setAttribute('aria-label', 'Starred');
    expect(foundIn(email, star)).toBeNull();
  });
});
