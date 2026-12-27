/**
 * What the user has unfolded in the email that is up, told from all else
 * they press there. The page is made for the test: how Gmail folds messages is
 * not looked up in full, and the head of unfolded.ts says what is taken for
 * folded.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { Unfolded } from './unfolded';

const A: ThreadId = 'thread-f:1';
const B: ThreadId = 'thread-f:2';
/** A message: open or folded, with a button for its quoted text. */
const message = (id: string, open: boolean): string =>
  `<div class="adn" data-legacy-message-id="${id}"><span data-star></span><div role="button" aria-haspopup="true" aria-expanded="false" class="more"></div><div class="a3s" ${open ? '' : 'style="display: none"'}><p>Text <img src="https://example.com/1.png"><img alt="not shown"></p><div class="ajR" role="button" aria-label="Show trimmed content"></div></div></div>`;
const email = (id: ThreadId, ...messages: string[]): string => `<h2 class="hP" data-thread-perm-id="${id}">Subject</h2><div class="h7">${messages.join('')}</div>`;

/** The email A, with two folded messages and an open one, and the user's hand on it. */
function up(html = email(A, message('1', false), message('2', false), message('3', true))) {
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = `<div role="main">${html}</div>`;
  const state = { open: A as ThreadId | null };
  const unfolded = new Unfolded(doc, () => state.open);
  const at = (what: string): HTMLElement => doc.querySelector<HTMLElement>(what)!;
  const fold = (id: string, open: boolean): void => void (at(`[data-legacy-message-id="${id}"] .a3s`).style.display = open ? '' : 'none');
  return { doc, state, unfolded, at, fold };
}

describe('what the user has unfolded', () => {
  it('is nothing after a press that unfolds nothing: a star, a menu, a click in the text', () => {
    const { unfolded, at } = up();
    expect(unfolded.any).toBe(false);
    unfolded.note();
    expect(unfolded.any).toBe(false);
    at('[data-star]').className = 'on';
    at('.more').setAttribute('aria-expanded', 'true');
    expect(unfolded.any).toBe(false);
  });

  it('a message that was folded and is open, until it is folded again; and the other way round', () => {
    const { unfolded, fold } = up();
    unfolded.note();
    fold('1', true);
    expect(unfolded.any).toBe(true);
    // (Another press says nothing about it.)
    unfolded.note();
    expect(unfolded.any).toBe(true);
    fold('1', false);
    expect(unfolded.any).toBe(false);
    fold('3', false);
    expect(unfolded.any).toBe(true);
  });

  it('the quoted text of a message, whichever way its button says so', () => {
    for (const [name, on, off] of [['aria-label', 'Hide expanded content', 'Show trimmed content'], ['aria-expanded', 'true', 'false']] as const) {
      const { unfolded, at } = up();
      const button = at('[data-legacy-message-id="3"] .ajR');
      button.setAttribute(name, off);
      unfolded.note();
      button.setAttribute(name, on);
      expect([name, unfolded.any]).toEqual([name, true]);
      button.setAttribute(name, off);
      expect([name, unfolded.any]).toEqual([name, false]);
    }
  });

  it('that of a message that was folded itself until then', () => {
    const { unfolded, at, fold } = up();
    unfolded.note();
    fold('1', true);
    at('[data-legacy-message-id="1"] .a3s').insertAdjacentHTML('beforeend', '<div class="ajR" aria-expanded="false"></div>');
    unfolded.note();
    fold('1', false);
    expect(unfolded.any).toBe(false);
  });

  it('pictures they had shown', () => {
    const { unfolded, at } = up();
    unfolded.note();
    at('[data-legacy-message-id="3"] img[alt]').setAttribute('src', 'https://example.com/2.png');
    expect(unfolded.any).toBe(true);
  });

  it('a pile of older messages, but not a message that has come in', () => {
    const { unfolded, at } = up();
    unfolded.note();
    at('.h7').insertAdjacentHTML('beforeend', message('4', true));
    expect(unfolded.any).toBe(false);
    at('[data-legacy-message-id="1"]').insertAdjacentHTML('afterend', message('1b', false));
    expect(unfolded.any).toBe(true);
    // (In the page all along, and out of sight.)
    const hidden = up();
    hidden.at('[data-legacy-message-id="2"]').style.display = 'none';
    hidden.unfolded.note();
    expect(hidden.unfolded.any).toBe(false);
    hidden.at('[data-legacy-message-id="2"]').style.display = '';
    expect(hidden.unfolded.any).toBe(true);
  });

  it('not the last message, which Gmail had not opened yet as they pressed', () => {
    const { unfolded, fold } = up(email(A, message('1', false), message('2', false)));
    unfolded.note();
    fold('2', true);
    expect(unfolded.any).toBe(false);
  });

  it('nothing of the one before in the next email, nor in the same one that Gmail opened anew', () => {
    const { doc, state, unfolded, at, fold } = up(email(A, message('1', true), message('2', true)));
    unfolded.note();
    // (Open the first time, for nobody had read them.)
    doc.querySelector('[role="main"]')!.innerHTML = email(A, message('1', false), message('2', true));
    expect(unfolded.any).toBe(false);
    unfolded.note();
    fold('1', true);
    expect(unfolded.any).toBe(true);
    unfolded.forget();
    expect(unfolded.any).toBe(false);
    unfolded.note();
    state.open = B;
    // (The one that was up is still there.)
    fold('1', false);
    unfolded.note();
    expect(unfolded.any).toBe(false);
    at('h2').setAttribute('data-thread-perm-id', B);
    unfolded.note();
    fold('1', true);
    state.open = null;
    expect(unfolded.any).toBe(false);
  });

  it('nor what stands in the box of a reply', () => {
    const { unfolded, at } = up();
    at('[data-legacy-message-id="3"]').insertAdjacentHTML('beforeend', '<div class="M9"><div class="ajR" aria-label="Show trimmed content"></div></div>');
    unfolded.note();
    at('.M9 .ajR').setAttribute('aria-label', 'Hide');
    expect(unfolded.any).toBe(false);
  });
});
