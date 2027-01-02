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
 *   is there. What the label rules did stays. Gmail is asked for that mail by the
 *   minutes it came in, some of it at a time: so it takes as long as there is mail
 *   to put back, however much else is archived. A search takes such a time in
 *   seconds (Gmail's guide to its API says so; its search box was not tried). What
 *   is not found that way, as mail that was imported with an older date, is looked
 *   for among all old mail after that, page by page.
 * - The offer is over once it was answered and done, in all tabs. Where the tab goes
 *   in the middle of it, it is made again for what is left.
 * - One thing is done at a time (`job`). What the user asks for takes the place of
 *   the count, also while that is with Gmail: its answer is nobody's then.
 */
import type { Core } from '../core/core';
import type { FoundPage, FoundRow } from '../core/port';
import type { PageJob, Runner } from '../core/runner';
import { INBOX, searchOf, type Op, type ThreadId } from '../core/types';
import type { Env } from '../engine/env';
import type { Age, OldAsks, OldState } from '../widgets/oldCard';
import { fields, type Kept } from './item';

/** With fewer than this there is nothing to offer. */
export const LEAST = 50;
/** So long after a page that came to nothing the next try is, where nothing else was in its way. */
export const AGAIN_MS = 1_000;
/** So often in a row a page may come to nothing. */
export const TRIES = 5;
/** So many are put back with one search: with more of them it has over 1500 characters, and a filter of Gmail's may have no more than that. */
export const TOGETHER = 40;
/** And each is looked for so near the time its number says, in seconds. */
const NEAR_S = 60;
const DAY_MS = 86_400_000;
const DAYS: Record<Age, number> = { '30d': 30, '90d': 90, '1y': 365 };

export const offerKey = (account: string): string => 'sync:oldmail:' + account;

/** When a message came, by its number: Gmail counts them up with the time, whose milliseconds are all but the last five digits. */
export const cameAt = (last: string): number => parseInt(last.slice(0, -5), 16);

/** Applies the user's label rules to the mail that is there. True: it was done. */
export type Rules = () => Promise<boolean>;

/** The mail that came in at these times, and hardly any other. */
const around = (times: readonly number[]): string => `{${times.map((ms) => Math.round(ms / 1000)).map((s) => `(after:${s - NEAR_S} before:${s + NEAR_S})`).join(' ')}}`;

/** What is being done: the old mail is counted, archived, or put back. */
interface Job {
  is: 'count' | 'archive' | 'back';
  /** The page that is next, whether anything went since the first, and how often in a row it came to nothing. */
  page: number;
  any: boolean;
  tries: number;
  /** A page is with Gmail, and the job is to end after it. */
  out: boolean;
  ends: boolean;
  /** What is put back with the search of this moment (none: all old mail is gone through), and what comes after that. */
  some: ThreadId[];
  later: ThreadId[];
}

export class OldMail implements OldAsks {
  state: OldState | null = null;
  private account: string | null = null;
  private older: Age = '30d';
  /** So many there are. Null: many. Undefined: nobody knows yet. */
  private of: number | null | undefined = undefined;
  private withRules = true;
  private ruled = false;
  private job: Job | null = null;
  /** When the last message came of each that was picked. */
  private came = new Map<ThreadId, number>();
  /** What was archived. Of the others Gmail did not say whether it did. */
  private moved = new Set<ThreadId>();
  private doubted = new Set<ThreadId>();
  private put = new Set<ThreadId>();
  /** Takes back the next look. */
  private timer: (() => void) | null = null;
  private unwatch: (() => void) | null = null;
  private stopped = false;

  /** `rules`: null where they cannot be applied. `clock`: the time of day. */
  constructor(
    private env: Pick<Env, 'after'>,
    private core: Core,
    private runner: Pick<Runner, 'idle' | 'whenIdle' | 'goThrough' | 'refresh'>,
    private kept: Kept,
    private rulesOf: () => Rules | null,
    private clock: { now(): number },
    private changed: () => void,
  ) {}

  use(account: string): void {
    this.account = account;
    this.unwatch = this.kept.watch(offerKey(account), (v) => {
      // (In another tab. What this one is in the middle of goes on.)
      if (!fields(v).answered || (this.state && this.state.is !== 'offer')) return;
      this.leave();
      this.show(null);
    });
    this.kept.read(offerKey(account), (v) => {
      if (this.stopped) return;
      if (v === undefined || fields(v).answered) this.unwatch!();
      else this.begin('count');
    });
  }

  leave(): void {
    this.stopped = true;
    this.unwatch?.();
    this.timer?.();
  }

  /** It takes mail out of the inbox at this time, or puts it back. */
  get works(): boolean {
    return this.job !== null && this.job.is !== 'count';
  }

  // ---- what the user asks ----

  age(age: Age): void {
    this.older = age;
    this.of = undefined;
    this.offer();
    this.begin('count');
  }

  rules(on: boolean): void {
    this.withRules = on;
    this.offer();
  }

  start(): void {
    const rules = this.withRules ? this.rulesOf() : null;
    if (!rules) return this.begin('archive');
    this.job = null;
    this.show({ is: 'rules' });
    void rules()
      .catch(() => false)
      .then((done) => {
        if (this.stopped) return;
        this.ruled = done;
        if (done) return this.begin('archive');
        this.withRules = false;
        this.offer(true);
        if (this.of === undefined) this.begin('count');
      });
  }

  stop(): void {
    const job = this.job!;
    if (job.out) job.ends = true;
    else this.finish(job, true);
  }

  undo(): void {
    this.begin('back');
  }

  close(): void {
    this.job = null;
    this.answered();
    this.show(null);
  }

  // ---- how it goes ----

  private show(state: OldState | null): void {
    this.state = state;
    this.changed();
  }

  /** `failed`: that is said until the user starts it once more. */
  private offer(failed = this.state?.is === 'offer' && this.state.failed): void {
    this.show({ is: 'offer', age: this.older, of: this.of, rules: this.rulesOf() ? this.withRules : null, failed });
  }

  private answered(): void {
    if (this.account !== null) this.kept.write(offerKey(this.account), { answered: true }, () => {});
  }

  private begin(is: Job['is']): void {
    this.job = { is, page: 1, any: false, tries: 0, out: false, ends: false, some: [], later: is === 'back' ? [...this.archived] : [] };
    this.further(this.job);
    this.wait(0);
  }

  /** The next ones are looked for. */
  private further(job: Job): void {
    job.page = 1;
    job.some = job.later.splice(0, TOGETHER);
  }

  private wait(ms: number): void {
    this.timer?.();
    this.timer = this.env.after(ms, () => {
      this.timer = null;
      this.look();
    });
  }

  private look(): void {
    const { core, job } = this;
    if (this.stopped || !job) return;
    const up = core.view.open !== null || core.view.guest !== null;
    if (job.is !== 'count' && !(this.state?.is === 'moving' && this.state.rests === up)) this.progress(job, up);
    // (Each of these comes with a change of the core, and the runner looks after every one.)
    if (!this.free()) return void (this.timer = this.runner.whenIdle(() => this.look()));
    if (job.is !== 'count') return this.step(job);
    if (!this.state && core.inboxShort() === null && core.rows(INBOX).length < LEAST) return this.nothing();
    this.count(job);
  }

  /** No email is up, and there is nothing else to do for Gmail. */
  private free(): boolean {
    const { open, guest } = this.core.view;
    return open === null && guest === null && this.core.readThrough && this.runner.idle() && !this.core.owes();
  }

  /** That page came to nothing. What was in its way, if anything was, is waited for. Else nothing tells when Gmail will do it. */
  private later(): void {
    this.wait(this.free() ? AGAIN_MS : 0);
  }

  private progress({ is }: Job, rests: boolean): void {
    const back = is === 'back';
    this.show({ is: 'moving', back, n: back ? this.put.size : this.archived.size, of: (back ? this.archived.size : this.of) ?? null, rests });
  }

  private get archived(): Set<ThreadId> {
    return new Set([...this.moved, ...this.doubted]);
  }

  /** There is no old mail to speak of: the offer is not made, now or later. */
  private nothing(): void {
    this.job = null;
    this.answered();
  }

  private ask(job: Job, op: Op, words: string, picks: PageJob['picks'], over: PageJob['over']): void {
    let told: readonly ThreadId[] = [];
    job.out = true;
    this.runner.goThrough({
      op,
      list: searchOf(words),
      page: job.page,
      picks,
      over: (how, ids) => {
        job.out = false;
        if (this.stopped) return;
        // (Something else was asked for meanwhile, and waits for this.)
        if (job !== this.job) return this.wait(0);
        told = ids;
        over(how, ids);
      },
      silent: () => this.silent(told, job.is === 'back'),
    });
  }

  private get old(): string {
    return `older_than:${this.older}`;
  }

  private count(job: Job): void {
    let of: FoundPage | null = null;
    this.ask(job, { type: 'archive' }, `in:inbox ${this.old}`, (_, page) => ((of = page), []), (how) => {
      if (how !== 'none') return this.later();
      this.job = null;
      this.of = of!.total;
      if (!this.state && this.of !== null && this.of < LEAST) return this.nothing();
      this.offer();
    });
  }

  private step(job: Job): void {
    let end = false;
    const back = job.is === 'back';
    const { some } = job;
    const gone = this.archived;
    const picks = (rows: readonly FoundRow[], page: FoundPage): ThreadId[] => {
      end = !rows.length || page.to === page.total;
      const those = rows.filter((r) => (back ? gone.has(r.id) && !this.put.has(r.id) : this.isOld(r)));
      if (!back) for (const r of those) this.came.set(r.id, cameAt(r.last!));
      return those.map((r) => r.id);
    };
    const [op, words]: [Op, string] = back ? [{ type: 'inbox', from: 'archive' }, some.length ? around(some.map((id) => this.came.get(id)!)) : this.old] : [{ type: 'archive' }, `in:inbox ${this.old}`];
    this.ask(job, op, words, picks, (how, ids) => {
      const done = how === 'told' || how === 'none';
      if (how === 'told') this.told(ids, back);
      if (how === 'told') job.any = true;
      if (done) job.tries = 0;
      if (how === 'failed') job.tries++;
      // (What was put back still stands in that list. What was archived does not.)
      if (done && back) {
        if (this.put.size === gone.size) return this.finish(job, false);
        if (!end && !(some.length && some.every((id) => this.put.has(id)))) job.page++;
        else if (!some.length) return this.finish(job, true);
        else {
          // (None of them: Gmail has this mail under other times than its numbers say.)
          if (!some.some((id) => this.put.has(id))) job.later = [];
          this.further(job);
        }
      } else if (how === 'none') {
        if (end && !job.any) return this.finish(job, false);
        if (end) [job.page, job.any] = [1, false];
        else job.page++;
      }
      if (job.tries >= TRIES || job.ends) return this.finish(job, true);
      this.progress(job, false);
      if (done) this.wait(0);
      else this.later();
    });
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

  private finish({ is }: Job, left: boolean): void {
    const back = is === 'back';
    this.job = null;
    this.answered();
    this.show({ is: 'done', back, n: back ? this.put.size : this.archived.size, left, rules: this.ruled });
    this.runner.refresh();
  }
}
