/**
 * The tab is loaded anew in the middle of random use, once or several times
 * in a row, while mail comes in and is archived elsewhere. All a new tab has
 * of the one before is Gmail's mailbox and what the browser keeps for the
 * site (lib/app/owed.ts): the archives that were kept back while their email
 * was being read. Each of those has to arrive once, whatever tab does it, and
 * nothing else may change. And the note of the inbox, for the panel: it has
 * its own rules (reloadNote.ts).
 *
 * A tab that goes at a moment like any other has hardly ever an archive that
 * is kept back: it takes an email that is read on after its key, which is one
 * step in a hundred. So the user mostly does just that right before the tab
 * goes: they read an email on Home, press e, and load the tab anew.
 *
 * What was asked of Gmail and still under way is not seen to here: that a
 * change which waits for its turn is lost with the tab is how it is made (the
 * head of owed.ts says what is written down).
 */
import { OWED_KEY } from '../app/owed';
import { HOME, INBOX, labelView, type Facts, type ThreadId } from '../core/types';
import type { Profile, Stack } from '../sim/randomRun';
import { gmailLongId, type Quirks } from './page';
import { clearsEarly, noteFor, noteRules, panelIsGmail, type Cleared } from './reloadNote';
import { screenRules } from './screenRules';
import { pageWorld, type PageWorld } from './world';

/** How many tabs were loaded anew in all runs so far, how many archives a later tab made for an earlier one, and how many runs left one to it that was kept back. */
export const reloaded = { tabs: 0, archives: 0, kept: 0 };

const wrong = (what: string): never => {
  throw new Error(what);
};
const noted = (w: PageWorld): { id: ThreadId; last: string }[] => JSON.parse(w.gmail.doc.defaultView!.localStorage.getItem(`${OWED_KEY}:u0`) ?? '[]') as { id: ThreadId; last: string }[];
const face = (f: Facts) => ({ inbox: f.inbox, unread: f.unread, starred: f.starred, trash: !!f.trash, labels: [...f.labels].sort() });
const email = (address: string) => /^\w+\/[^p]/.test(address);

/** The tab, loaded anew: the settings are the same, and nobody has touched it yet. */
function anew(over: PageWorld, quirks: Quirks, seed: number, at: string, notes: Record<string, unknown>): PageWorld {
  const { pageSize, grouping, split } = over.gmail;
  // (Every other one has its inbox on several pages, whatever the first had: only there is a time in which some of it is known.)
  const page = pageSize || (seed % 2 ? 4 + (seed % 5) : 0);
  const w = pageWorld([], { over, owes: true, notes, seed, quirks, page, grouping, split, screen: true, prefs: over.prefs, knowsKeys: true, at });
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

/** For a run (`Profile.leaves`): when the tab goes, what happens until all is at rest again, and what has to be so then. */
export const reloads = (quirks: Quirks): NonNullable<Profile['leaves']> =>
  (stack: Stack, dice, say, last) => {
    let w = stack as PageWorld;
    const keeps = (): ThreadId[] => w.core.commands.open().filter((c) => w.runner.keeps(c)).flatMap((c) => c.ids);
    if (dice() > (keeps().length ? 0.6 : 0.01) && !last) return false;
    if (!keeps().length && dice() < 0.9) archivesLast(w, dice, say);
    const kept = keeps();
    if (kept.length) reloaded.kept++;
    /** What the mailbox has to be in the end, but for what is still to be archived. */
    const want = new Map([...w.gmail.box].map(([id, f]) => [id, face(f)]));
    /** What the tab wrote down, of the mail that is in the inbox and has had no message since: all it kept back, and what Gmail was told of and has not done. */
    const due = new Set(noted(w).filter(({ id, last }) => w.gmail.box.get(id)?.inbox && last === w.gmail.lastOf(id)).map(({ id }) => id));
    for (const id of kept) if (!noted(w).find((n) => n.id === id)?.last) wrong(`the archive of ${id} is kept back, and is not written down with its last message`);
    /** Emails a tab came up on: they are read by that. */
    const read = new Set<ThreadId>();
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
          if (d.op.type !== 'archive' || !due.delete(id)) wrong(`the new tab did ${JSON.stringify(d.op)} to ${id}, which nobody had left to it, or a second time`);
          want.get(id)!.inbox = false;
          reloaded.archives++;
        }
      }
      counted = w.gmail.did.length;
      // (One Gmail would not take is said to be so, as ever.)
      for (const n of w.screen!.notice.told) for (const id of n.command.ids) due.delete(id);
    };
    try {
      let more = false;
      do {
        // While there is no tab: another message in one of them, which has it in the inbox again and for good, or an archive elsewhere.
        for (const { id } of noted(w)) {
          const roll = dice();
          if (roll > 0.3) continue;
          say(`${roll < 0.2 ? 'another message in' : 'archived elsewhere:'} ${id}`);
          if (roll < 0.2) w.gmail.bump(id);
          else w.gmail.elsewhere(id, { type: 'archive' });
          due.delete(id);
          want.set(id, face(w.gmail.box.get(id)!));
        }
        const at = dice() < 0.5 ? w.gmail.address : 'inbox';
        const notes = noted(w);
        say(`--- the tab is loaded anew at ${at}: ${[...due].join(' ') || 'nothing'} due, written down: ${JSON.stringify(notes)} ---`);
        for (const id of due) if (!notes.some((n) => n.id === id)) wrong(`the archive of ${id} is not done, and not written down for the next tab`);
        if (email(at)) for (const id of want.keys()) if (at.endsWith(gmailLongId(id))) read.add(id);
        w = anew(w, quirks, Math.floor(dice() * 1e6), at, noteFor(w, dice, say));
        tabs.push(w);
        counted = 0;
        reloaded.tabs++;
        // (The screen's own rules are for a tab that has read its mail: until then the panel says what the last tab knew of Home.)
        more = dice() < 0.5;
        if (!more && !email(at) && dice() < 0.8) cleared = clearsEarly(w, dice, say, due, (f) => want.set(f.id, face(f)));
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
      if (due.size) wrong(`the archive of ${[...due].join(' ')} is lost with the tab`);
      if (noted(w).length) wrong(`written down for the next tab still: ${JSON.stringify(noted(w))}`);
      for (const [id, f] of w.gmail.box) {
        const [is, should] = [face(f), want.get(id)!];
        if (read.has(id)) should.unread = is.unread;
        if (JSON.stringify(is) !== JSON.stringify(should)) wrong(`${id} in Gmail is ${JSON.stringify(is)}, and was left as ${JSON.stringify(should)}`);
      }
      const [ours, theirs] = [w.core.rows(INBOX), w.gmail.query(INBOX).map((f) => f.id)].map((ids) => ids.slice().sort().join(' '));
      if (ours !== theirs) wrong(`the list is [${ours}], and Gmail's inbox is [${theirs}]`);
    } finally {
      for (const tab of tabs) tab.dispose();
    }
    return true;
  };
