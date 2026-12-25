/** The keys in Gmail's viewer for attachments that its list behind it would take as well (viewerKeys.ts). */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { keepInViewer } from './viewerKeys';

/** A page with the viewer in it. `press`: which of a key's events the list behind the viewer hears, and which the viewer. */
function page(address: string) {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/#' + address });
  const doc = win.document;
  keepInViewer(win as unknown as globalThis.Window);
  doc.body.innerHTML = '<div role="dialog" class="aLF-aPX"><div class="page"></div></div><div class="list"></div>';
  const press = (key: string, on = '.page', more = {}): { list: string[]; viewer: string[] } => {
    const list: string[] = [];
    const viewer: string[] = [];
    const types = ['keydown', 'keypress', 'keyup'];
    const [behind, inside] = [(e: { type: string }) => list.push(e.type), (e: { type: string }) => viewer.push(e.type)];
    const el = doc.querySelector('.aLF-aPX')!;
    for (const type of types) {
      doc.body.addEventListener(type, behind as never);
      el.addEventListener(type, inside as never);
    }
    for (const type of types) doc.querySelector(on)!.dispatchEvent(new win.KeyboardEvent(type, { key, bubbles: true, cancelable: true, composed: true, ...more }));
    for (const type of types) {
      doc.body.removeEventListener(type, behind as never);
      el.removeEventListener(type, inside as never);
    }
    return { list, viewer };
  };
  return { press };
}
const ALL = ['keydown', 'keypress', 'keyup'];

describe("the keys in Gmail's viewer for attachments", () => {
  it('j and k go nowhere, and the arrows down and up are the viewer\'s and nobody\'s behind it', () => {
    const { press } = page('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1');
    for (const key of ['j', 'k']) expect(press(key), key).toEqual({ list: [], viewer: [] });
    // (Gmail's list moves as an arrow goes down.)
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowDown']) expect(press(key), key).toEqual({ list: ['keypress', 'keyup'], viewer: ALL });
    for (const key of ['Escape', 'ArrowLeft', 'p']) expect(press(key), key).toEqual({ list: ALL, viewer: ALL });
    // Held with Ctrl they are the browser's.
    expect(press('j', '.page', { ctrlKey: true }).list).toEqual(ALL);
  });

  it('are what they are anywhere else', () => {
    const { press } = page('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1');
    expect(press('j', '.list').list).toEqual(ALL);
    // The viewer stays in the page when it is closed.
    expect(page('inbox/FMfcgzGwJRvf').press('j').list).toEqual(ALL);
  });
});
