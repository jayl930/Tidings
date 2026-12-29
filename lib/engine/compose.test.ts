/** Gmail's window for a new message: its own button is pressed as the mouse does it, or its address is gone to. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { openCompose } from './compose';
import type { Door } from './env';

/** A page of Gmail's with `body` on it, at an address. What its buttons hear, and where Gmail is sent. */
function gmail(body: string, at = 'inbox'): { env: Door; heard: string[]; sent: string[] } {
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = body;
  const heard: string[] = [];
  for (const type of ['mousedown', 'mouseup', 'click']) doc.addEventListener(type, (e) => heard.push(`${type} on ${(e.target as Element).id}`));
  const sent: string[] = [];
  return { env: { doc, hash: () => at, go: (_by: string, hash: string) => void sent.push(hash) } as unknown as Door, heard, sent };
}

describe('a new message', () => {
  it("presses Gmail's own Compose button as the mouse does", () => {
    const { env, heard, sent } = gmail('<div class="T-I" id="other"></div><div class="T-I T-I-KE L3" id="compose" role="button" gh="cm"></div>');
    openCompose(env);
    expect([heard, sent]).toEqual([['mousedown on compose', 'mouseup on compose', 'click on compose'], []]);
  });

  it('knows the button by its name when it looks another way', () => {
    const { env, heard } = gmail('<div role="button" gh="cm" id="compose"></div>');
    openCompose(env);
    expect(heard.length).toBe(3);
  });

  it('goes to the address of a new message over the view on show when there is no button', () => {
    const { env, sent } = gmail('', 'sent');
    openCompose(env);
    expect(sent).toEqual(['sent?compose=new']);
    // A window that is open already is not touched.
    const open = gmail('', 'inbox?compose=abc');
    openCompose(open.env);
    expect(open.sent).toEqual([]);
  });
});
