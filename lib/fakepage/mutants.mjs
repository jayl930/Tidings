/**
 * Do the engine's tests bite? This breaks the engine on purpose, one way
 * at a time, runs its tests against each breakage (the scenes in
 * lib/engine first, then random use against the page in lib/fakepage) and
 * says which ones went unnoticed. Every way listed here is a mistake the
 * engine's first drafts made, one the random test found, or one the old
 * structure had.
 *
 *   node lib/fakepage/mutants.mjs          all of them (several minutes)
 *   node lib/fakepage/mutants.mjs 3 12     only numbers 3 and 12
 *   TIDINGS_BOTH=1 node lib/fakepage/mutants.mjs   each against both, to see what random use alone finds
 *
 * The mechanics, and what to mind, are in lib/sim/mutate.mjs.
 */
import { mutate } from '../sim/mutate.mjs';

const SEEDS = process.env.TIDINGS_PAGE_SEEDS ?? '100';

/** [what goes wrong, file, [text, its replacement]...] */
const MUTANTS = [
  [
    "a list Gmail still has on show from somewhere else is taken for the inbox as soon as the address says inbox",
    'lib/engine/dom.ts',
    ["    if (page === null || first === undefined || pageOf(first) !== page) return { at: 'none' };", "    if (page === null) return { at: 'none' };"],
  ],
  [
    'the list on show is read as the page the address names now, not the one it came on show as',
    'lib/engine/gmailPort.ts',
    ["    const page = pageOf(this.born.get(view) ?? '');", '    const page = pageOf(this.env.hash());'],
  ],
  [
    'Gmail is not watched until its views are there: a view that comes and is left within a moment is taken for another',
    'lib/engine/gmailPort.ts',
    ['    const box = this.view()?.parentElement ?? (this.watched && !lost ? null : doc.body);', '    const box = this.view()?.parentElement ?? null;'],
  ],
  [
    "the view on show is looked for among the views being watched only: before they are known, nothing is found",
    'lib/engine/gmailPort.ts',
    ['    return mainView(this.env.doc);', '    return null;'],
  ],
  [
    "after Gmail's own Back was pressed on an email, the reading goes on until Gmail's list is in",
    'lib/engine/gmailPort.ts',
    ['      if (this.shown !== null && pageOf(this.env.hash()) !== null) this.leave();\n', ''],
  ],
  [
    'the reading is said to be over whenever Gmail is between two views, also with no email up',
    'lib/engine/gmailPort.ts',
    ['      if (this.shown !== null && pageOf(this.env.hash()) !== null) this.leave();', '      if (pageOf(this.env.hash()) !== null) this.leave();'],
  ],
  [
    'what Gmail draws while an email is being opened or closed is not read',
    'lib/engine/gmailPort.ts',
    ['    this.attach();\n    this.look();', "    this.attach();\n    if (this.job?.type !== 'open' && this.job?.type !== 'close') this.look();"],
  ],
  [
    'the list counts as fresh as soon as "Loading…" comes up, before the rows have changed',
    'lib/engine/gmailPort.ts',
    ['        if (!showsLoading(was)) return;\n        if (pressed) return end(false);', '        if (pressed) return end(false);\n        if (!showsLoading(was)) return;'],
  ],
  [
    'Refresh is pressed while Gmail is loading something, when it would be ignored',
    'lib/engine/gmailPort.ts',
    ["    let pressed = !showsLoading(notice.getAttribute('class'));", '    let pressed = true;'],
  ],
  [
    'a Refresh that Gmail never answered counts as done: old rows are told as fresh',
    'lib/engine/gmailPort.ts',
    ['        const late = job.fresh.late;', '        const late = false;'],
  ],
  [
    'the first page is not loaded afresh once the further pages are read: what changed meanwhile goes unseen',
    'lib/engine/gmailPort.ts',
    ["        if (w.at === 'list' && w.page === 1) return this.press(job, w.view, 'last');", "        if (w.at === 'list' && w.page === 1 && this.home) return this.last(job, w.view, this.home);"],
  ],
  [
    'pages that add up to Gmail\'s count are taken for the whole inbox though mail left a page already read',
    'lib/engine/gmailPort.ts',
    ['    const complete = !job.holes && still && all.length === p!.total;', '    const complete = !job.holes && all.length === p?.total;'],
  ],
  [
    'a page of the inbox that did not come is passed over, and the rest is told as the whole inbox',
    'lib/engine/gmailPort.ts',
    ['    if (!this.late) return;\n    job.holes = true;\n    this.toBack(job);', '    if (!this.late) return;\n    this.toBack(job);'],
  ],
  [
    'an inbox longer than is gone through is gone through a second time, which tells no more',
    'lib/engine/gmailPort.ts',
    ['          job.holes = job.capped = true;', '          job.capped = true;'],
  ],
  [
    'every row that is no longer on the first page is told as taken out of the inbox, also one that new mail pushed to the next page',
    'lib/engine/gmailPort.ts',
    ['    if (!at.has(r.id)) (whole || i < last ? gone : lost).push(r.id);', '    if (!at.has(r.id)) gone.push(r.id);'],
  ],
  [
    'a row Gmail made anew that says the same is not told: the mail it stands for may have left and come back',
    'lib/engine/gmailPort.ts',
    ['    if (i === undefined || now[i]!.el !== r.el || i < top) continue;', '    if (i === undefined || i < top) continue;'],
  ],
  [
    "Gmail's count moving with no row on the page changing does not have the inbox read again",
    'lib/engine/gmailPort.ts',
    ['    const differs = !!this.inbox && total !== null && total !== this.inbox.size;', '    const differs = false;'],
  ],
  [
    "the inbox is read again the moment Gmail's count and its rows differ, though they only move a moment apart",
    'lib/engine/gmailPort.ts',
    ['    if (this.doubted) {\n      this.doubted = false;', '    if (this.doubted || differs) {\n      this.doubted = false;'],
  ],
  [
    'a read that cannot come out whole is made again for ever',
    'lib/engine/gmailPort.ts',
    ['    if (this.tries >= MAX_RETRIES) return;\n', ''],
  ],
  [
    'a read that could not tell the whole inbox is never made again by itself',
    'lib/engine/gmailPort.ts',
    ['    } else if (!job.capped) this.retryLater();', '    }'],
  ],
  [
    'Gmail is taken out of what the user went to (the settings, another list) to read the inbox',
    'lib/engine/gmailPort.ts',
    ["    if (w.at === 'away') {\n      // Gmail shows something else, and is left there: the read goes on when the inbox is back.", "    if (w.at === 'away' && this.broken) {\n      // Gmail shows something else, and is left there: the read goes on when the inbox is back."],
  ],
  [
    'the inbox is read again after a read that waited for Gmail to come back to it',
    'lib/engine/gmailPort.ts',
    ['    this.redo = this.want = this.away = false;', '    this.redo = this.want = false;'],
  ],
  [
    'what happened to the inbox while Gmail was somewhere else is not caught up with',
    'lib/engine/gmailPort.ts',
    ['      // Whatever happened to the inbox meanwhile was not seen.\n      this.redo = true;', '      // Whatever happened to the inbox meanwhile was not seen.'],
  ],
  [
    'Gmail not being as this code knows it is said for good, also once it reads again',
    'lib/engine/gmailPort.ts',
    ['          this.home.stamp = job.stamp;\n          this.broken = this.blocked = false;', '          this.home.stamp = job.stamp;'],
  ],
  [
    "an email is opened by its row's short id: Gmail writes its own over it as a new step, and the browser's Back opens the email again",
    'lib/engine/gmailPort.ts',
    ["      const to = 'inbox/' + (longId(job.id) ?? row.legacy);", "      const to = 'inbox/' + row.legacy;"],
  ],
  [
    "every email opened adds a step to the tab's history",
    'lib/engine/gmailPort.ts',
    ["      return this.env.go(to, w.at !== 'reader' && !this.env.mine());", '      return this.env.go(to, true);'],
  ],
  [
    "an email is opened over the step the list was on: the browser's Back leaves Gmail",
    'lib/engine/gmailPort.ts',
    ["      return this.env.go(to, w.at !== 'reader' && !this.env.mine());", '      return this.env.go(to, false);'],
  ],
  [
    "closing an email adds a step to the tab's history",
    'lib/engine/gmailPort.ts',
    ["      // The list is written over the step Gmail is on: the tab's history is as long as it was.\n      return this.env.go('inbox');", "      // The list is written over the step Gmail is on: the tab's history is as long as it was.\n      return this.env.go('inbox', true);"],
  ],
  [
    'the email on show is taken for the one asked for without looking which it is',
    'lib/engine/gmailPort.ts',
    ["    if (w.at === 'reader' && w.id === job.id) return this.answerOpen(w, job.sent);", "    if (w.at === 'reader') return this.answerOpen(w, job.sent);"],
  ],
  [
    'an email that does not come up is waited for without end',
    'lib/engine/gmailPort.ts',
    ['      this.limit(OPEN_MS);\n', ''],
  ],
  [
    "the user's Back while an email is coming up is not taken as the end of reading: the email opens again",
    'lib/engine/gmailPort.ts',
    ["      this.say({ type: 'left' });\n      return this.answerOpen(w, true);", '      return this.answerOpen(w, true);'],
  ],
  [
    "the user's Back while another email is asked for ends the reading only once Gmail's list is in: an asking that runs out before that has the email asked for again",
    'lib/engine/gmailPort.ts',
    ["    if (pageOf(this.env.hash()) !== null) {\n      // Someone sent Gmail back", "    if (w.at === 'list' && pageOf(this.env.hash()) !== null) {\n      // Someone sent Gmail back"],
  ],
  [
    "the user leaving Gmail's reader by Gmail's own controls is not told",
    'lib/engine/gmailPort.ts',
    ["    this.want = true;\n    this.say({ type: 'left' });", '    this.want = true;'],
  ],
  [
    'a close is answered before Gmail has left the reader',
    'lib/engine/gmailPort.ts',
    ['    if (this.late) this.answerOpen(w, true);\n  }\n\n  // ---- reading the inbox ----', '    this.answerOpen(w, true);\n  }\n\n  // ---- reading the inbox ----'],
  ],
  [
    'the list is not brought up to date once the reader is left: its kept rows are behind',
    'lib/engine/gmailPort.ts',
    ['    // Back on the list, sooner or later: its kept rows will be behind.\n    if (moved) this.want = true;', '    // Back on the list, sooner or later: its kept rows will be behind.'],
  ],
  [
    'the Refresh the engine pressed by itself is dropped when an email is asked for meanwhile',
    'lib/engine/gmailPort.ts',
    ['      job.sent = true;\n      this.limit(OPEN_MS);', '      job.sent = true;\n      this.load?.fresh.stop();\n      this.load = null;\n      this.limit(OPEN_MS);'],
  ],
  [
    'rows loaded by the engine itself are told with the stamp of the load before',
    'lib/engine/gmailPort.ts',
    ['    this.home.stamp = stamp;\n    this.broken = this.blocked = false;\n    this.say({ type: \'rows\', list: INBOX, stamp, rows: facts(this.home.rows), complete: this.home.whole, asked: false });', '    this.broken = this.blocked = false;\n    this.say({ type: \'rows\', list: INBOX, stamp: this.home.stamp, rows: facts(this.home.rows), complete: this.home.whole, asked: false });'],
  ],
  [
    'a request is answered from inside the call that made it',
    'lib/engine/gmailPort.ts',
    ['    // Never answered from inside the call itself.\n    if (this.settling) this.again = true;\n    else this.later();', '    // Never answered from inside the call itself.\n    if (this.settling) this.again = true;\n    else this.settle();'],
  ],
  [
    'a read that found no Refresh to press (rows were ticked) is only made again after a while, not when Refresh is there again',
    'lib/engine/gmailPort.ts',
    ['    this.broken = this.blocked = true;', '    this.broken = true;'],
  ],
  [
    'a Refresh that is wanted while it cannot be pressed is forgotten',
    'lib/engine/gmailPort.ts',
    ['    if (!fresh) return;\n    this.want = false;', '    this.want = false;\n    if (!fresh) return;'],
  ],
  [
    'when whoever listens fails on something said, the rest of what there was to say is left unsaid',
    'lib/engine/gmailPort.ts',
    ['      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.out.length;', '      const waits = (this.job && !this.asleep) || this.load || !this.watched;'],
  ],
  [
    'what was left to say when the engine was stopped is said when it is started again',
    'lib/engine/gmailPort.ts',
    ['    this.job = null;\n    this.out.length = 0;', '    this.job = null;'],
  ],
  [
    'a read that waits for the user to come back to the inbox looks at Gmail ten times a second for as long as that takes',
    'lib/engine/gmailPort.ts',
    ['      this.asleep = true;\n', ''],
  ],
  [
    "a label Gmail writes for its own folder is taken for the user's",
    'lib/engine/dom.ts',
    ['    if (!name || system.has(name) || labels.includes(name)) continue;', '    if (!name || labels.includes(name)) continue;'],
  ],
  [
    'a conversation that stands twice in a list is read twice',
    'lib/engine/dom.ts',
    ['    if (!row || seen.has(row.id)) continue;', '    if (!row) continue;'],
  ],
  [
    'the address of an email is worked out wrongly for ids whose length does not fill whole digits',
    'lib/engine/token.ts',
    ['  n <<= BigInt((6 - (bits % 6)) % 6);\n', ''],
  ],
  [
    "Gmail's buttons are clicked, which they do not take",
    'lib/engine/press.ts',
    ["['mousedown', 'mouseup']", "['click']"],
  ],
];

mutate(
  MUTANTS,
  [
    ['lib/engine', {}],
    ['lib/fakepage', { TIDINGS_PAGE_SEEDS: SEEDS }],
  ],
  !!process.env.TIDINGS_BOTH,
);
