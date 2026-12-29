/**
 * Gmail's own blink of a star. Some 2.1s after a star was put on, Gmail
 * takes it off in the conversation's row and puts it back: for 65 to 73ms
 * in its list, for 280ms with an email open (live 2026-12-24). Taken at its
 * word the star would go off and on again on our screen as well, and with
 * it whatever goes by it. The list of a search is read once: a star that Gmail
 * has in a blink there would stay off (search.ts, sweep.ts).
 *
 * So a star Gmail was told of is steady for a while. Once its row has shown
 * it, the row saying the opposite counts only when it has said so for some
 * time; back before that, nothing was. The same for a star that was taken
 * off and shows once more. (Until the row has shown it, it is merely behind,
 * and is read as it is: it is the proof that Gmail did what it was told.)
 *
 * And while a row says the opposite, nobody goes by its star: a star the
 * user takes off just then waits until it is known which of the two it is
 * (`stand`, act/star.ts). But for one that was just pressed here to come off, at a
 * time at which Gmail does not blink: that is Gmail's answer to the press. Taken for "it is off", the change was over with
 * nothing pressed, and the star came back by itself. Taken for news, it
 * brought along the rest of the row, which Gmail had not drawn anew: a label
 * put on a moment ago was gone from our screen.
 *
 * And where Gmail says in its notice that it did what it was told, before the
 * row shows it (`by`: "Remove star" of its menu, and an email opened right
 * after that), the row is behind and no more: it is read as Gmail said, until
 * it shows it or has stood as it stood for a while. Gone by, the star was on
 * for the core, and a z right after that was called done with nothing pressed.
 * (Its own Undo is one more thing Gmail was told: from there on the row is read
 * as that left it.)
 *
 * And a star that was put on, pressed again a moment later to come off, and
 * told of before its row said what Gmail made of that press (star.ts says when
 * that is): the blink is still that of the star put on before. The row loses
 * its star for that moment, which is just what was asked for, and is no proof
 * of it: with several kinds of star in use the press had brought the next kind,
 * and it was called off with that star standing in Gmail (seed "14,paged" of
 * lib/fakepage). So at that time a row without a star counts only once it has
 * said so for long enough, too. Not where it is known in another way that the
 * star is off: Gmail's notice, or the email itself in its reader (`off`).
 */
import type { ThreadId } from '../core/types';
import type { Row } from './dom';
import type { Loop } from './loop';

/** For how long after Gmail was told of a star its row may take that back for a moment. */
export const BLINK_MS = 5_000;
/** So long after Gmail was told its row blinks, and at no other time, ms (from and to: 2.1s, and up to 280ms more). */
export const WHEN_MS = [1_800, 2_600] as const;
/** How long the row has to say the opposite before that counts. */
export const STAYS_MS = 400;
/** The same for a row that is behind what Gmail said in its notice. (A list that was out of sight meanwhile is brought up to date a moment after it is back.) */
export const BEHIND_MS = 1_500;

/** A star Gmail was told of. */
interface Star {
  on: boolean;
  /** When Gmail was told. */
  at: number;
  /** When a star was last put on, where this is about one that comes off, and it is not known to be off. */
  put?: number;
  /** The kind of star the row had when it last had one. */
  kind: string | null;
  /** The row as it showed what Gmail was told. None: it has not yet. */
  shown: Row | null;
  /** Whether Gmail has said meanwhile, in a notice, that it did it. */
  said?: () => boolean;
  /** The row says the opposite now, or what may be a blink, and since when it has for long enough. */
  other: { due: number | null; stop(): void } | null;
}

export class Blinks {
  private stars = new Map<ThreadId, Star>();

  constructor(private loop: Loop) {}

  stop(): void {
    for (const s of this.stars.values()) s.other?.stop();
    this.stars.clear();
  }

