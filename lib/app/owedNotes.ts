/**
 * Where it is written down what Gmail was not told yet (owed.ts says what
 * that is, and what is made of it): in the site's own storage, which all tabs
 * of this browser share.
 *
 * Each tab has a note of its own, under its name (tabs.ts). There was one for
 * all of them, and two tabs lost each other's changes: the last to write
 * wrote over what the other had there, and a tab that was loaded did what the
 * other was still about to do. Now nobody touches the note of a tab that is
 * there. That of one that is gone is taken over whole, by one tab alone: what
 * is in it stands in the note of that one before the old one is thrown away,
 * so nothing is lost should this tab go in the middle of it.
 *
 * Taken over are the notes a tab finds as it begins, and those of the tabs
 * that go while it is there: the user may close the one tab and stay in the
 * other for days.
 *
 * Whose mail it is, is told by the account's place among the signed-in ones
 * (`slot`), as in the address of the tab. Nobody may ever open an account
 * again that a tab left a note for: such a note goes after OLD_MS. The notes
 * of an account that is open are never more than there are tabs.
 *
 * Older versions had one note for all tabs, with no name in its key: it is
 * the note of a tab that is gone, for whoever begins next. In the oldest
 * there were archives alone, and they have that form to this day.
 */
import type { Op, ThreadId } from '../core/types';
import { fields } from './item';
import type { Tabs } from './tabs';

export const OWED_KEY = 'tidings-owed';
/** So many at most are written down by a tab, the newest. */
export const MAX_OWED = 500;
/** So long the notes of an account that nobody opens are kept, ms. */
export const OLD_MS = 30 * 24 * 60 * 60 * 1000;

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export interface Owing {
  id: ThreadId;
  /** The last message it had. */
  last: string;
  op: Op;
  /** When the user did it, on the clock all tabs go by. 0: a version that did not say. */
  at: number;
  /** How it showed besides: nothing tells of it where it has no row. */
  unread?: boolean;
  starred?: boolean;
}

/** As it is written. An archive has its last message under another name than the rest, as it always had. */
const written = ({ id, last, op, at, unread, starred }: Owing): object => (op.type === 'archive' ? { id, last, at } : { id, msg: last, op, at, unread, starred });

/** A change that a note may ask for. Null: anything else. */
function opOf(v: unknown): Op | null {
  const { type, from, label, on } = fields(v);
  if (type === 'inbox' && (from === 'archive' || from === 'trash')) return { type, from };
  if (typeof on !== 'boolean') return null;
  if (type === 'label' && typeof label === 'string' && label) return { type, label, on };
  return type === 'read' || type === 'star' ? { type, on } : null;
}

function readOne(v: unknown): Owing[] {
  const { id, last, msg, op, at, unread, starred } = fields(v);
  if (typeof id !== 'string') return [];
  const when = typeof at === 'number' ? at : 0;
  if (typeof last === 'string') return [{ id, last, op: { type: 'archive' }, at: when }];
  const is = opOf(op);
  return is && typeof msg === 'string' ? [{ id, last: msg, op: is, at: when, unread: unread === true, starred: starred === true }] : [];
}

/** What such a note says. */
export function readNote(text: string | null): Owing[] {
  try {
    const all: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(all) ? all.flatMap(readOne) : [];
  } catch {
    return [];
  }
}

export class OwedNotes {
  /** A tab that is gone left this, and it is this tab's from now on: it is to be in what is written next (`write`), before this returns. `late`: that tab went while this one was there. */
  found: (all: Owing[], late: boolean) => void = () => {};
  private key: string;
  /** All of this tab's own, as it was last written. */
  private kept = '[]';
  /** And it does stand there. */
  private safe = true;
  /** The tabs whose going is waited for, each with the call that ends that. */
  private others = new Map<string, () => void>();
  private stops: (() => void)[] = [];

  /** `store`: handed over as a call, because reaching for a blocked one throws. */
  constructor(
    private store: () => Store | null | undefined,
    private slot: string,
    private tabs: Tabs,
    private now: () => number,
  ) {
    this.key = `${OWED_KEY}:${slot}:${tabs.name}`;
  }

  /** What others left is looked for, from now on. */
  start(): void {
    for (const key of this.keys()) {
      const [, slot, name = ''] = key.split(':');
      if (slot === this.slot) this.awaits(name);
      else this.old(key, name);
    }
    // (Not the one without a name: a tab with an older version may still write that.)
    this.stops.push(
      this.tabs.wrote((key) => {
        const [what, slot, name] = key.split(':');
        if (what === OWED_KEY && slot === this.slot && name) this.awaits(name, false);
      }),
    );
  }

  stop(): void {
    for (const s of [...this.stops.splice(0), ...this.others.values()]) s();
    this.others.clear();
    // (Last of all: this tab's note is another's from here on.)
    this.tabs.stop();
  }

  /** All that this tab knows of and Gmail was not told, oldest first. */
  write(all: readonly Owing[]): void {
    const now = JSON.stringify(all.slice(-MAX_OWED).map(written));
    if (now === this.kept) return;
    this.kept = now;
    try {
      this.safe = false;
      if (now === '[]') this.store()?.removeItem(this.key);
      else this.store()?.setItem(this.key, now);
      this.safe = true;
    } catch {
      // The storage is full or blocked: what Gmail was not told of is lost with the tab.
    }
  }

  private keys(): string[] {
    try {
      const store = this.store();
      return Array.from({ length: store?.length ?? 0 }, (_, i) => store!.key(i) ?? '').filter((key) => key.startsWith(OWED_KEY + ':'));
    } catch {
      return [];
    }
  }

  private read(key: string): Owing[] {
    try {
      return readNote(this.store()?.getItem(key) ?? null);
    } catch {
      return [];
    }
  }

  private forget(key: string): void {
    try {
      this.store()?.removeItem(key);
    } catch {
      // It is found once more by the next tab, which sees that it is done.
    }
  }

  /** The note of that tab is this one's once it is gone. `soon`: it may be gone by now. (Not where it has just written it. It may be gone in this very moment, and be loaded anew.) */
  private awaits(name: string, soon = true): void {
    if (name === this.tabs.name || this.others.has(name)) return;
    const key = `${OWED_KEY}:${this.slot}` + (name && ':' + name);
    this.others.set(
      name,
      this.tabs.gone(
        name,
        (late) => {
          this.others.delete(name);
          const all = this.read(key);
          if (all.length) this.found(all, late);
          // (Where this tab cannot write it down, it stays for the next one.)
          if (this.safe) this.forget(key);
        },
        soon,
      ),
    );
  }

  /** A note of another account's: it is not for this tab, but for its age. */
  private old(key: string, name: string): void {
    const last = Math.max(0, ...this.read(key).map(({ at }) => at));
    if (last && this.now() - last > OLD_MS) this.stops.push(this.tabs.gone(name, () => this.forget(key)));
  }
}
