/** How the panel stood, for the first frame of the next tab: under the name and in the words browsers of today have it in. */
import { describe, expect, it } from 'vitest';
import { firstLooks, type FirstLook } from './firstLook';

const LOOK: FirstLook = { width: 300, card: 'rgb(255, 255, 255)', shares: null, mail: null, bundles: [1, 4], cards: true, foot: 34 };
/** The panel's colour as it stands in the note: Gmail's card with a little blue in it. */
const TINTED = 'color-mix(in srgb, rgb(255, 255, 255) 96%, #6f8fbf)';
/** The storage of Gmail's site with this in it. */
function site(kept: Record<string, string> = {}) {
  return { kept, looks: firstLooks(() => ({ getItem: (key) => kept[key] ?? null, setItem: (key, value) => void (kept[key] = value) })) };
}

describe('how the panel stood', () => {
  it('is read as versions before this one noted it, wide or folded to its rail', () => {
    // (They had nothing but this one: what else a tab starts by is as if nobody had noted it.)
    expect(site({ 'gb-slot': `{"w":320,"bg":"${TINTED}","mb":"16px"}` }).looks.read()).toEqual({ width: 320, card: 'rgb(255, 255, 255)', shares: null, mail: null, bundles: [0, 0], cards: true });
    expect(site({ 'gb-slot': `{"w":64,"bg":"${TINTED}","mb":"16px"}` }).looks.read()).toMatchObject({ width: null });
  });

  it('is noted under the same names in the same words, wide or folded to its rail', () => {
    const { kept, looks } = site();
    looks.keep(LOOK);
    expect(kept).toEqual({ 'gb-slot': `{"w":300,"bg":"${TINTED}","mb":"16px"}`, 'tidings-first': '{"mail":null,"pinned":1,"others":4,"cards":true,"foot":34}' });
    looks.keep({ ...LOOK, width: null });
    expect(kept['gb-slot']).toBe(`{"w":64,"bg":"${TINTED}","mb":"16px"}`);
    expect(looks.read()).toEqual({ ...LOOK, width: null });
  });

  it('is nothing where nobody noted it, where it is no such thing, and where storage is blocked', () => {
    for (const slot of ['no', '7', '{}', '{"w":300}', `{"w":10,"bg":"${TINTED}"}`, '{"w":300,"bg":"red"}']) expect(site({ 'gb-slot': slot }).looks.read(), slot).toBeNull();
    expect(site().looks.read()).toBeNull();
    const blocked = firstLooks(() => {
      throw new Error('blocked');
    });
    expect(blocked.read()).toBeNull();
    expect(() => blocked.keep(LOOK)).not.toThrow();
  });
});
