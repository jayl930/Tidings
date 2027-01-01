/** The menu at the foot of the panel and the sheet of keys: what is open, where the keys are, what an entry does, what the sheet says. */
import { describe, expect, it } from 'vitest';
import { entryOf, type KeyMode } from './keyTable';
import { ONOFF_KEY } from '../app/onOff';
import type { GmailView } from '../core/gmailViews';
import { menuOf } from '../widgets/more';
import { MorePlace, type MoreSource } from './more';
import { OURS } from './ours';

function made(more: Partial<MoreSource> = {}): { place: MorePlace; did: string[]; says(): string } {
  const did: string[] = [];
  const place = new MorePlace({
    visit: (view) => did.push('visit ' + view),
    at: () => 'inbox',
    options: () => did.push('options'),
    views: () => ['sent'],
    off: () => [],
    changed: () => {},
    ...more,
  });
  const says = (): string => {
    const s = place.state(false, true);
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
    expect(says()).toBe('menu starred drafts');
    place.step(1);
    expect(says()).toBe('menu snoozed drafts');
    place.step(-2);
    expect(says()).toBe('menu settings drafts');
    place.step(1);
    expect(says()).toBe('menu starred drafts');
    place.to(-1);
    expect(says()).toBe('menu settings drafts');
    place.to(0);
    expect(says()).toBe('menu starred drafts');
    place.menu();
    expect(says()).toBe('shut - drafts');
    // Opened again the keys are on none of its entries: up is the last one.
    place.menu();
    expect(says()).toBe('menu - drafts');
    place.step(-1);
    expect(says()).toBe('menu settings drafts');
    // Opened with a key it shows that at once.
    place.menu();
    place.menu(true);
    expect(says()).toBe('menu starred drafts');
    place.step(1);
    expect(says()).toBe('menu snoozed drafts');
  });

  it('does what the entry says, and is closed by it', () => {
    const { place, did, says } = made();
    place.menu();
    // The keys are on no entry yet: there is nothing to do.
    place.choose();
    expect([did, says()]).toEqual([[], 'menu - -']);
    place.step(1);
    place.choose();
    expect([did, says()]).toEqual([['visit starred'], 'shut - -']);
    place.menu();
    place.to(-1);
    place.choose();
    expect([did, says()]).toEqual([['visit starred', 'options'], 'shut - -']);
    place.menu();
    place.choose('keys');
    expect([did.length, says()]).toEqual([2, 'sheet - -']);
    // One of the two at a time.
    place.menu();
    expect(says()).toBe('menu - -');
  });

  it('lists the views that are not at the foot, and goes to those that are from there', () => {
    const views: GmailView[] = ['sent', 'trash'];
    const { place, did, says } = made({ views: () => views });
    expect(place.state(false, true).views).toEqual(['sent', 'trash']);
    expect(menuOf(views)).toEqual(['starred', 'snoozed', 'imp', 'scheduled', 'drafts', 'all', 'spam', 'labels', 'keys', 'settings']);
    place.menu();
    place.choose('trash');
    expect([did, says()]).toEqual([['visit trash'], 'shut - -']);
  });

  it('marks the view Gmail has on show, on a further page of it and with an email of it up too, and none that it only passes through behind our list', () => {
    let at = 'sent/p2';
    const { place } = made({ at: () => at });
    const on = (theirs = true) => place.state(false, theirs).on;
    expect([on(), on(false)]).toEqual(['sent', null]);
    const seen = ['imp', 'all/thread', 'drafts?compose=new', 'search/in:sent', 'label/sent', 'settings/labels', ''].map((hash) => ((at = hash), on()));
    expect(seen).toEqual(['imp', 'all', 'drafts', null, null, null, null]);
  });

  it('is closed on the rail, where there is no room for it', () => {
    const { place, says } = made();
    place.sheet();
    expect(place.state(true, true).open).toBeNull();
    expect(says()).toBe('shut - -');
  });
});

describe('the sheet of keys', () => {
  it('leaves out what the user turned off', () => {
    const off = made({ off: () => ['pin', 'collapse'] }).place.state(false, true).rows.map((r) => r.what);
    const all = made().place.state(false, true).rows.map((r) => r.what);
    expect(all.filter((what) => !off.includes(what))).toEqual(['Collapse panel', 'Pin']);
  });

  it('says every key there is, and only keys that work here', () => {
    expect(made().place.state(false, true).rows).toEqual(OURS.map(({ keys, what }) => ({ keys, what })));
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
    for (const r of OURS) for (const k of r.keys) expect(works(k, r.off), `${k}: ${r.what}`).toBe(true);
  });
});
