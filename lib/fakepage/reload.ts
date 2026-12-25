/**
 * The tab is loaded anew in the middle of random use, once or several times
 * in a row, while mail comes in and is archived elsewhere. All a new tab has
 * of the one before is Gmail's mailbox and what the browser keeps for the
 * site (lib/app/owed.ts): the archives that were kept back while their email
 * was being read. Each of those has to arrive once, whatever tab does it, and
 * nothing else may change.
 *
 * What was asked of Gmail and still under way is not seen to here: that a
 * change which waits for its turn is lost with the tab is how it is made (the
 * head of owed.ts says what is written down).
 */
import { OWED_KEY } from '../app/owed';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import type { Profile, Stack } from '../sim/randomRun';
import { gmailLongId, type Quirks } from './page';
import { screenRules } from './screenRules';
import { pageWorld, type PageWorld } from './world';

/** How many tabs were loaded anew in all runs so far, and how many archives a later tab made for an earlier one. */
export const reloaded = { tabs: 0, archives: 0 };

const wrong = (what: string): never => {
  throw new Error(what);
};
const noted = (w: PageWorld): { id: ThreadId; last: string }[] => JSON.parse(w.gmail.doc.defaultView!.localStorage.getItem(`${OWED_KEY}:u0`) ?? '[]') as { id: ThreadId; last: string }[];
const face = (f: Facts) => ({ inbox: f.inbox, unread: f.unread, starred: f.starred, trash: !!f.trash, labels: [...f.labels].sort() });
const email = (address: string) => /^\w+\/[^p]/.test(address);

/** The tab, loaded anew: the settings are the same, and nobody has touched it yet. */
function anew(over: PageWorld, quirks: Quirks, seed: number, at: string): PageWorld {
  const { pageSize: page, grouping, split } = over.gmail;
  const w = pageWorld([], { over, owes: true, seed, quirks, page, grouping, split, screen: true, prefs: over.prefs, knowsKeys: true, at });
  w.runner.refresh();
  w.runner.search();
  return w;
}

/** For a run (`Profile.leaves`): when the tab goes, what happens until all is at rest again, and what has to be so then. */
export const reloads = (quirks: Quirks): NonNullable<Profile['leaves']> =>
  (stack: Stack, dice, say, last) => {
    let w = stack as PageWorld;
    const kept = w.core.commands.open().filter((c) => w.runner.keeps(c)).flatMap((c) => c.ids);
    // (An archive is kept back at a few steps in a hundred: most tabs go at one of those.)
    if (dice() > (kept.length ? 0.6 : 0.01) && !last) return false;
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
    const count = () => {
      for (const d of w.gmail.did.slice(counted)) {
        if (w.core.commands.get(d.cmd)?.mends) continue;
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
        w = anew(w, quirks, Math.floor(dice() * 1e6), at);
        tabs.push(w);
        counted = 0;
        reloaded.tabs++;
        // (The screen's own rules are for a tab that has read its mail: until then the panel says what the last tab knew of Home.)
        w.sched.advance(Math.floor(dice() * 8000));
        count();
      } while (dice() < 0.5);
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
