/**
 * What the numbers in Gmail's menu tell of mail that was changed elsewhere: in
 * another tab, on the phone, by a rule.
 *
 * Gmail's list does not change by itself, and its Refresh loads the first page
 * alone. The number of conversations over it tells when mail left the inbox or
 * came into it, on whatever page. That mail of a further page was read, or
 * marked as unread, or got another label, nothing there tells: our list had it
 * wrong for minutes, or for good (live 2026-12-27, round 25). But Gmail's menu
 * says how much unread mail the inbox has, and each label, and that moves.
 *
 * WHAT COUNTS AS WORD OF A CHANGE. Gmail does not count as we do. A label's
 * number is about all mail that has it, also what was archived long ago, which
 * we know nothing of. So the two are never expected to be the same: what is
 * kept is by how much they differed (`base`). A line tells something new where
 * Gmail's number is another one than it was then, and the difference is, too.
 * - What the user does here moves both, and the difference stays.
 * - What a Refresh has shown us already, and Gmail's number says only later (it
 *   takes some 100s): at first the number has not moved, and then the
 *   difference is what it was.
 * - For the inbox, being the same is enough: it says that nothing is wrong.
 * Mail of ours that left the inbox goes on counting for its labels, as it does
 * for Gmail.
 *
 * WHAT IS READ FOR IT (`asks`). As little as can tell: where the numbers of some
 * labels moved, one search for the inbox's mail with those labels. A mail with
 * two of them moves both. The whole inbox, where only the inbox's own number
 * moved, or more than those labels account for, or where that search did not
 * have mail that we show under such a label.
 *
 * IT ENDS. What was read for a number is taken as it is then, whatever came of
 * it, and nothing is read again before Gmail's number is another one. And a line
 * that moved VAIN times with nothing found for it is not listened to any more:
 * a label whose mail a rule keeps out of the inbox, say, moves all day long. (Its
 * label is still looked for where the inbox's own number moved with it.)
 *
 * WHAT IT DOES NOT TELL, and is seen with the next reading of the whole inbox
 * (lib/engine/whole.ts): a star, and a label on mail that is read, for those
 * move no number; two changes that make up for each other; a label put on
 * unread mail that is further down than one page of that label's mail.
 */
import { queryFor } from './allMail';
import type { Mail } from './mail';
import { searchOf, type Facts, type ListKey, type ThreadId } from './types';

/** What the menu says. `inbox`: null where it does not, or where that is about a part of the inbox only. */
export interface Said {
  inbox: number | null;
  labels: ReadonlyMap<string, number>;
}

/** What is to be read. No labels: the whole inbox. */
export interface Ask {
  labels: readonly string[];
}

/** So often a line may move with nothing found for it. */
export const VAIN = 3;
/** For more labels than this at once the whole inbox is read instead. */
export const MOST = 10;

/** The line of the inbox among those of the labels. (No label is called that.) */
const INBOX_LINE = '';

interface Line {
  said: number;
  /** Gmail's number less ours. */
  off: number;
}

export class Numbers {
  private base = new Map<string, Line>();
  /** Mail that was in the inbox at any time in this tab: what of a label's mail is known here. */
  private own = new Set<ThreadId>();
  private vain = new Map<string, number>();
  /** The last search showed that something is not as we have it, and not what. */
  private all = false;

  /** `hidden`: labels that are never bundles. */
  constructor(
    private mail: Pick<Mail, 'all' | 'shown'>,
    private hidden: () => readonly string[] = () => [],
  ) {}

  /** The search that finds the inbox's mail with these labels. */
  search(labels: readonly string[]): ListKey {
    return searchOf(`in:inbox ${queryFor(labels)}`);
  }

  /** The whole inbox was read: what the numbers differ by now is none of its doing. */
  settle(said: Said): void {
    this.all = false;
    for (const [line, now] of this.lines(said)) {
      const was = this.base.get(line);
      if (this.stands(line, now)) this.vain.delete(line);
      // (Where Gmail's number has not moved yet it is still to come, and the difference with it.)
      if (was?.said !== now.said) this.base.set(line, now);
    }
  }

