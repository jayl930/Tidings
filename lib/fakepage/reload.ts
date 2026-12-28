/**
 * The tab is loaded anew in the middle of random use, once or several times
 * in a row, while mail comes in and is changed elsewhere. All a new tab has
 * of the one before is Gmail's mailbox and what the browser keeps for the
 * site (lib/app/owed.ts): all the user did that Gmail was not told of. Each
 * of those changes has to arrive once, whatever tab does it, and
 * nothing else may change. And the note of the inbox, for the panel: it has
 * its own rules (reloadNote.ts).
 *
 * A tab that goes at a moment like any other has hardly ever an archive that
 * is kept back: it takes an email that is read on after its key, which is one
 * step in a hundred. So the user mostly does just that right before the tab
 * goes: they read an email on Home, press e, and load the tab anew.
 *
 * Mail that was deleted is the one thing that is lost with the tab, and that
 * is how it is made (the head of owed.ts says why).
 */
import { applyOp, aspect, isNoop } from '../core/ops';
import { HOME, INBOX, labelView, type Command, type Facts, type Op, type ThreadId } from '../core/types';
import type { Profile, Stack } from '../sim/randomRun';
import { owedIn } from './neighbours';
import { gmailLongId, type Quirks } from './page';
import { clearsEarly, noteFor, noteRules, panelIsGmail, type Cleared } from './reloadNote';
import { screenRules } from './screenRules';
import { pageWorld, type PageWorld } from './world';

/** How many tabs were loaded anew in all runs so far, how many archives a later tab made for an earlier one, and how many other changes, and how many runs left one to it that was kept back. */
export const reloaded = { tabs: 0, archives: 0, others: 0, kept: 0, late: 0 };

const wrong = (what: string): never => {
  throw new Error(what);
};
/** What is written down, by whatever tab. */
const noted = (w: PageWorld): { id: ThreadId; last: string; op: Op; unread: boolean; given: boolean }[] =>
  owedIn(w.gmail.doc.defaultView!.localStorage).map(({ id, last, op, unread, given }) => ({ id, last, op, unread: !!unread, given: given !== undefined }));
const thing = (id: ThreadId, op: Op): string => `${id} ${aspect(op)}`;
/** Gmail has this mail as it was left, or somebody has decided otherwise since: deleted it, or taken it out of Trash. */
const settled = (op: Op, f: Facts): boolean => isNoop(op, f) || (op.type === 'inbox' && !!f.trash !== (op.from === 'trash'));
const face = (f: Facts) => ({ inbox: f.inbox, unread: f.unread, starred: f.starred, trash: !!f.trash, labels: [...f.labels].sort() });
const email = (address: string) => /^\w+\/[^p]/.test(address);

/**
 * Somebody does this to it elsewhere. False: it is that way already, or it is in Trash, where Gmail archives nothing. Then
 * nobody has decided anything about it, and what is due to it stays due.
 */
export function decided(gmail: Pick<PageWorld['gmail'], 'box' | 'elsewhere'>, id: ThreadId, by: Op): boolean {
  if (isNoop(by, gmail.box.get(id)!)) return false;
  gmail.elsewhere(id, by);
  return true;
}

/**
 * What somebody does elsewhere to mail that has these notes. It is archived there. But mail the user has just brought
 * back is only brought back there too, whichever of its notes is looked at: were it archived, the next tab could not tell
 * that from a change that was lost with the tab, and would bring it back, as it is made to (lib/app/told.ts).
 */
export const elsewhereTo = (notes: readonly { id: ThreadId; op: Op }[], id: ThreadId): Op => notes.find((n) => n.id === id && n.op.type === 'inbox')?.op ?? { type: 'archive' };

/**
 * Mail whose archive is kept back, and is not written down with the mail's last message. (Not where Gmail has it out of the
 * inbox by now, for the user archived it once more with Gmail's own button: nothing of that is left to a later tab.)
 */
export const unwritten = (kept: readonly ThreadId[], notes: readonly { id: ThreadId; op: Op; last: string }[], box: ReadonlyMap<ThreadId, Facts>): ThreadId[] =>
  kept.filter((id) => box.get(id)?.inbox && !notes.find((n) => n.id === id && n.op.type === 'archive')?.last);

