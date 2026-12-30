/**
 * The offer to archive the old mail of an inbox that was never cleared: made
 * once for each account, by a card at the panel's foot (lib/widgets/oldCard.ts).
 *
 * - Gmail is asked for it by a search, and gone through page by page behind our
 *   list (lib/engine/act/page.ts), whenever there is nothing else to do and no
 *   email is open. Never by "select all that match": a search goes by the
 *   message, so an old conversation with a new reply is found, and one with a
 *   star. So each row is judged by itself: no star, and its last message is old.
 * - Rows that go make the others move up. So the same page is read again as long
 *   as anything on it went, and once the end was reached it all begins anew,
 *   until nothing is found any more. Gmail's search can be behind and still show
 *   what is archived: that is not told again.
 * - The core is told only of what it knows. The rest was never on our screen.
 * - Undo puts back exactly what was archived, by its ids, for as long as the tab
 *   is there. What the label rules did stays.
 * - The offer is over once it was answered and done. Where the tab goes in the
 *   middle of it, it is made again for what is left.
 */
import type { Core } from '../core/core';
import type { FoundPage, FoundRow } from '../core/port';
import type { PageJob, Runner } from '../core/runner';
import { INBOX, searchOf, type ThreadId } from '../core/types';
import type { Env } from '../engine/env';
import type { Age, OldAsks, OldState } from '../widgets/oldCard';
import { fields, type Kept } from './item';

/** With fewer than this there is nothing to offer. */
export const LEAST = 50;
/** So often it is looked whether there is time for it. */
export const AGAIN_MS = 1_000;
/** So often in a row a page may come to nothing. */
export const TRIES = 5;
const DAY_MS = 86_400_000;
const DAYS: Record<Age, number> = { '30d': 30, '90d': 90, '1y': 365 };

export const offerKey = (account: string): string => 'sync:oldmail:' + account;

/** When a message came, by its number: Gmail counts them up with the time, whose milliseconds are all but the last five digits. */
export const cameAt = (last: string): number => parseInt(last.slice(0, -5), 16);

/** Applies the user's label rules to the mail that is there. True: it was done. */
export type Rules = (account: string) => Promise<boolean>;

/** What is being done: from which page on, whether anything went since the first, and how often in a row it came to nothing. */
interface Going {
  back: boolean;
  page: number;
  any: boolean;
  tries: number;
}

export class OldMail implements OldAsks {
  state: OldState | null = null;
  private account: string | null = null;
  private older: Age = '30d';
  /** So many there are. Null: many. Undefined: Gmail is being asked. */
  private of: number | null | undefined = undefined;
  private withRules = true;
  private ruled = false;
  /** Gmail is to be asked how many there are. */
  private asks = false;
  private going: Going | null = null;
  /** A page is with Gmail, and the job is to end after it. */
  private out = false;
  private ends = false;
  /** What was archived. Of the others Gmail did not say whether it did. */
  private moved = new Set<ThreadId>();
  private doubted = new Set<ThreadId>();
  private put = new Set<ThreadId>();
  private timer: (() => void) | null = null;
  private stopped = false;

  /** `rules`: null where they cannot be applied. `clock`: the time of day. */
  constructor(
    private env: Pick<Env, 'after'>,
    private core: Core,
    private runner: Pick<Runner, 'idle' | 'goThrough' | 'refresh'>,
    private kept: Kept,
    private rulesOf: () => Rules | null,
    private clock: { now(): number },
    private changed: () => void,
  ) {}

  use(account: string): void {
    this.account = account;
    this.kept.read(offerKey(account), (v) => {
      if (this.stopped || v === undefined || fields(v).answered) return;
      this.asks = true;
      this.wait(0);
    });
  }

  leave(): void {
    this.stopped = true;
    this.timer?.();
  }

  /** It takes mail out of the inbox at this time, or puts it back. */
  get works(): boolean {
    return this.going !== null;
  }

  // ---- what the user asks ----

  age(age: Age): void {
    this.older = age;
    this.of = undefined;
    this.asks = true;
    this.offer();
    if (!this.out) this.wait(0);
  }

  rules(on: boolean): void {
    this.withRules = on;
    this.offer();
  }

  start(): void {
    const rules = this.withRules ? this.rulesOf() : null;
    if (!rules || this.account === null) return this.go(false);
    this.show({ is: 'rules' });
    void rules(this.account)
      .catch(() => false)
      .then((done) => {
        if (this.stopped) return;
        this.ruled = done;
        if (done) return this.go(false);
        this.withRules = false;
        this.offer(true);
      });
  }

  stop(): void {
    if (this.out) this.ends = true;
    else this.finish(true);
  }

  undo(): void {
    this.go(true);
  }

  close(): void {
    this.answered();
    this.show(null);
  }

  // ---- how it goes ----

  private show(state: OldState | null): void {
    this.state = state;
    this.changed();
  }

