/**
 * The one door to the core. The screen reads from it and sends the user's
 * intents in; the runner sends in what Gmail shows. Every change goes
 * through `change`, so the cursor, the ticks and the open email always
 * agree with the list on screen.
 */
import { inView, type Grouping } from './bundles';
import { Commands } from './commands';
import { Mail } from './mail';
import { settle, targetsOf, type View } from './view';
import { INBOX, type Command, type Facts, type ListKey, type Op, type ThreadId, type ViewKey } from './types';

export class Core {
  readonly mail: Mail;
  readonly commands: Commands;
  readonly view: View = { key: INBOX, cursor: null, picked: [], open: null };
  private watchers = new Set<() => void>();

  constructor(grouping: () => Grouping) {
    this.mail = new Mail((view, f) => inView(view, f, grouping()));
    this.commands = new Commands(this.mail);
  }

  // ---- what the screen shows ----

  /** The rows of a bundle, newest first. The bundle on screen when none is named. */
  rows(key: ViewKey = this.view.key): ThreadId[] {
    return this.mail.list(key);
  }

  facts(id: ThreadId): Facts | undefined {
    return this.mail.shown(id);
  }

  /** The commands that could not be done since this was last asked, for the notice. */
  failures(): Command[] {
    return this.commands.failures.splice(0);
  }

  /** `fn` runs after every change. Returns the call that stops it. */
  watch(fn: () => void): () => void {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }

  private change<T>(fn: () => T): T {
    const before = this.rows();
    const out = fn();
    settle(this.view, before, this.rows());
    for (const w of this.watchers) w();
    return out;
  }

  // ---- the user ----

  /** Another bundle on screen, the cursor on its first row. */
  show(key: ViewKey): void {
    this.change(() => Object.assign(this.view, { key, cursor: null, picked: [], open: null }));
  }

  /** The cursor `by` rows down (up when negative). While an email is open, the one it lands on opens. */
  move(by: number): void {
    this.change(() => {
      const rows = this.rows();
      const v = this.view;
      if (!rows.length) return;
      const i = v.cursor === null ? -1 : rows.indexOf(v.cursor);
      v.cursor = rows[Math.max(0, Math.min(rows.length - 1, i + by))]!;
      if (v.open !== null) v.open = v.cursor;
    });
  }

  /** The cursor on a row (a click). */
  point(id: ThreadId): void {
    this.change(() => {
      if (!this.rows().includes(id)) return;
      this.view.cursor = id;
      if (this.view.open !== null) this.view.open = id;
    });
  }

  /** A row's tick, flipped or set. */
  pick(id: ThreadId, on?: boolean): void {
    this.change(() => {
      const v = this.view;
      if (!this.rows().includes(id)) return;
      const has = v.picked.includes(id);
      if ((on ?? !has) === has) return;
      v.picked = has ? v.picked.filter((x) => x !== id) : [...v.picked, id];
    });
  }

  unpick(): void {
    this.change(() => (this.view.picked = []));
  }

  /** Read a row's email: the cursor's when none is named. */
  open(id: ThreadId | null = this.view.cursor): void {
    this.change(() => {
      if (id === null || !this.rows().includes(id)) return;
      this.view.cursor = id;
      this.view.open = id;
    });
  }

  close(): void {
    this.change(() => (this.view.open = null));
  }

  /**
   * A change to the mail under the keys right now: the ticked rows, else the
   * email being read, else the cursor's row. The ids are taken here, at the
   * key press, and the command keeps them.
   */
  act(op: Op): Command | null {
    return this.change(() => {
      const v = this.view;
      const c = this.commands.add(op, targetsOf(v, this.rows()));
      if (!c) return c;
      v.picked = [];
      // Marked unread, the email being read closes, as it does in Gmail: left up, it would be read again at once.
      if (op.type === 'read' && !op.on && v.open !== null && c.ids.includes(v.open)) v.open = null;
      return c;
    });
  }

  /** z. A row that comes back gets the cursor, unless an email is being read. */
  undo(): Command | null {
    return this.change(() => {
      const c = this.commands.undo();
      const back = c?.ids.find((id) => this.rows().includes(id));
      if (back !== undefined && this.view.open === null) this.view.cursor = back;
      return c;
    });
  }

  /**
   * The settings that decide what is a bundle changed: every list is as
   * they say from now on, and the cursor, the ticks and the email being
   * read go by the list on screen as it is now.
   */
  regroup(): void {
    this.change(() => {});
  }

  // ---- Gmail, through the runner ----

  /** One of Gmail's lists, just loaded for the request made with `stamp` (see Mail.observe). */
  loaded(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean): void {
    this.change(() => this.commands.evidence(this.mail.observe(list, stamp, rows, complete, true)));
  }

  /** The list Gmail has on show as it stands, loaded with `stamp` a while ago (see Mail.observe). */
  observed(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean): void {
    this.change(() => this.commands.evidence(this.mail.observe(list, stamp, rows, complete)));
  }

  /** Rows Gmail drew just now by itself: they are as of this moment. */
  news(list: ListKey, rows: readonly Facts[]): void {
    this.change(() => this.commands.evidence(this.mail.observe(list, this.mail.tick(), rows, false)));
  }

  /** Gmail took these conversations out of the inbox it has on show, just now (see Mail.left). */
  left(ids: readonly ThreadId[]): void {
    this.change(() => this.commands.evidence(this.mail.left(ids, this.mail.tick())));
  }

  /** Something about a command changed (told, answered, given up). */
  update(fn: (commands: Commands) => void): void {
    this.change(() => fn(this.commands));
  }
}