/**
 * What a tab still has to make unread again of itself (Command.mends), by the thing it is about. Only mail that Gmail has as
 * read by now and that was left unread (`want`): a tab that would have any other mail unread has nothing to leave to the next.
 */
export const mendsDue = (open: readonly Pick<Command, 'mends' | 'op' | 'ids' | 'proven'>[], box: ReadonlyMap<ThreadId, Pick<Facts, 'unread'>>, want: ReadonlyMap<ThreadId, Pick<Facts, 'unread'>>): [string, { id: ThreadId; op: Op }][] =>
  open.filter((c) => c.mends).flatMap(({ op, ids, proven }) => ids.filter((id) => !proven.includes(id) && box.get(id)?.unread === false && want.get(id)?.unread).map((id): [string, { id: ThreadId; op: Op }] => [thing(id, op), { id, op }]));

/** The tab, loaded anew: the settings are the same, and nobody has touched it yet. `ahead`: as in `reloads`. */
function anew(over: PageWorld, quirks: Quirks, seed: number, at: string, notes: Record<string, unknown>, ahead: boolean): PageWorld {
  const { pageSize, grouping, split } = over.gmail;
  // (Every other one has its inbox on several pages, whatever the first had: only there is a time in which some of it is known.)
  const page = pageSize || (seed % 2 ? 4 + (seed % 5) : 0);
  const w = pageWorld([], { over, owes: true, notes, seed, quirks, page, grouping, split, screen: true, prefs: over.prefs, knowsKeys: true, at, standsAhead: ahead });
  noteRules(w, notes);
  w.runner.refresh();
  w.runner.search();
  return w;
}

/**
 * The user reads an email where it stays on screen after its key (on Home, or among all mail of a label), and archives it:
 * it goes on being read, and Gmail is not told of that yet. Nothing where there is no such mail, or none comes up.
 */