  /** After what the user did here: a number that moved with ours is no news. (Not taken down then, it would be news as soon as new mail is on our list and Gmail has not counted it. And a change elsewhere that takes the number back to what it was would be none.) */
  note(said: Said): void {
    for (const [line, now] of this.lines(said)) if (this.base.has(line) && this.base.get(line)!.said !== now.said && this.stands(line, now)) this.base.set(line, now);
  }

  /** What is to be read, as the numbers are now. Null: they tell nothing new. */
  asks(said: Said): Ask | null {
    const lines = this.lines(said);
    const moved: string[] = [];
    let sum = 0;
    let inbox = 0;
    for (const [line, now] of lines) {
      const was = this.base.get(line);
      if (!was) this.base.set(line, now);
      else if (now.said !== was.said && !this.stands(line, now)) {
        const by = Math.abs(now.off - was.off);
        if (line === INBOX_LINE) inbox = this.deaf(line) ? 0 : by;
        else moved.push(line), (sum += by);
      }
    }
    const labels = inbox ? moved : moved.filter((l) => !this.deaf(l));
    if (!this.all && !inbox && !labels.length) return null;
    const some = !this.all && labels.length > 0 && labels.length <= MOST && sum >= inbox;
    const ask = { labels: some ? labels : [] };
    this.tried(ask, 1);
    return ask;
  }

  /** That was cut short: it is as if it had not been asked for. */
  cut(ask: Ask): void {
    this.tried(ask, -1);
  }

  /** The search for these labels has shown these conversations (already in what is known of the mail). `complete`: it finds no others. `sure`: what a search says of this one is to be gone by. */
  answered({ labels }: Ask, said: Said, rows: readonly Facts[], complete: boolean, sure: (id: ThreadId) => boolean): void {
    const now = this.lines(said);
    for (const label of labels) {
      const line = now.get(label);
      if (!line) continue;
      if (this.stands(label, line)) this.vain.delete(label);
      this.base.set(label, line);
    }
    const found = new Set(rows.map((f) => f.id));
    this.all = complete && this.mail.all().some((id) => {
      const f = this.mail.shown(id)!;
      return f.inbox && !found.has(id) && f.labels.some((l) => labels.includes(l)) && sure(id);
    });
  }

  /** The search came to nothing. */
  failed({ labels }: Ask, said: Said): void {
    const now = this.lines(said);
    for (const label of labels) if (now.has(label)) this.base.set(label, now.get(label)!);
  }

  // ---- inside ----

  /** It differs from ours as it did, or (the inbox) not at all. */
  private stands(line: string, { off }: Line): boolean {
    return off === this.base.get(line)?.off || (line === INBOX_LINE && off === 0);
  }

  private deaf(line: string): boolean {
    return (this.vain.get(line) ?? 0) >= VAIN;
  }

  private tried({ labels }: Ask, by: 1 | -1): void {
    for (const line of labels.length ? labels : [INBOX_LINE]) this.vain.set(line, Math.max(0, (this.vain.get(line) ?? 0) + by));
  }

  private lines({ inbox, labels }: Said): Map<string, Line> {
    const ours = new Map<string, number>();
    let unread = 0;
    for (const id of this.mail.all()) {
      const f = this.mail.shown(id)!;
      if (f.inbox) this.own.add(id);
      if (!f.unread || f.trash || !this.own.has(id)) continue;
      if (f.inbox) unread++;
      for (const l of f.labels) ours.set(l, (ours.get(l) ?? 0) + 1);
    }
    const hidden = new Set(this.hidden());
    const out = new Map<string, Line>();
    if (inbox !== null) out.set(INBOX_LINE, { said: inbox, off: inbox - unread });
    for (const [label, said] of labels) if (!hidden.has(label)) out.set(label, { said, off: said - (ours.get(label) ?? 0) });
    return out;
  }
}
