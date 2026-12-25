/** The menu at the foot of the panel and the sheet of keys: what is open, where the keys are, what an entry does, what the sheet says. */
import { describe, expect, it } from 'vitest';
import { KEYS as CATALOG } from '../keys/catalog';
import { entryOf, type KeyMode } from './keyTable';
import { ONOFF_KEY } from '../app/onOff';
import { MorePlace, SHEET, type MoreSource } from './more';

function made(more: Partial<MoreSource> = {}): { place: MorePlace; did: string[]; says(): string } {
  const did: string[] = [];
  const place = new MorePlace({
    visit: (view) => did.push('visit ' + view),
    at: () => 'inbox',
    options: () => did.push('options'),
    off: () => [],
    changed: () => {},
    ...more,
  });
  const says = (): string => {
    const s = place.state(false);
    return `${s.open ?? 'shut'} ${s.lit ?? '-'} ${s.on ?? '-'}`;
  };
  return { place, did, says };
}

describe('the menu at the foot of the panel', () => {
  it('opens and closes by its dots, and shows where the keys are once they are used in it, round from end to end', () => {
    const { place, says } = made({ at: () => 'drafts?compose=new' });
    place.menu();
    expect(says()).toBe('menu - drafts');
    place.step(1);
    expect(says()).toBe('menu drafts drafts');
    place.step(-2);
    expect(says()).toBe('menu settings drafts');
    place.step(1);
    expect(says()).toBe('menu sent drafts');
    place.to(-1);
    expect(says()).toBe('menu settings drafts');
    place.to(0);
    expect(says()).toBe('menu sent drafts');
    place.menu();
    expect(says()).toBe('shut - drafts');
    // Opened again it starts from its first entry.
    place.menu();
    expect(says()).toBe('menu - drafts');
    // Opened with a key it shows that at once.
    place.menu();
    place.menu(true);
    expect(says()).toBe('menu sent drafts');
    place.step(1);
    expect(says()).toBe('menu drafts drafts');
  });

  it('does what the entry says, and is closed by it', () => {
    const { place, did, says } = made();
    place.menu();
    place.choose();
    expect([did, says()]).toEqual([['visit sent'], 'shut - -']);
    place.menu();
    place.to(-1);
    place.choose();
    expect([did, says()]).toEqual([['visit sent', 'options'], 'shut - -']);
    place.menu();
    place.choose('keys');
    expect([did.length, says()]).toEqual([2, 'sheet - -']);
    // One of the two at a time.
    place.menu();
    expect(says()).toBe('menu - -');
  });

  it('is closed on the rail, where there is no room for it', () => {
    const { place, says } = made();
    place.sheet();
    expect(place.state(true).open).toBeNull();
    expect(says()).toBe('shut - -');
  });
});

describe('the sheet of keys', () => {
  it('leaves out what the user turned off', () => {
    const off = made({ off: () => ['pin', 'collapse'] }).place.state(false).rows.map((r) => r.what);
    const all = made().place.state(false).rows.map((r) => r.what);
    expect(all.filter((what) => !off.includes(what))).toEqual(['Collapse panel', 'Pin']);
  });

  it('says what the sheet of the structure in use says, in its order, and only of keys that work here', () => {
    const words = CATALOG.map((k) => `${k.id ?? ''} ${k.keys.join(' ')} ${k.what}`);
    const mine = SHEET.map((r) => `${r.off ?? ''} ${r.keys.join(' ')} ${r.what}`);
    // Row by row the same card.
    expect(mine).toEqual(words);
    const NAMES: Record<string, string> = { '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown', Space: ' ' };
    const works = (name: string, off?: string): boolean => {
      const key = name.replace('⇧', '');
      // (The switch has a key of its own, whatever is on show: lib/app/onOff.test.ts.)
      if (name === '⇧\\') return ONOFF_KEY === '|';
      return (['list', 'panel', 'reading-split'] as KeyMode[]).some((mode) => {
        const e = entryOf(mode, NAMES[key] ?? key, name !== key);
        return !!e && e.off === off;
      });
    };
    for (const r of SHEET) for (const k of r.keys) expect(works(k, r.off), `${k}: ${r.what}`).toBe(true);
    // Whatever else can be turned off and works here is on it.
    const known = new Set(SHEET.map((r) => r.off));
    for (const k of CATALOG) if (k.id && k.keys.every((name) => works(name, k.id))) expect(known.has(k.id), k.what).toBe(true);
  });
});