function archivesLast(w: PageWorld, dice: () => number, say: (what: string) => void): void {
  const { core, runner, sched, gmail } = w;
  // (Back from wherever in Gmail they were.)
  if (!w.engine.atHome()) gmail.visit('inbox');
  const free = (list = core.view.key): ThreadId[] => core.rows(list).filter((id) => core.facts(id)?.inbox && !core.commands.open().some((c) => c.ids.includes(id)));
  core.show(HOME, 'list');
  sched.advance(1500);
  const label = free(INBOX).flatMap((id) => core.facts(id)!.labels)[0]?.split('/')[0];
  if (!free().length && label) {
    w.set({ pinned: [label] });
    core.show(labelView(label), 'list');
    core.viewAll();
  }
  for (let i = 0; i < 3; i++) {
    const some = free();
    const id = some[Math.floor(dice() * some.length)];
    if (id === undefined) return;
    core.open(id);
    for (let ms = 0; ms < 4000 && (runner.showing() !== id || !runner.idle()); ms += 50) sched.advance(50);
    if (core.view.open !== id || runner.showing() !== id) continue;
    const c = core.act({ type: 'archive' }, 'next');
    return say(`${sched.now} the user archives ${id}, which goes on being read${c ? ` = #${c.id}` : ''}`);
  }
}

/**
 * For a run (`Profile.leaves`): when the tab goes, what happens until all is at rest again, and what has to be so then.
 * `ahead`: Gmail stands on the list the user looks at. That it does is noted all the while, and the next tab begins at the
 * inbox by it (lib/app/errand.ts). Without that word a tab may begin wherever Gmail was behind our list, as where the
 * browser keeps no such note.
 */
export const reloads = (quirks: Quirks, ahead = false): NonNullable<Profile['leaves']> =>
  (stack: Stack, dice, say, last) => {
    let w = stack as PageWorld;
    const keeps = (): ThreadId[] => w.core.commands.open().filter((c) => w.runner.keeps(c)).flatMap((c) => c.ids.filter((id) => !c.proven.includes(id)));
    if (dice() > (keeps().length ? 0.6 : 0.01) && !last) return false;
    if (!keeps().length && dice() < 0.9) archivesLast(w, dice, say);
    const kept = keeps();
    if (kept.length) reloaded.kept++;
    /** What the mailbox has to be in the end, but for what is still to be archived. */
    const want = new Map([...w.gmail.box].map(([id, f]) => [id, face(f)]));
    /** What the tab wrote down, of the mail that is not that way in Gmail and has had no message since: all that Gmail was not told of, and what it was told of and has not done. */
    const due = new Map(noted(w).filter(({ id, last, op }) => w.gmail.box.has(id) && !settled(op, w.gmail.box.get(id)!) && last === w.gmail.lastOf(id)).map(({ id, op }) => [thing(id, op), { id, op }]));
    for (const id of unwritten(kept, noted(w), w.gmail.box)) wrong(`the archive of ${id} is kept back, and is not written down with its last message`);
    // The last word the user had on each thing of each conversation: it is in Gmail, or written down. (Not where they did it with Gmail itself, or it was deleted.)
    const word = new Map<string, { id: ThreadId; op: Op } | null>();
    for (const c of w.core.commands.open()) for (const id of c.ids) if (!c.proven.includes(id)) word.set(thing(id, c.op), c.hand !== undefined || w.core.commands.lone(c) || c.op.type === 'trash' ? null : { id, op: c.op });
    for (const one of word.values()) if (one && w.gmail.box.has(one.id) && !isNoop(one.op, w.gmail.box.get(one.id)!) && !noted(w).some((n) => n.id === one.id && JSON.stringify(n.op) === JSON.stringify(one.op))) wrong(`${JSON.stringify(one)} is not done in Gmail, and not written down`);
    const left = (): string => [...due.values()].map(({ id, op }) => `${op.type} ${id}`).join(', ');
    /** Emails a tab came up on: they are read by that. */
    const read = new Set<ThreadId>();
    /** Mail with no row that a later tab has to look at by its id, which reads it: that it was unread it can only know from the note. (A message that came since, or somebody else's "unread": nobody told us.) */
    const blind = new Set<ThreadId>();
    const tabs: PageWorld[] = [];
    /** What a tab did, seen to as it goes: archives that were due, each of them once. */
    let counted = 0;
    /** The bundle that was cleared in the last tab before the inbox was read. */
    let cleared: Cleared | null = null;
    const count = () => {
      for (const d of w.gmail.did.slice(counted)) {
        if (w.core.commands.get(d.cmd)?.mends) continue;
        if (cleared?.made.has(d.cmd)) {
          for (const id of d.ids) if (!cleared.there.has(id)) wrong(`${id} went with a bundle that was cleared, and was not in it at the key`);
          continue;
        }
        for (const id of d.ids) {
          // (The tab came up on it: it is read by that, and one that was to be unread may be so again once it is left. The address may have been that of a look of our own.)
          if (read.has(id) && d.op.type === 'read') continue;
          const was = due.get(thing(id, d.op));
          if (!was || !isNoop(was.op, applyOp(d.op, w.gmail.box.get(id)!)) || !due.delete(thing(id, d.op))) wrong(`the new tab did ${JSON.stringify(d.op)} to ${id}, which nobody had left to it, or a second time`);
          done(id, d.op);
        }
      }
      counted = w.gmail.did.length;
      // (One Gmail would not take is said to be so, as ever.)
      for (const n of w.screen!.notice.told) for (const id of n.command.ids) due.delete(thing(id, n.command.op));
    };
    /** It is as the user left it from here on. */
    const done = (id: ThreadId, op: Op): void => {
      want.set(id, face(applyOp(op, { ...w.gmail.box.get(id)!, ...want.get(id)! })));
      if (op.type === 'archive') reloaded.archives++;
      else reloaded.others++;
    };
    /** Mail that was opened by its id is read by that alone. */
    const byLooks = (): void => {
      for (const [key, { id, op }] of due) if (op.type === 'read' && isNoop(op, w.gmail.box.get(id)!)) due.delete(key), done(id, op);
    };
    try {
      let more = false;
      do {
        // While there is no tab: another message in one of them, which has it in the inbox again and for good, or it is archived elsewhere, or back in the inbox.
        const all = noted(w);
        for (const { id } of all) {
          const roll = dice();
          if (roll > 0.3 || !w.gmail.box.has(id)) continue;
          const by = elsewhereTo(all, id);
          if (roll < 0.2) w.gmail.bump(id);
          else if (!decided(w.gmail, id, by)) continue;
          say(`${roll < 0.2 ? 'another message in' : `${by.type} elsewhere:`} ${id}`);
          for (const [key, one] of due) if (one.id === id && (roll < 0.2 || aspect(one.op) === 'place')) due.delete(key);
          want.set(id, face(w.gmail.box.get(id)!));
        }
        const at = dice() < 0.5 && !(ahead && w.engine.errand !== null) ? w.gmail.address : 'inbox';
        const notes = noted(w);
        byLooks();
        // Mail that was left unread and that this tab has opened behind our list has to be unread again. The tab makes it so
        // by itself; what it does not come to is left to the next one like all else that is due. Seed "3445,reload".
        for (const [key, one] of mendsDue(w.core.commands.open(), w.gmail.box, want)) due.set(key, one);
        for (const n of notes) if (n.op.type !== 'archive' && !n.unread) blind.add(n.id);
        say(`--- the tab is loaded anew at ${at}: ${left() || 'nothing'} due, written down: ${JSON.stringify(notes)} ---`);
        for (const { id, op } of due.values()) if (!notes.some((n) => n.id === id && aspect(n.op) === aspect(op))) wrong(`${op.type} ${id} is not done, and not written down for the next tab`);
        // What Gmail was given a moment ago and has not made is not made by a tab that begins a day later, as each does here: it may
        // have been taken back elsewhere since (lib/app/told.ts). It stays as Gmail has it, and a tab that makes it is wrong. Seed
        // "12,paged,reload".
        for (const { id, op } of notes.filter((n) => n.given)) {
          if (!due.delete(thing(id, op))) continue;
          reloaded.late++;
          if (op.type === 'read') want.set(id, { ...want.get(id)!, unread: w.gmail.box.get(id)!.unread });
        }
        if (email(at)) for (const id of want.keys()) if (at.endsWith(gmailLongId(id))) read.add(id);
        // (The email that is up is read by that, whatever was to become of it.)
        for (const id of read) due.delete(`${id} read`);
        w = anew(w, quirks, Math.floor(dice() * 1e6), at, noteFor(w, dice, say), ahead);
        tabs.push(w);
        counted = 0;
        reloaded.tabs++;
        // (The screen's own rules are for a tab that has read its mail: until then the panel says what the last tab knew of Home.)
        more = dice() < 0.5;
        if (!more && !email(at) && dice() < 0.8) cleared = clearsEarly(w, dice, say, new Set([...due.values()].map(({ id }) => id)), (f) => want.set(f.id, face(f)));
        w.sched.advance(Math.floor(dice() * 8000));
        count();
      } while (more);
      w.core.close();
      w.gmail.visit('inbox');
      w.sched.drain();
      // (Gmail's search does not always come through, and until it has the panel says what the last tab knew of Home: as in any run at rest.)
      for (let i = 0; i < 9 && (!i || w.core.resorting); i++) {
        w.runner.refresh();
        w.runner.search();
        w.sched.drain();
      }
      screenRules(w);
      count();
      panelIsGmail(w);
      const { out, open } = cleared?.over() ?? { out: [], open: [] };
      for (const id of out) if (want.has(id)) want.get(id)!.inbox = false;
      for (const id of open) if (w.gmail.box.has(id)) want.get(id)!.inbox = w.gmail.box.get(id)!.inbox;
      say(`--- at rest: ${JSON.stringify(w.said.slice(-8))} ---`);
      byLooks();
      if (due.size) wrong(`${left()} is lost with the tab`);
      if (noted(w).length) wrong(`written down for the next tab still: ${JSON.stringify(noted(w))}`);
      for (const [id, f] of w.gmail.box) {
        const [is, should] = [face(f), want.get(id)!];
        if (read.has(id) || (blind.has(id) && !is.unread)) should.unread = is.unread;
        if (JSON.stringify(is) !== JSON.stringify(should)) wrong(`${id} in Gmail is ${JSON.stringify(is)}, and was left as ${JSON.stringify(should)}`);
      }
      const [ours, theirs] = [w.core.rows(INBOX), w.gmail.query(INBOX).map((f) => f.id)].map((ids) => ids.slice().sort().join(' '));
      if (ours !== theirs) wrong(`the list is [${ours}], and Gmail's inbox is [${theirs}]`);
    } finally {
      for (const tab of tabs) tab.dispose();
    }
    return true;
  };