  private offer(failed = false): void {
    this.show({ is: 'offer', age: this.older, of: this.of, rules: this.rulesOf() ? this.withRules : null, failed });
  }

  private answered(): void {
    if (this.account !== null) this.kept.write(offerKey(this.account), { answered: true }, () => {});
  }

  private go(back: boolean): void {
    this.going = { back, page: 1, any: false, tries: 0 };
    this.asks = this.ends = false;
    this.wait(0);
  }

  private wait(ms: number): void {
    this.timer?.();
    this.timer = this.env.after(ms, () => {
      this.timer = null;
      this.look();
    });
  }

  private look(): void {
    const { core, going } = this;
    if (this.stopped || this.out || (!going && !this.asks)) return;
    const up = core.view.open !== null || core.view.guest !== null;
    if (going) this.progress(up);
    if (up || !core.readThrough || !this.runner.idle() || core.owes()) return this.wait(AGAIN_MS);
    if (going) return this.step(going);
    if (core.inboxShort() === null && core.rows(INBOX).length < LEAST) return this.nothing();
    this.count();
  }

  private progress(rests: boolean): void {
    const { back } = this.going!;
    this.show({ is: 'moving', back, n: back ? this.put.size : this.archived, of: (back ? this.archived : this.of) ?? null, rests });
  }

  private get archived(): number {
    return new Set([...this.moved, ...this.doubted]).size;
  }

  /** There is no old mail to speak of: the offer is not made, now or later. */
  private nothing(): void {
    this.asks = false;
    if (!this.state) this.answered();
  }

  private ask(page: number, back: boolean, picks: PageJob['picks'], over: PageJob['over']): void {
    let told: readonly ThreadId[] = [];
    this.out = true;
    this.runner.goThrough({
      op: back ? { type: 'inbox', from: 'archive' } : { type: 'archive' },
      list: searchOf(`${back ? '' : 'in:inbox '}older_than:${this.older}`),
      page,
      picks,
      over: (how, ids) => {
        this.out = false;
        if (this.stopped) return;
        told = ids;
        over(how, ids);
      },
      silent: () => this.silent(told, back),
    });
  }

  private count(): void {
    const { older } = this;
    let of: FoundPage | null = null;
    this.ask(1, false, (_, page) => ((of = page), []), (how) => {
      if (older !== this.older || how !== 'none') return this.wait(AGAIN_MS);
      this.asks = false;
      this.of = of!.total;
      if (!this.state && this.of !== null && this.of < LEAST) return this.nothing();
      this.offer();
    });
  }

  private step(going: Going): void {
    let end = false;
    const { back } = going;
    const picks = (rows: readonly FoundRow[], page: FoundPage): ThreadId[] => {
      end = !rows.length || page.to === page.total;
      return rows.filter((r) => (back ? this.isGone(r.id) && !this.put.has(r.id) : this.isOld(r))).map((r) => r.id);
    };
    this.ask(going.page, back, picks, (how, ids) => {
      if (how === 'told') this.told(ids, back);
      if (how === 'told' || how === 'none') going.tries = 0;
      if (how === 'failed') going.tries++;
      if (how === 'told') going.any = true;
      // (What was put back still stands in that list. What was archived does not.)
      if (how === 'none' || (how === 'told' && back)) {
        const all = back && this.put.size >= this.archived;
        if (all || (end && (back || !going.any))) return this.finish(back && !all);
        if (end) [going.page, going.any] = [1, false];
        else going.page++;
      }
      if (going.tries >= TRIES || this.ends) return this.finish(true);
      this.progress(false);
      this.wait(how === 'told' || how === 'none' ? 0 : AGAIN_MS);
    });
  }

  private isGone(id: ThreadId): boolean {
    return this.moved.has(id) || this.doubted.has(id);
  }

  private isOld(r: FoundRow): boolean {
    if (r.starred || this.core.facts(r.id)?.starred || this.moved.has(r.id) || r.last === null) return false;
    return cameAt(r.last) < this.clock.now() - DAYS[this.older] * DAY_MS;
  }

  private told(ids: readonly ThreadId[], back: boolean): void {
    for (const id of ids) (back ? this.put : this.moved).add(id);
    const known = back ? [] : ids.filter((id) => this.core.facts(id)?.inbox);
    if (known.length) this.core.left(known);
  }

  /** Nothing has shown that Gmail did it: where the mail is found once more it is told again, once. */
  private silent(ids: readonly ThreadId[], back: boolean): void {
    if (back) return;
    for (const id of ids) {
      if (!this.doubted.has(id)) this.moved.delete(id);
      this.doubted.add(id);
    }
  }

  private finish(left: boolean): void {
    const { back } = this.going!;
    this.going = null;
    this.answered();
    this.show({ is: 'done', back, n: back ? this.put.size : this.archived, left, rules: this.ruled });
    this.runner.refresh();
  }
}
