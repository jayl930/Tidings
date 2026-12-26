/** An email that comes up behind our list is said once for each view Gmail makes for it. */
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { UpBehind } from './upBehind';

const doc = new Window().document as unknown as Document;
const view = (id: string): HTMLElement => {
  const el = doc.createElement('div');
  el.innerHTML = `<h2 class="hP" data-thread-perm-id="${id}">x</h2>`;
  return el;
};
const X = 'thread-f:1';

describe('an email that comes up behind our list', () => {
  it('is said once for each view of it', () => {
    const up = new UpBehind();
    const [a, b] = [view(X), view(X)];
    expect([up.look(a, true), up.says(a, X), up.look(a, true), up.says(a, X)]).toEqual([null, true, null, false]);
    expect([up.look(b, true), up.says(b, X), up.look(b, true)]).toEqual([X, true, null]);
  });

  it("is not said of what the user had up since, as Gmail leaves that", () => {
    const up = new UpBehind();
    const [a, b] = [view(X), view(X)];
    up.says(a, X);
    expect([up.look(b, false), up.look(b, true)]).toEqual([null, null]);
  });
});