  /** Gmail was told, just now, to put a star on these conversations, or to take it off. */
  told(ids: readonly ThreadId[], on: boolean): void {
    // (What a row says was held back, and is what Gmail was told now. Read once more it is known before anything else is
    // done about that star: put on again right away, it would show nothing new.)
    if (ids.some((id) => this.stars.get(id)?.other)) this.loop.reread();
    const now = this.loop.env.now();
    for (const id of ids) {
      const was = this.stars.get(id);
      was?.other?.stop();
      this.stars.set(id, { on, at: now, put: on ? now : was?.put, kind: on ? null : (was?.kind ?? null), shown: null, other: null });
    }
  }

  /** The star of this one is seen to be off in Gmail's reader, and Gmail is said to have been told that in a moment: no blink of its row says anything of it any more. */
  off(id: ThreadId): void {
    delete this.stars.get(id)?.put;
  }

  /** What these were told is something Gmail says in a notice when it has done it: `said`, whether it has. */
  by(ids: readonly ThreadId[], said: () => boolean): void {
    for (const id of ids) {
      const s = this.stars.get(id);
      if (s) s.said = said;
    }
  }

  /** Rows as they were just read, with the star of each as it is but for a blink. */
  steady(rows: Row[]): Row[] {
    return this.stars.size ? rows.map((r) => this.look(r)) : rows;
  }

  /** What these rows, just read, say of their stars is to be gone by: none of them says the opposite of what Gmail was told, or it has done so for long enough. `pressed`: the star of this one was pressed here a moment ago, for it to go off. */
  stand(rows: readonly Row[], pressed: ThreadId | null = null): boolean {
    return rows.every((r) => this.look(r) === r || (r.id === pressed && !this.mayBlink(r.id)));
  }

  private mayBlink(id: ThreadId): boolean {
    return this.blinksAfter(this.stars.get(id)?.at ?? 0);
  }

  /** A star put on at that moment may be in its blink now. */
  private blinksAfter(at: number): boolean {
    const ms = this.loop.env.now() - at;
    return ms >= WHEN_MS[0] && ms <= WHEN_MS[1];
  }

  /** The row itself, or, while its star may be in a blink, the same with the star it had. */
  private look(r: Row): Row {
    const s = this.stars.get(r.id);
    if (!s) return r;
    const over = this.loop.env.now() - s.at > BLINK_MS;
    if (r.facts.starred) s.kind = r.facts.star ?? null;
    if (r.facts.starred === s.on) {
      // (Off, but it may be the blink of the star that was put on before that.)
      const doubt = !s.on && !s.shown && s.put !== undefined && this.blinksAfter(s.put) && !s.said?.() && !s.other?.due;
      if (doubt) return this.held(r, s, true, STAYS_MS);
      this.counted(s);
      s.shown = r;
      if (over) this.stars.delete(r.id);
      return r;
    }
    const behind = !s.shown && !!s.said?.();
    // (The list was out of sight as its time was up, and nobody looked: it begins anew as the list is back.)
    if (behind && s.other?.due && this.loop.env.now() - s.other.due > STAYS_MS) s.other = null;
    if (s.other?.due || (!s.other && over && !behind)) {
      this.stars.delete(r.id);
      return r;
    }
    // (It was in a blink, and has its star back.)
    if (!s.shown && !behind) this.counted(s);
    if (!s.shown && !behind) return r;
    return this.held(r, s, s.on, behind ? BEHIND_MS : STAYS_MS);
  }

  /** What the row says is what counts: nothing is waited for any more. */
  private counted(s: Star): void {
    s.other?.stop();
    s.other = null;
  }

  /** The row with its star as it was (`on`), until it has said otherwise for so long. */
  private held(r: Row, s: Star, on: boolean, ms: number): Row {
    if (!s.other) {
      const other = {
        due: null as number | null,
        stop: this.loop.env.after(ms, () => {
          other.due = this.loop.env.now();
          // Looked at once more, as the row stands then.
          this.loop.reread();
        }),
      };
      s.other = other;
    }
    return { ...r, facts: { ...r.facts, starred: on, star: on ? s.kind : null } };
  }
}
