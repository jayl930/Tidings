/**
 * Do the engine's tests bite? This breaks the engine on purpose, one way
 * at a time, runs its tests against each breakage (the scenes in
 * lib/engine first, then random use against the page in lib/fakepage) and
 * says which ones went unnoticed. Every way listed here is a mistake the
 * engine's first drafts made, one the random test found, or one an earlier
 * version had.
 *
 *   node lib/fakepage/mutants.mjs          all of them (several minutes)
 *   node lib/fakepage/mutants.mjs 3 12     only numbers 3 and 12
 *   TIDINGS_BOTH=1 node lib/fakepage/mutants.mjs   each against both, to see what random use alone finds
 *
 * The mechanics, and what to mind, are in lib/sim/mutate.mjs.
 */
import { mutate } from '../sim/mutate.mjs';

// (One seed is three runs of several seconds each.)
const SEEDS = process.env.TIDINGS_PAGE_SEEDS ?? '12';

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
    'lib/engine/refresh.ts',
    ['      if (!showsLoading(was)) return;\n      if (pressed) return end(false);', '      if (pressed) return end(false);\n      if (!showsLoading(was)) return;'],
  ],
  [
    'Refresh is pressed while Gmail is loading something, when it would be ignored',
    'lib/engine/refresh.ts',
    ["  let pressed = !showsLoading(notice.getAttribute('class'));", '  let pressed = true;'],
  ],
  [
    'a Refresh that Gmail never answered counts as done: old rows are told as fresh',
    'lib/engine/scan.ts',
    ['        const { late, left, at } = job.fresh;', '        const { left, at } = job.fresh;\n        const late = false;'],
  ],
  [
    'the first page is not loaded afresh once the further pages are read: what changed meanwhile goes unseen',
    'lib/engine/scan.ts',
    ["        if (w.at === 'list' && w.page === 1) return this.spares(job) ? undefined : this.press(job, w.view, 'last');", "        if (w.at === 'list' && w.page === 1 && home) return this.last(job, w.view, home);"],
  ],
  [
    'pages that add up to Gmail\'s count are taken for the whole inbox though mail left a page already read',
    'lib/engine/scan.ts',
    ['    const complete = !job.holes && still && all.length === p!.total;', '    const complete = !job.holes && all.length === p?.total;'],
  ],
  [
    'a page of the inbox that did not come is passed over, and the rest is told as the whole inbox',
    'lib/engine/scan.ts',
    ['    job.holes = true;\n    this.toBack(job);', '    this.toBack(job);'],
  ],
  [
    'an inbox longer than is gone through is gone through a second time, which tells no more',
    'lib/engine/scan.ts',
    ['          job.holes = job.capped = true;', '          job.capped = true;'],
  ],
  [
    'every row that is no longer on the first page is told as taken out of the inbox, also one that new mail pushed to the next page',
    'lib/engine/inbox.ts',
    ['    if (!at.has(r.id)) (i < last ? gone : lost).push(r.id);', '    if (!at.has(r.id)) gone.push(r.id);'],
  ],
  [
    'a row Gmail made anew that says the same is not told: the mail it stands for may have left and come back',
    'lib/engine/inbox.ts',
    ['    if (i === undefined || now[i]!.el !== r.el || i < top) continue;', '    if (i === undefined || i < top) continue;'],
  ],
  [
    "Gmail's count moving with no row on the page changing does not have the inbox read again",
    'lib/engine/inbox.ts',
    ['    const differs = this.sure && total !== null && total !== this.all!.size;', '    const differs = false;'],
  ],
  [
    "the inbox is read again the moment Gmail's count and its rows differ, though they only move a moment apart",
    'lib/engine/inbox.ts',
    ['    if (this.doubted) {\n      this.doubted = false;', '    if (this.doubted || differs) {\n      this.doubted = false;'],
  ],
  [
    'a read that cannot come out whole is made again every few seconds for ever',
    'lib/engine/scan.ts',
    ['RETRY_MS * 2 ** this.tries++', '(this.tries++, RETRY_MS)'],
  ],
  [
    'a read that could not tell the whole inbox is never made again by itself',
    'lib/engine/scan.ts',
    ['    else if (!job.capped) this.retryLater();\n', ''],
  ],
  [
    'Gmail is taken out of what the user went to (the settings, another list) to read the inbox',
    'lib/engine/scan.ts',
    ["    if (w.at === 'away') {\n      // Gmail shows something else, and is left there: the read goes on when the inbox is back.", "    if (w.at === 'away' && this.loop.late()) {\n      // Gmail shows something else, and is left there: the read goes on when the inbox is back."],
  ],
  [
    'the inbox is read again after a read that waited for Gmail to come back to it',
    'lib/engine/gmailPort.ts',
    ['        this.redo = this.want = this.away = false;', '        this.redo = this.want = false;'],
  ],
  [
    'what happened to the inbox while Gmail was somewhere else is not caught up with',
    'lib/engine/gmailPort.ts',
    ['      if (this.whole.returned()) this.want = true;\n      else this.redo = true;\n', ''],
  ],
  [
    'Gmail not being as this code knows it is said for good, also once it reads again',
    'lib/engine/scan.ts',
    ['          this.inbox.loaded(job.stamp, at);\n          this.loop.sound();', '          this.inbox.loaded(job.stamp, at);'],
  ],
  [
    "an email is opened by its row's short id: Gmail writes its own over it as a new step, and the browser's Back opens the email again",
    'lib/engine/gmailPort.ts',
    ['      const id = nameOf(job.id, this.inbox);', '      const id = this.inbox.row(job.id)?.legacy;'],
  ],
  ["every email opened adds a step to the tab's history", 'lib/engine/gmailPort.ts', ["      return this.env.go('us', to, !between && !this.env.mine());", "      return this.env.go('us', to, true);"]],
  ["an email is opened over the step the list was on: the browser's Back leaves Gmail", 'lib/engine/gmailPort.ts', ["      return this.env.go('us', to, !between && !this.env.mine());", "      return this.env.go('us', to, false);"]],
  ["closing an email adds a step to the tab's history", 'lib/engine/gmailPort.ts', ["      // The list is written over the step Gmail is on: the tab's history is as long as it was.\n      return this.env.go('us', 'inbox');", "      // The list is written over the step Gmail is on: the tab's history is as long as it was.\n      return this.env.go('us', 'inbox', true);"]],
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
    ["      if (!job.unknown) this.say({ type: 'left' });\n      return this.answerOpen(w, true);", '      return this.answerOpen(w, true);'],
  ],
  [
    "the user's Back while another email is asked for ends the reading only once Gmail's list is in: an asking that runs out before that has the email asked for again",
    'lib/engine/gmailPort.ts',
    ["    if (pageOf(this.env.hash()) !== null) {\n      // Someone sent Gmail back", "    if (w.at === 'list' && pageOf(this.env.hash()) !== null) {\n      // Someone sent Gmail back"],
  ],
  [
    "the user leaving Gmail's reader by Gmail's own controls is not told",
    'lib/engine/gmailPort.ts',
    ["    else this.say({ type: 'left' });\n", ''],
  ],
  [
    'a close is answered before Gmail has left the reader',
    'lib/engine/gmailPort.ts',
    ['    if (this.late) this.answerOpen(w, true);', '    this.answerOpen(w, true);'],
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
    ['    this.inbox.loaded(stamp, fresh.at);', '    this.inbox.loaded(home.stamp, fresh.at);'],
    ['list: INBOX, stamp, rows: facts(home.rows), complete: home.whole', 'list: INBOX, stamp: home.stamp, rows: facts(home.rows), complete: home.whole'],
  ],
  [
    'a request is answered from inside the call that made it',
    'lib/engine/gmailPort.ts',
    ['    // Never answered from inside the call itself.\n    if (this.settling) this.again = true;\n    else this.later();', '    // Never answered from inside the call itself.\n    if (this.settling) this.again = true;\n    else this.settle();'],
  ],
  [
    'a read that found no Refresh to press (rows were ticked) is only made again after a while, not when Refresh is there again',
    'lib/engine/scan.ts',
    ['    this.loop.broken(true);', '    this.loop.broken(false);'],
  ],
  [
    'a Refresh that is wanted while it cannot be pressed is forgotten',
    'lib/engine/gmailPort.ts',
    ['    if (!fresh) return false;\n    this.want = false;', '    this.want = false;\n    if (!fresh) return false;'],
  ],
  [
    'when whoever listens fails on something said, the rest of what there was to say is left unsaid',
    'lib/engine/gmailPort.ts',
    ['      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.out.length || this.answers.pending()', '      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.answers.pending()'],
  ],
  [
    'what was left to say when the engine was stopped is said when it is started again',
    'lib/engine/gmailPort.ts',
    ['    this.job = null;\n    this.out.length = 0;', '    this.job = null;'],
  ],
  [
    'a read that waits for the user to come back to the inbox looks at Gmail ten times a second for as long as that takes',
    'lib/engine/scan.ts',
    ['      // Gmail shows something else, and is left there: the read goes on when the inbox is back.\n      if (this.loop.late() || !this.loop.limited()) this.loop.limit(START_MS);\n      this.loop.sleep();\n', '      // Gmail shows something else, and is left there: the read goes on when the inbox is back.\n      if (this.loop.late() || !this.loop.limited()) this.loop.limit(START_MS);\n'],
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
  // ---- changing mail ----
  [
    'a change that waits for the user to come back to the inbox looks at Gmail ten times a second for as long as that takes',
    'lib/engine/act/act.ts',
    ['    // Gmail shows something else, and is left there: it is told when the inbox is back.\n    if (loop.late() || !loop.limited()) loop.limit(START_MS);\n    loop.sleep();\n', '    // Gmail shows something else, and is left there: it is told when the inbox is back.\n    if (loop.late() || !loop.limited()) loop.limit(START_MS);\n'],
  ],
  [
    "several conversations are told Gmail with the button of the first one's row",
    'lib/engine/act/act.ts',
    ['  const several = job.ids.length > 1;', '  const several = false;'],
  ],
  [
    "a change to a row is made to whichever email is up in Gmail's reader",
    'lib/engine/act/act.ts',
    ["const other = w.at === 'reader' && (several || w.id !== id || !there);", "const other = w.at === 'reader' && !there;"],
  ],
  [
    "Gmail's reader being left for its list, for a change to a row, is not said",
    'lib/engine/act/act.ts',
    ['      loop.freshen();\n      loop.moved(null);', '      loop.freshen();'],
  ],
  [
    "the row's Delete button is taken for its Archive",
    'lib/engine/dom.ts',
    ["{ archive: 'brq', trash: 'bru', read: 'brr', unread: 'SHFPQe' }", "{ archive: 'bru', trash: 'bru', read: 'brr', unread: 'SHFPQe' }"],
  ],
  [
    "the row's buttons for read and unread are taken for each other",
    'lib/engine/dom.ts',
    ["{ archive: 'brq', trash: 'bru', read: 'brr', unread: 'SHFPQe' }", "{ archive: 'brq', trash: 'bru', read: 'SHFPQe', unread: 'brr' }"],
  ],
  [
    "the reader's Delete is taken for its Archive",
    'lib/engine/dom.ts',
    ["{ archive: '7', trash: '10', unread: '2', inbox", "{ archive: '10', trash: '10', unread: '2', inbox"],
  ],
  [
    "the buttons on Gmail's rows are pressed like its toolbar's, which they do not take",
    'lib/engine/act/row.ts',
    ['    tap(b);\n', '    press(b);\n'],
    ["import { tap } from '../press';", "import { press } from '../press';"],
  ],
  [
    "the buttons of the reader's toolbar are clicked, which they do not take",
    'lib/engine/act/reader.ts',
    ['    press(b);\n', '    tap(b);\n'],
    ["import { press } from '../press';", "import { tap } from '../press';"],
  ],
  [
    "Gmail's Undo is pressed like a toolbar button, which it does not take",
    'lib/engine/act/undo.ts',
    ['  tap(o.link);', '  press(o.link);'],
    ["import { tap } from '../press';", "import { press } from '../press';"],
  ],
  [
    'a change Gmail never showed is waited for without end',
    'lib/engine/answers.ts',
    ["      if (!t.said) this.loop.say({ type: 'silent', cmd, ...(t.half ? { half: true } : {}) });\n", ''],
  ],
  [
    'a change Gmail did show is told as unanswered all the same when its time is up',
    'lib/engine/answers.ts',
    ["      if (!t.said) this.loop.say({ type: 'silent', cmd, ...(t.half ? { half: true } : {}) });", "      this.loop.say({ type: 'silent', cmd });"],
  ],
  [
    "Gmail's notice is not looked for: nothing tells when it comes",
    'lib/engine/gmailPort.ts',
    [' || this.answers.pending() || this.answers.isParting() || ((this.want || this.redo) && this.answers.offered())', ' || this.answers.isParting() || ((this.want || this.redo) && this.answers.offered())'],
  ],
  [
    'a row that left the end of its page counts as taken out for the change that was told, though mail coming in may have pushed it off',
    'lib/engine/inbox.ts',
    ['    this.count(view, scanning);\n    return { news, gone };', '    this.count(view, scanning);\n    return { news, gone: [...gone, ...d.lost] };'],
  ],
  [
    "rows that left the end of a page are told as taken out of the inbox whenever Gmail's count has stood, also on a page of several",
    'lib/engine/inbox.ts',
    ['    const gone = this.left(view, rows, whole, {', '    const gone = this.left(view, rows, true, {'],
  ],
  [
    "rows that left the end of a page that looks like the whole inbox are told as taken out at once: Gmail's count may not have caught up with its rows",
    'lib/engine/inbox.ts',
    ['    if (!this.stood.due) return d.gone;\n', ''],
  ],
  [
    'rows that left the end of the page are never told as taken out, also when the page holds the whole inbox',
    'lib/engine/inbox.ts',
    ['    const gone = [...new Set([...d.gone, ...this.unsure])];', '    const gone = d.gone;'],
  ],
  [
    'a row that still stands as it stood when Gmail was told to take its conversation out is told as news when it changes',
    'lib/engine/inbox.ts',
    ['(drawn.includes(r) && !this.behind.has(r.id))', 'drawn.includes(r)'],
  ],
  [
    "a row Gmail was told to take out with its own button is believed as before",
    'lib/engine/act/row.ts',
    ['    if (change.leaves) inbox.takenOut([row]);\n', ''],
  ],
  [
    "the row of the email archived in Gmail's reader is believed as before",
    'lib/engine/act/reader.ts',
    ['    if (change.leaves) inbox.takenOutUnseen(id);\n', ''],
  ],
  [
    'a row Gmail drew anew for a conversation it was told to take out is not believed either',
    'lib/engine/inbox.ts',
    ['      else this.behind.delete(id);\n', ''],
  ],
  [
    'a row Gmail did not take out is not believed again once the engine has loaded the list afresh',
    'lib/engine/gmailPort.ts',
    ['    this.inbox.loaded(stamp, fresh.at);', '    Object.assign(home, { stamp });'],
  ],
  [
    'a row Gmail did not take out is not believed again once the inbox was read afresh',
    'lib/engine/scan.ts',
    ['          this.inbox.loaded(job.stamp, at);', '          Object.assign(home, { stamp: job.stamp });'],
  ],
  [
    'a change is told while an earlier one still waits for its notice: whose the Undo is that comes then, there is no telling',
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return job.hurried ? wait() : loop.track(w);\n', ''],
  ],
  [
    'a change waits for an earlier notice that will never come: the earlier change still counts as told once its time is up',
    'lib/engine/answers.ts',
    ['      this.told = this.told.filter((x) => x !== t);\n      if (!undone', '      if (!undone'],
  ],
  [
    "a change waits for the earlier one's notice only where it is made to a row, not with the reader's toolbar",
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return job.hurried ? wait() : loop.track(w);', "  if (answers.unheard() && w.at !== 'reader') return loop.track(w);"],
  ],
  [
    "while a change waits for its turn, nothing is told of where the user takes Gmail: an email left with Gmail's own Back stays up on our screen",
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return job.hurried ? wait() : loop.track(w);', '  if (answers.unheard()) return;'],
  ],
  [
    'a change waits for a notice with an Undo after an Undo was pressed too, though none can come',
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return job.hurried ? wait() : loop.track(w);', '  if ((answers as any).pending()) return loop.track(w);'],
  ],
  [
    "an Undo that comes on offer is taken for the one of an Undo that was pressed, not for the change that waits for it",
    'lib/engine/answers.ts',
    ['    return this.told.filter((t) => !t.undone && !t.shows.quiet && !t.passed);', '    return this.told.slice(0, 1);'],
  ],
  [
    "Gmail's Undo that was on offer is still pressed after Gmail was told something else",
    'lib/engine/answers.ts',
    ["    // Gmail's Undo is for the last thing it was told: the offer that was known is no longer one to press.\n    this.gone();\n", ''],
  ],
  [
    "Gmail's Undo is pressed after its notice has gone",
    'lib/engine/answers.ts',
    ['    if (this.offer && this.offer.link !== link) this.gone();\n', ''],
  ],
  [
    "Gmail's Undo is pressed for another command than the one its offer came for",
    'lib/engine/act/undo.ts',
    ['  if (!o || o.cmd !== job.of) {', '  if (!o) {'],
  ],
  [
    "Gmail's Undo asked for before its notice is up is refused at once: z pressed within a moment of the change never gets Gmail's Undo",
    'lib/engine/act/undo.ts',
    ['    if (answers.expects(job.of) && !(job.due !== undefined && loop.env.now() >= job.due)) return loop.track(w);\n', ''],
  ],
  [
    "Gmail's Undo is waited for although no notice can come for that change any more",
    'lib/engine/act/undo.ts',
    ['    if (answers.expects(job.of) && !(job.due !== undefined && loop.env.now() >= job.due)) return loop.track(w);', '    if ((answers as any).pending() || !o) return loop.track(w);'],
  ],
  [
    "while Gmail's Undo is waited for, nothing is told of where the user takes Gmail: an email left with Gmail's own Back stays up on our screen",
    'lib/engine/act/undo.ts',
    ['    if (answers.expects(job.of) && !(job.due !== undefined && loop.env.now() >= job.due)) return loop.track(w);', '    if (answers.expects(job.of)) return;'],
  ],
  [
    "Gmail's Undo counts as on offer while its notice is out of sight",
    'lib/engine/dom.ts',
    ["  return link && link.closest(`div.b8.UC:not([${OUR_NOTICE}])`)?.classList.contains('bAp') ? link : null;", '  return link;'],
  ],
  [
    "Gmail's notice counts as on show while it is out of sight",
    'lib/engine/dom.ts',
    ['div.b8.UC.bAp:not([${OUR_NOTICE}])', 'div.b8.UC:not([${OUR_NOTICE}])'],
  ],
  [
    "Gmail's notice having gone counts as Gmail saying that it took its Undo",
    'lib/engine/answers.ts',
    ['if (last && !link && notice(doc)) last.taken', 'if (last && !link) last.taken'],
  ],
  [
    "a conversation brought back with Gmail's Undo is told as gone when its row is missing from a list that is behind",
    'lib/engine/inbox.ts',
    ['      this.unsure.delete(id);\n', ''],
  ],
  [
    "the engine's own Refresh is pressed while Gmail has yet to answer a change: its notice, and its Undo, never come",
    'lib/engine/gmailPort.ts',
    ['    if (this.answers.pending() || this.answers.offered()) return;', '    if (this.answers.offered()) return;'],
  ],
  [
    "the engine's own Refresh is pressed while Gmail's Undo is on offer: the offer is gone",
    'lib/engine/gmailPort.ts',
    ['    if (this.answers.pending() || this.answers.offered()) return;', '    if (this.answers.pending()) return;'],
  ],
  [
    'Gmail is not waited for to leave its reader after a change to the email in it: that it left is taken for the user ending the reading',
    'lib/engine/answers.ts',
    ['    if (!left && !p.late) return true;', '    if (!left && !p.late) return false;'],
  ],
  [
    'Gmail is waited for to leave its reader without end',
    'lib/engine/answers.ts',
    ['        p.late = true;\n', ''],
  ],
  [
    "Gmail's reader being left for somewhere else altogether is taken for Gmail showing that it took the press",
    'lib/engine/answers.ts',
    ["    if (w.at === 'list' && !p.led", '    if (!p.led'],
  ],
  [
    "Gmail leaving its reader by itself is not taken for the change having been made: with no notice and no row to tell, it goes unanswered",
    'lib/engine/answers.ts',
    ["    if (w.at === 'list' && !p.led && this.loop.env.now() - p.told.at <= ITSELF_MS) this.took(p.told);\n", ''],
  ],
  [
    'marking the email in the reader unread is not known to make Gmail leave it',
    'lib/engine/act/changes.ts',
    ["reader: byToolbar('unread'), parts: true,", "reader: byToolbar('unread'), parts: false,"],
  ],
  [
    'the rows of mail that left the inbox are let go at the next whole read: one that is brought back has no row to show',
    'lib/engine/inbox.ts',
    ['      if (this.attic.size <= KEPT_LEFT) break;\n', ''],
  ],
  [
    'the rows of mail that left the inbox are kept for good',
    'lib/engine/inbox.ts',
    ['      if (this.attic.size <= KEPT_LEFT) break;', '      break;'],
  ],
  // ---- changing several conversations at once ----
  [
    'several conversations are changed though one of them is not a row of the page: the others alone',
    'lib/engine/act/several.ts',
    ['    if (rows.length !== wanted.size || rows.some(', '    if (rows.some('],
  ],
  [
    'several conversations are marked though one of the rows says so already: Gmail\'s Undo would then change that one too',
    'lib/engine/act/several.ts',
    [' || rows.some((r) => !rowButton(r.el, button))) return', ') return'],
  ],
  [
    'rows that were ticked before are changed along with the ones asked for',
    'lib/engine/act/ticks.ts',
    ['[...strays(mine), ...rows.filter(', '[...rows.filter('],
    [' && !strays(new Set(now.map((r) => r.el))).length;', ';'],
  ],
  [
    'the button is pressed with a stray tick still standing: Gmail did not take the click on it',
    'lib/engine/act/ticks.ts',
    [' && !strays(new Set(now.map((r) => r.el))).length;', ';'],
  ],
  [
    'the button is pressed without a look at whether every row asked for is ticked',
    'lib/engine/act/ticks.ts',
    [' && now.every((r) => isTicked(r.el)) && !strays', ' && !strays'],
  ],
  [
    'ticks that cannot be made right are tried without end',
    'lib/engine/act/several.ts',
    ['      if (loop.late()) loop.over(refused(job));\n      return;\n    }\n    press(b);', '      return;\n    }\n    press(b);'],
  ],
  [
    "the list's toolbar button is clicked, which it does not take",
    'lib/engine/act/several.ts',
    ['    press(b);\n', '    tap(b);\n'],
    ["import { press } from '../press';", "import { tap } from '../press';"],
  ],
  [
    "the list's toolbar button is taken for there while its group is hidden",
    'lib/engine/dom.ts',
    ["(b) => inSight(b, view));\n  if (found.length > 1)", "(b) => b.style.display !== 'none');\n  if (found.length > 1)"],
  ],
  [
    "the list's toolbar button is taken for there while it is hidden itself, in a group that is on show: the one for the rows ticked before",
    "lib/engine/dom.ts",
    ["(b) => inSight(b, view));\n  if (found.length > 1)", "(b) => b.closest<HTMLElement>('.G-Ni')?.style.display !== 'none');\n  if (found.length > 1)"],
  ],
  [
    "rows are ticked in the list Gmail keeps while its reader is up",
    "lib/engine/act/act.ts",
    ["  if (w.at === 'reader') {\n", "  if (w.at === 'reader' && several && (tools.inbox as any).home) return change.several!(job, (tools.inbox as any).home.view, change, tools);\n  if (w.at === 'reader') {\n"],
  ],
  [
    "the button of a row is pressed in the list Gmail keeps while its reader is up with another email",
    "lib/engine/act/act.ts",
    ['    if (other || !there) {\n', '    const kept = several || w.id === id ? undefined : (tools.inbox as any).home?.rows.find((r: any) => r.id === id);\n    if (kept) return change.row!(job, (tools.inbox as any).home.view, change, tools);\n    if (other || !there) {\n'],
  ],
  [
    "the list's toolbar buttons for read and unread are taken for each other",
    'lib/engine/dom.ts',
    ["{ archive: '7', trash: '10', read: '1', unread: '2', inbox: '8' }", "{ archive: '7', trash: '10', read: '2', unread: '1', inbox: '8' }"],
  ],
  [
    'rows Gmail was told to take out all at once are believed as before',
    'lib/engine/act/several.ts',
    ['    if (change.leaves) inbox.takenOut(now);\n', ''],
  ],
  [
    'a change to several counts as made as soon as Gmail has shown it of one of them',
    'lib/engine/answers.ts',
    ['return t.ids.every((id) => t.seen.has(id))', 'return t.ids.some((id) => t.seen.has(id))'],
  ],
  [
    "the ticks are left in Gmail's list after the change",
    'lib/engine/gmailPort.ts',
    ["    this.ticks.tidy(this.gmails.there() ?? w, this.view(), this.labels.holds ?? this.gmails.holds ?? (this.job?.type === 'act' ? this.job : null));\n", ''],
  ],
  [
    'the ticks are taken off before Gmail has shown that it made the change',
    'lib/engine/act/ticks.ts',
    ['(job?.ticking || this.answers.ticked())) return;', 'job?.ticking) return;'],
  ],
  [
    'the ticks stand while the list is being left: the user finds them there',
    'lib/engine/act/ticks.ts',
    ["    if (w.at === 'list' && (job?.ticking || this.answers.ticked())) return;", '    if (job?.ticking || this.answers.ticked()) return;'],
  ],
  [
    "a row Gmail's Undo brings back ticked stays ticked",
    'lib/engine/act/ticks.ts',
    ['      else if (!this.inbox.isBehind(r.id) && !this.answers.pending(r.id)) this.owed.delete(r.id);', '      else this.owed.delete(r.id);'],
    ['    for (const id of list) this.owed.add(id);', '    for (const id of list) this.owed.delete(id);'],
  ],
  [
    'the inbox is read while the ticks of a change still stand: there is no Refresh, and Gmail counts as broken',
    'lib/engine/scan.ts',
    ["    if (w.at === 'list' && !this.loop.late() && this.ticks.leaving()) return;\n", ''],
  ],
  [
    'the ticks are left standing when the engine is stopped',
    'lib/engine/act/ticks.ts',
    ['if (this.owed.has(r.id)) this.untick(r.el);\n    }', 'if (this.owed.has(r.id)) continue;\n    }'],
  ],
  [
    'a tick Gmail does not take off is clicked for ever',
    'lib/engine/act/ticks.ts',
    ['    return this.unticks > 0 && this.unticks < UNTICK_LOOKS;', '    return this.unticks > 0;'],
  ],
  [
    'a change to several does not wait for its turn: rows are ticked, and the button pressed, while the notice of the change before is still to come',
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return job.hurried ? wait() : loop.track(w);', '  if (answers.unheard() && job.ids.length === 1) return loop.track(w);'],
  ],
  [
    'the change after one to several does not wait for the notice of that one',
    'lib/engine/answers.ts',
    ['    return this.told.filter((t) => !t.undone && !t.shows.quiet && !t.passed);', '    return this.told.filter((t) => !t.undone && !t.shows.quiet && !t.passed && t.ids.length === 1);'],
  ],
  [
    'the ticks of a change stay on for as long as the next one waits for its turn',
    'lib/engine/act/ticks.ts',
    ['(job?.ticking || this.answers.ticked())) return;', '(job || this.answers.ticked())) return;'],
  ],
  [
    "a row's own button is pressed while ticks of the change before still stand: those rows may go along",
    'lib/engine/act/row.ts',
    ['    if (ticks.standing(view)) {', '    if (false) {'],
  ],
  [
    'a change to one row waits without end for ticks Gmail does not take off',
    'lib/engine/act/row.ts',
    ['      if (ticks.stuck()) loop.over(refused(job));\n', ''],
  ],
  [
    "Gmail's answer to an Undo is taken for the answer to an earlier one as well, whose press it did not take",
    'lib/engine/answers.ts',
    ['if (last && !link && notice(doc)) last.taken ??= now;', 'if (!link && notice(doc)) for (const t of this.told) if (t.undone) t.taken ??= now;'],
  ],
  [
    'the stand-in page: a ticked row that is drawn anew, as its email was read, no longer shows its tick, and is changed along unseen',
    'lib/fakepage/page.ts',
    ['    // A row drawn anew is still ticked, and shows it.\n    for (const id of v.ticked) this.mark(v, id);\n', ''],
  ],
  [
    "our own notice is read as Gmail's: it counts as Gmail's answer to an Undo",
    'lib/engine/dom.ts',
    ['div.b8.UC.bAp:not([${OUR_NOTICE}])', 'div.b8.UC.bAp'],
  ],
  [
    'our own notice can be an offer of Undo',
    'lib/engine/dom.ts',
    ['link.closest(`div.b8.UC:not([${OUR_NOTICE}])`)', "link.closest('div.b8.UC')"],
  ],
  [
    "with our notice up Gmail's own is not looked for: ours stays in front of a later one",
    'lib/engine/gmailPort.ts',
    ['(waits || this.ownNotice)', 'waits'],
  ],
  [
    "a notice of Gmail's that takes the place of another in the same words is not seen to come",
    'lib/engine/notice.ts',
    ['(now.el !== was?.el || now.words !== was.words)', 'now.words !== was?.words'],
  ],
  [
    "a notice of Gmail's is told as new at every look: ours goes at once",
    'lib/engine/gmailPort.ts',
    ['    if (isNewNotice(was, this.noticed) && !this.hush.on) this.onNotice?.();', '    if (this.noticed && !this.hush.on) this.onNotice?.();'],
  ],
  [
    "our notice stands before Gmail's own: whoever looks for the first finds ours",
    'lib/engine/notice.ts',
    ['gmails.after(ours)', 'gmails.before(ours)'],
  ],
  [
    "our notice is not announced to a screen reader",
    'lib/engine/notice.ts',
    ["  ours.setAttribute('role', gmails?.getAttribute('role') ?? 'alert');\n", ''],
  ],
  [
    "a second notice of ours stands beside the first",
    'lib/engine/notice.ts',
    ['export function showNotice(doc: Document, words: string): void {\n  hideNotice(doc);\n', 'export function showNotice(doc: Document, words: string): void {\n'],
  ],
  [
    "both notices lie over the foot of the panel folded to its rail",
    'lib/engine/notice.ts',
    ['translate: ${RAIL_W}px 0;', 'translate: 0 0;'],
  ],
  [
    'the button that closes our notice does nothing when it is clicked',
    'lib/engine/notice.ts',
    ["  win.addEventListener('click', click, true);\n", ''],
  ],
  [
    'the button that closes our notice does nothing on Enter or Space: the key goes to the list and opens an email',
    'lib/engine/notice.ts',
    ["  for (const type of KEYS) win.addEventListener(type, key, true);\n", ''],
  ],
  [
    'Enter held a little long on the button of our notice goes on to the list, and opens an email',
    'lib/engine/notice.ts',
    ['      held = e.code;\n', ''],
  ],
  [
    'our notice has no button to close it',
    'lib/engine/notice.ts',
    ["el('span', 'bAq', words)), close)", "el('span', 'bAq', words)))"],
  ],
  [
    "Gmail's own notice stays where Gmail puts it, over the foot of the wide panel",
    'lib/engine/notice.ts',
    ['html[${PANEL}="wide"] .b8.bAp .vh {', 'html[${PANEL}="wide"] .b8.bAp[${OUR_NOTICE}] .vh {'],
  ],
  [
    "the engine takes our copy for Gmail's notice when it looks for a new one: ours stays in front of a later one",
    'lib/engine/notice.ts',
    ["  const vh = notice(doc)?.querySelector('div.vh');", "  const vh = [...doc.querySelectorAll('div.b8.UC.bAp div.vh')].at(-1);"],
  ],
  [
    "the words of Gmail's notice are looked for in its Undo: one with none is never seen as new",
    'lib/engine/notice.ts',
    ["{ el: vh.querySelector('span.aT'), words: vh.textContent ?? '' }", "{ el: vh.querySelector('span.bAo'), words: '' }"],
  ],
  [
    "our notice stays on the page when the engine is stopped",
    'lib/engine/gmailPort.ts',
    ['    this.hideNotice();\n  }\n', '    this.ownNotice = false;\n  }\n'],
  ],
  [
    "mail that z brought back while an email was up is told as gone when the email is closed, where the list was not seen without it before",
    'lib/engine/inbox.ts',
    ['      this.returning.set(id, this.loop.env.now());\n', ''],
  ],
  [
    "the same for the last row of the page: a moment later it counts as gone, the page holding the whole inbox without it",
    'lib/engine/inbox.ts',
    ['lost: d.lost.filter(missed)', 'lost: d.lost'],
  ],
  [
    "mail that z brought back and Gmail's list showed again is not told as gone when it is archived elsewhere",
    'lib/engine/inbox.ts',
    ['    for (const r of news) this.returning.delete(r.id);\n', ''],
  ],
  [
    "mail that was archived, brought back with its row never gone, and archived again is not told as gone",
    'lib/engine/inbox.ts',
    ['      this.returning.delete(r.id);\n', ''],
  ],
  // Mail that is not at hand: changed and looked up by its id (first what the page made for tests knows of it).
  [
    'the stand-in page: a row that stands there though its mail was archived elsewhere since it was drawn counts as saying what is true',
    'lib/fakepage/page.ts',
    ['if (f?.inbox && v.said.get(id) === sig(f)) this.behind.delete(id);', 'if (f && v.said.get(id) === sig(f)) this.behind.delete(id);'],
  ],
  [
    'the stand-in page: so does the row of an email that was archived elsewhere while it was read, drawn anew once the list is back',
    'lib/fakepage/page.ts',
    ['      if (f.inbox) this.behind.delete(id);\n      drew = true;', '      this.behind.delete(id);\n      drew = true;'],
  ],
  [
    'a row Gmail was told to take out counts as one that can still be ticked in the list it keeps',
    'lib/engine/gmailPort.ts',
    ['rows.has(id) && !this.inbox.isBehind(id)', 'rows.has(id)'],
  ],
  // ---- delete, the star, the buttons of a row ----
  [
    "a row leaving the list shows nothing of a delete: it counts as made only once Gmail's notice is up",
    'lib/engine/act/changes.ts',
    ["byToolbar('trash'), parts: true, leaves: true, gone: true }", "byToolbar('trash'), parts: true, leaves: true }"],
  ],
  [
    "what comes after a delete is asked of Gmail while it is still on its way out of its reader",
    'lib/engine/act/changes.ts',
    ["byToolbar('trash'), parts: true, leaves: true, gone: true }", "byToolbar('trash'), parts: false, leaves: true, gone: true }"],
  ],
  [
    "the row of a deleted email, still standing in the list Gmail kept, is told as news",
    'lib/engine/act/changes.ts',
    ["byToolbar('trash'), parts: true, leaves: true, gone: true }", "byToolbar('trash'), parts: true, leaves: false, gone: true }"],
  ],
  [
    "in the list's toolbar the button that deletes for good is taken for Delete",
    'lib/engine/dom.ts',
    ["const LIST_ACT: Record<ListAct, string> = { archive: '7', trash: '10',", "const LIST_ACT: Record<ListAct, string> = { archive: '7', trash: '17',"],
  ],
  [
    "in the reader's toolbar the button that deletes for good is taken for Delete",
    'lib/engine/dom.ts',
    ["trash: '10', unread: '2', inbox", "trash: '17', unread: '2', inbox"],
  ],
  [
    "after a star the next change waits for a notice of Gmail's that never comes",
    'lib/engine/act/changes.ts',
    ['  star: { row: putOn, several: putOn, reader: inReader, parts: false, leaves: false, quiet: true },', '  star: { row: putOn, several: putOn, reader: inReader, parts: false, leaves: false },'],
  ],
  [
    'of several rows the ones without a star are clicked, though the change says that none of them has one',
    'lib/engine/act/star.ts',
    ['  if (stars.length !== job.ids.length) return loop.over(refused(job));\n', ''],
  ],
  [
    'a star that is on is clicked for one that is to be put on',
    'lib/engine/act/star.ts',
    ['(r.facts.starred ? [] : (starOf(r.el) ?? []))', '(starOf(r.el) ?? [])'],
  ],
  [
    'a star is clicked while rows are still ticked for the change before',
    'lib/engine/act/star.ts',
    ['  if (ticks.standing(view)) {\n    if (ticks.stuck()) loop.over(refused(job));\n    return;\n  }\n', ''],
  ],
  [
    'a star that is not there is said to have been taken off',
    'lib/engine/act/star.ts',
    ['  if (!rows || (!at && rows.some((r) => !r.facts.starred))) return refuse();', '  if (!rows) return refuse();'],
  ],
  [
    'stars come off the rows that are there though not all of the change are',
    'lib/engine/act/star.ts',
    ['  return rows.length === wanted.size ? rows : null;', '  return rows;'],
  ],
  [
    "Gmail's key for a star is pressed though its cursor is not on the row",
    'lib/engine/act/star.ts',
    ['    if (onIt()) {\n', '    if (rows.length) {\n'],
  ],
  [
    "Gmail's key for a star is pressed while the row is still ticked",
    'lib/engine/act/star.ts',
    ['    if (!ticks.exactly(view, [])) return now >= t.until + OFF_MS ? refuse() : undefined;\n', ''],
  ],
  [
    "Gmail's cursor is waited for on every row, though it did not come to the first",
    'lib/engine/act/star.ts',
    ["did('tick', deaf ? 0 : CURSOR_MS, deaf)", "did('tick', CURSOR_MS, deaf)"],
  ],
  [
    "a star that a click has only brought to its next kind is clicked through all of them, and Gmail's menu that takes it off is left alone",
    'lib/engine/act/star.ts',
    ["did('menu', 0, true)", "did('tick', 0, true)"],
  ],
  [
    'after a click that did not take a star off, the change waits for ever',
    'lib/engine/act/star.ts',
    ["  if (t.did === 'click') return late ? refuse() : undefined;", "  if (t.did === 'click') return;"],
  ],
  [
    "Gmail's key is pressed with one number for all of its events: Gmail does not know it for its own",
    'lib/engine/press.ts',
    ["name === 'keypress' ? letter.charCodeAt(0) : down", 'down'],
  ],
  [
    "one of several rows marked with Gmail's cursor is taken for the one its keys are about",
    'lib/engine/dom.ts',
    ["contains('btb'));\n  return found.length === 1 ? found[0]! : null;", "contains('btb'));\n  return found[0] ?? null;"],
  ],
  [
    'our copy of a row goes on calling its star what Gmail called it at first',
    'lib/engine/inbox.ts',
    ['      const words = wordsOf(r.el);', "      const words = r.el.textContent ?? '';"],
  ],
  [
    "a star of another kind shows as the yellow one in our copy of Gmail's row",
    'lib/engine/copy.ts',
    ['f.starred === was?.starred ? null : f.starred ? ON : OFF', 'f.starred ? ON : OFF'],
  ],
  [
    'a star that is put on in our copy of a row is still called what it was',
    'lib/engine/copy.ts',
    ['el.setAttribute(attr, now ? now.name : value)', 'el.setAttribute(attr, value)'],
  ],
  [
    'the button that marks a row read stays that on a row that is read by now',
    'lib/engine/copy.ts',
    ['  look(markOf(copy), was?.mark, f.unread === was?.unread ? null : f.unread ? AS_READ : AS_UNREAD);\n', ''],
  ],
  [
    "the button that marks a row is called in our words though Gmail's row had it in the page's language",
    'lib/engine/copy.ts',
    ['f.unread === was?.unread ? null : f.unread ? AS_READ : AS_UNREAD', 'f.unread ? AS_READ : AS_UNREAD'],
  ],
  [
    "a row copied while the mouse was on Gmail's own shows its buttons for good",
    'lib/engine/copy.ts',
    ['  copy.classList.remove(UNDER_MOUSE);\n', ''],
  ],
  [
    'the button that deletes archives',
    'lib/engine/copy.ts',
    ["trash: { type: 'trash' }, read:", "trash: { type: 'archive' }, read:"],
  ],
  [
    "Snooze is not among the buttons of a row, as it is among those of Gmail's",
    'lib/engine/look.ts',
    ['${L} tr.zA .brd { display: none !important; }\n', '${L} tr.zA .brd, ${L} tr.zA li.bqX.brv { display: none !important; }\n'],
  ],
  // Labels (act/label.ts, menu.ts, labels.ts).
  [
    "a label is pressed although Gmail's menu says it is as wanted already: it goes the other way",
    'lib/engine/act/label.ts',
    ["  if (itemCheck(item) !== (on ? 'on' : 'off')) {", "  if (!s.presses || itemCheck(item) !== (on ? 'on' : 'off')) {"],
  ],
  [
    'what is pressed is the first label with the one asked for in its name',
    'lib/engine/dom.ts',
    ['  const found = labelItems(menu).filter((e) => itemLabel(e) === label);\n  return found.length === 1 ? found[0]! : null;', '  return labelItems(menu).find((e) => itemLabel(e).includes(label)) ?? null;'],
  ],
  [
    'Gmail counts as told once the label is pressed: with several conversations its Apply never is',
    'lib/engine/act/label.ts',
    ['    if (job.ids.length < 2 && !applyOf(up, s)) return told();', '    return told();'],
  ],
  [
    "a menu that says what was before the last change is believed",
    'lib/engine/act/label.ts',
    ['  if (++s.stale > STALE_TIMES) return giveUp(job, tools);', '  if (++s.stale > 0) return told();'],
  ],
  [
    "a label Gmail's menu has only when it is searched for counts as one Gmail does not have",
    'lib/engine/act/label.ts',
    ['    if (s.sought === null && box) {', '    if (s.sought === null && !box) {'],
  ],
  [
    'rows ticked otherwise than when the menu opened: it is worked with all the same',
    'lib/engine/act/label.ts',
    ['    menu.again();\n    steps.delete(job);\n', ''],
  ],
  [
    'the label goes on whatever email the reader has up',
    'lib/engine/act/label.ts',
    ['  if (job.ids.length !== 1 || emailIn(view) !== job.ids[0]) return giveUp(job, tools);\n', ''],
  ],
  [
    'a conversation is to be taken out of its category: Gmail is told, and ignores it',
    'lib/engine/act/label.ts',
    ["  if (job.op.type !== 'label' || (!job.op.on && CATEGORIES.has(job.op.label))) return giveUp(job, tools);", "  if (job.op.type !== 'label') return giveUp(job, tools);"],
  ],
  [
    "Gmail's label menu is in sight while the engine works with it",
    'lib/engine/menu.ts',
    ['html[${VEIL}="hidden"] > ${LABEL_MENU}, div.J-M[${AWAY}] {', 'div.J-M[${AWAY}] {'],
  ],
  [
    'the menu is made to be seen for the step in which it is closed, and stays so',
    'lib/engine/menu.ts',
    ['    escape(box);\n    this.veil(was);\n', '    escape(box);\n'],
  ],
  [
    "after Gmail's menu was closed the browser's focus is not given back",
    'lib/engine/press.ts',
    ['    if (!stays(doc.activeElement)) back();\n    lent--;\n', '    lent--;\n'],
  ],
  [
    'a syllable being put together is broken off when the menu is closed',
    'lib/engine/menu.ts',
    ['    if (!box || this.composing) return false;', '    if (!box) return false;'],
  ],
  [
    'nobody waits for a menu that comes after it was done with',
    'lib/engine/menu.ts',
    ['    this.until = this.env.now() + LATE_MS;', '    this.until = this.env.now();'],
  ],
  [
    "a menu the user opened is taken for the engine's own",
    'lib/engine/menu.ts',
    ['    return !this.use && !!labelMenu(doc) && ', '    return false && '],
  ],
  [
    'the mouse going down does not end the while in which a menu is hidden: the one the user opens then is not seen',
    'lib/engine/menu.ts',
    ['      if (button) this.lend(button);\n', ''],
  ],
  [
    'the labels are read in the middle of a change',
    'lib/engine/gmailPort.ts',
    ['    if (this.labels.turn(w, !job || job !== this.begun || !!this.answers.unheard())) return this.meanwhile(w);', '    if (this.labels.turn(w, true)) return this.meanwhile(w);'],
  ],
  [
    'a reading of the labels that cannot be had is never answered',
    'lib/engine/labels.ts',
    ['    const late = this.env.after(READ_MS, () => this.over(r));', '    const late = (): void => {};'],
  ],
  [
    'the labels are read for the first row, whatever mail they were asked for',
    'lib/engine/labels.ts',
    ['      const some = its.length && its.length === r.ids.length ? its : rows', '      const some = rows'],
  ],
  [
    "Gmail's notices are in sight while the picker is open",
    'lib/engine/menu.ts',
    ["    if (on) root.setAttribute(QUIET, '');", '    if (on) root.removeAttribute(QUIET);'],
  ],
  [
    'a row Gmail draws anew with its whole list, after a label, says that mail it was told to take out is still in the inbox',
    'lib/engine/inbox.ts',
    ['      if (now && !this.returning.has(id) && stands(now, was, rows)) this.behind.set(id, now.el);\n      else this.behind.delete(id);', '      this.behind.delete(id);'],
  ],
  [
    'new mail in a conversation Gmail was told to take out is not heard of while its row stands where it stood',
    'lib/engine/inbox.ts',
    ['  if (old < 0 || (row.facts.unread && !was[old]!.facts.unread)) return false;', '  if (old < 0) return false;'],
  ],
  [
    'a row Gmail draws anew for its Undo, before it had taken it out, is not believed',
    'lib/engine/inbox.ts',
    ['now && !this.returning.has(id) && stands(', 'now && stands('],
  ],
  [
    "the reading goes on until Gmail's list is in when the user leaves the email while a change to it is being made",
    'lib/engine/act/act.ts',
    ['    if (!job.sent) loop.track(w);\n    if (loop.late())', '    if (loop.late())'],
  ],
  [
    'our screen gives way when Gmail is sent somewhere behind it',
    'lib/engine/gmailPort.ts',
    ["    if (this.whereIs(view).at === 'behind' || this.behind.isRest(view)", '    if (this.behind.isRest(view)'],
  ],
  [
    'what Gmail shows behind our list is where the user took it',
    'lib/engine/gmailPort.ts',
    ["    if (this.behind.look(view, first)) return { at: 'behind' };", '    this.behind.look(view, first);'],
  ],
  [
    'something else is asked of Gmail while it is behind our list',
    'lib/engine/gmailPort.ts',
    ["    if (w.at === 'behind' && !this.behind.isFor(job) && !this.gmails.out && !hastened(job)) return;\n", ''],
  ],
  [
    "an email opened behind our list is the user's as soon as they go to one of the inbox",
    'lib/engine/gmailPort.ts',
    ["    return w.at === 'reader' && this.behind.isRest(view) ? { at: 'none' } : w;", '    return w;'],
  ],
  [
    'a Refresh of our own counts as done though its list was left for something behind it',
    'lib/engine/gmailPort.ts',
    ['    if (this.behind.on || fresh.left) this.want = true;\n', ''],
  ],
  [
    'Gmail is left behind our list when the engine is stopped',
    'lib/engine/gmailPort.ts',
    ['    this.behind.stop();\n', ''],
  ],
  [
    'a list of all mail that comes up late, under the address of the inbox, is taken for the inbox',
    'lib/engine/away.ts',
    ['    return strange ? STRANGE : at;', '    return at;'],
  ],
  [
    'a new list of the inbox that came up as Gmail came back is never taken for it',
    'lib/engine/away.ts',
    ['    if (first !== undefined && first !== STRANGE) return first;', '    if (first !== undefined) return first;'],
  ],
  [
    'Gmail stays where it went by itself in the moment it was told to come back',
    'lib/engine/away.ts',
    [' else if (way.told === null && pageOf(env.hash()) !== 1) this.send(way);', ''],
  ],
  ["the browser's Back leads to what was done behind our list, where Gmail had added a step of its own", 'lib/engine/away.ts', ["    if (this.isOurStep() || !env.rewind()) env.go('us', 'inbox');", "    env.go('us', 'inbox');"]],
  ["each way out behind our list makes the tab's history longer", 'lib/engine/away.ts', ["    env.go('us', to, !this.isOurStep());", "    env.go('us', to, true);"]],
  ['Gmail does not come back, and is not told again', 'lib/engine/away.ts', ["      env.go('us', 'inbox');\n      this.end(way);", '      this.end(way);']],
  [
    'wherever the user takes Gmail while it is behind our list, it is brought back',
    'lib/engine/away.ts',
    ['address !== undefined && (address === way.to || !!way.makes?.test(address));', 'address !== undefined && (address !== null || !!way.makes);'],
  ],
  [
    "our screen gives way before the user's view is in: what was opened behind it shows",
    'lib/engine/away.ts',
    ['    this.rest = view && view !== this.home() && !there ? { view, email } : null;\n    return false;', '    this.rest = null;\n    return false;'],
  ],
  [
    'Gmail stays behind our list while something else waits for it',
    'lib/engine/away.ts',
    [' || (waited && this.loop.env.now() - stay.since >= ANSWER_MS)', ''],
  ],
  [
    'the focus goes where Gmail puts it behind our list, out of the box someone types in',
    'lib/engine/away.ts',
    ['    this.letGo = holdCaret(env);\n', ''],
  ],
  [
    'an email opened right after something was done behind our list does not get the focus',
    'lib/engine/away.ts',
    ['      if (pageOf(at) !== 1) this.release();\n', ''],
  ],
  [
    'the caret is brought back to the box also where the user clicked somewhere else',
    'lib/engine/caret.ts',
    ['boolean => !byHand && isField(at)', 'boolean => isField(at)'],
  ],
  [
    'a button the engine presses counts as a click of the user, who then loses the caret',
    'lib/engine/press.ts',
    ['  ours.add(e);\n  el.dispatchEvent(e);', '  el.dispatchEvent(e);'],
  ],
  [
    'Gmail takes the focus off a box before it gives it to something else: the caret is lost',
    'lib/engine/caret.ts',
    ['    if (!to) return void env.after(0, () => focused(doc) !== at && note());', '    if (!to) return note();'],
  ],
  [
    'a look at one conversation is not told that Gmail has it up: unread mail that was looked at stays read',
    'lib/engine/peek.ts',
    ["    loop.say({ type: 'peeked', id: job.id });\n", ''],
  ],
  [
    'Gmail stays at a conversation after the look at it',
    'lib/engine/peek.ts',
    ['  behind.backAfter(job.trip!, () => false);\n', ''],
  ],
  [
    'Gmail is sent out from a further page of the inbox, or from an email',
    'lib/engine/peek.ts',
    ["  if (w.at === 'list' && w.page === 1) {", "  if (w.at === 'list' || w.at === 'reader') {"],
  ],
  [
    'whichever conversation is up behind our list is taken for the one asked for',
    'lib/engine/peek.ts',
    ['  return trip.view && emailIn(trip.view) === id ? trip.view : null;', '  return trip.view;'],
  ],
  [
    'an id Gmail does not know is waited for until the time is up',
    'lib/engine/peek.ts',
    ['  if (trip.left || trip.late || trip.over) {', '  if (trip.late || trip.over) {'],
  ],
  [
    'the chips of a conversation are believed also where Gmail itself said otherwise since',
    'lib/engine/peek.ts',
    ["    if (said || (op.type === 'trash' && read && !there && head.inbox)) is = applyOp(op, is);", '    if (false) is = applyOp(op, is);'],
  ],
  [
    'what a change without an answer did is not looked up in the chips',
    'lib/engine/peek.ts',
    ["    else if (op.type === 'label') is = applyOp({ ...op, on: head.labels.includes(op.label) }, is);\n", ''],
  ],
  [
    'a chip that is behind puts mail that is known to have left the inbox back in it',
    'lib/engine/peek.ts',
    ['inbox: there ?? head.inbox, trash:', 'inbox: head.inbox, trash:'],
  ],
  [
    'a row Gmail draws anew does not outweigh what was told before it',
    'lib/engine/answers.ts',
    ['    for (const r of news) this.last.delete(r.id);\n', ''],
  ],
  [
    'a change to mail with no row at hand is refused, as if it could not be found by its id',
    'lib/engine/act/act.ts',
    ['isNoop(job.op, row.facts)))) return byId(job, w, change, tools);', 'isNoop(job.op, row.facts)))) return refuse();'],
  ],
  [
    'Move to Inbox is looked for in the reader the inbox is read in, which does not have it',
    'lib/engine/act/act.ts',
    ['inTheReader(job.op) && !tools', '!tools'],
  ],
  [
    'a row on its way back into the list is not waited for: Gmail is sent out for its conversation at once',
    'lib/engine/act/byId.ts',
    ['    if (change.row && inbox.isBehind(id) && comes && now - (at.row ??= now) < ROW_MS) return;\n', ''],
  ],
  [
    'a row that does not come back into the list is waited for for good',
    'lib/engine/act/byId.ts',
    [' && now - (at.row ??= now) < ROW_MS) return;', ') return;'],
  ],
  [
    'what a conversation shows of itself is not told before the change to it by its id',
    'lib/engine/act/byId.ts',
    ["    loop.say({ type: 'rows', list: idList([id]), stamp: job.stamp, rows: [is], complete: false, asked: false });\n", ''],
  ],
  [
    'a toolbar that never gets its buttons is waited for for good',
    'lib/engine/act/byId.ts',
    [' ? undefined : back();', ' ? undefined : undefined;'],
  ],
  [
    'Gmail is not brought back when a change cannot be made at a conversation it was sent to',
    'lib/engine/act/byId.ts',
    ['      over: () => back(),\n', '      over: loop.over,\n'],
  ],
  [
    "Gmail leaving a conversation it was told to change by itself is no answer: where it gives no notice nobody hears that the change was made",
    'lib/engine/act/byId.ts',
    ['    if (trip.left && change.parts) answers.took(told);\n', ''],
  ],
  [
    'Gmail is called back in the moment it was told of a change, before it answered',
    'lib/engine/act/byId.ts',
    ['    return answers.waits(told) || (!!also && answers.waits(also));', '    return false;'],
  ],
  [
    'Gmail leaving the reader by itself is waited for also behind our list, where it does not come to the inbox',
    'lib/engine/act/byId.ts',
    ['      part: () => {},', '      part: (one, t) => answers.part(one, t),'],
  ],
  [
    "one of Gmail's categories counts as a label where a conversation is opened by its id",
    'lib/engine/dom.ts',
    ['...Object.keys(FOLDERS), ...CATEGORIES]', '...Object.keys(FOLDERS)]'],
  ],
  [
    'an empty inbox shows the email Gmail has open for us behind it',
    'lib/engine/column.ts',
    ['html[${BEHIND}][${STAGE}="native"] ${COLUMN} > div.nH > * { visibility: hidden !important; }\n', ''],
  ],
  [
    'the page is told that what Gmail has on show is ours only once Gmail has moved',
    'lib/engine/away.ts',
    ['    setBehind(env.doc, true);\n', ''],
  ],
  [
    'an empty inbox shows what we had opened behind it for as long as Gmail takes to where the user has sent it since',
    'lib/engine/away.ts',
    ['is || this.isRest(view) ||', 'is ||'],
  ],
  [
    'an empty inbox shows the list of all mail that comes up late behind it',
    'lib/engine/away.ts',
    [' || (!!view && first === STRANGE));', ');'],
  ],
  [
    "Gmail's card stays empty in an empty inbox once the engine is stopped in the middle of a look behind our list",
    'lib/engine/away.ts',
    ['    this.rest = null;\n    setBehind(this.loop.env.doc, false);\n', '    this.rest = null;\n'],
  ],
  [
    'every row of a search is taken for mail in the inbox',
    'lib/engine/dom.ts',
    ['inbox: chips.some((c) => inbox.has(c)), trash', 'trash'],
  ],
  [
    'a row of a search does not say that its conversation is in Trash',
    'lib/engine/dom.ts',
    ['trash: chips.some((c) => trash.has(c))', 'trash: false'],
  ],
  [
    'a read that is hurried ends only when Gmail is looked at next anyway',
    'lib/engine/gmailPort.ts',
    ['    this.job.hurried = true;\n    this.soon();', '    this.job.hurried = true;'],
  ],
  [
    'the Refresh a hurried read had pressed is forgotten: the next one is pressed on top of it, and Gmail ignores that',
    'lib/engine/scan.ts',
    ['    if (job.fresh && !job.fresh.done) this.ebbing = job.fresh;\n', ''],
  ],
  [
    "the browser's Back leads from an email to the further page of the inbox a hurried read had left Gmail on",
    'lib/engine/gmailPort.ts',
    [': page > 1)) this.env.go', ': false)) this.env.go'],
  ],
  [
    'a search is answered only once Gmail is back from it',
    'lib/engine/search.ts',
    ['    if (!trip) return this.set(job, w);', "    if (!trip) return this.set(job, w);\n    if (!trip.over && trip.view && pagerOf(trip.view)) this.behind.back(trip);\n    if (trip.over && w.at === 'behind') return;"],
  ],
  [
    'a search of more than a page counts as complete',
    'lib/engine/search.ts',
    ['nothing || (count?.from === 1 && count.to === count.total && rows.length === count.total)', 'true'],
  ],
  [
    'a search that found nothing is waited for until its time is up',
    'lib/engine/search.ts',
    ["    const nothing = !rows.length && [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim());", '    const nothing = false;'],
  ],
  [
    'what a list says of Trash is taken for the word that these are all',
    'lib/engine/search.ts',
    ['    const nothing = !rows.length && [', '    const nothing = ['],
  ],
  [
    'a search that does not come is waited for as long as any email is',
    'lib/engine/search.ts',
    ['job, { ms: SEARCH_MS });', 'job);'],
  ],
  [
    'a search under way is not hurried',
    'lib/engine/gmailPort.ts',
    ["    if (this.job?.type !== 'read' && this.job?.type !== 'search' && this.job?.type !== 'look') return;", "    if (this.job?.type !== 'read' && this.job?.type !== 'look') return;"],
  ],
  [
    'a look at one conversation that is under way is not hurried',
    'lib/engine/gmailPort.ts',
    ["    if (this.job?.type !== 'read' && this.job?.type !== 'search' && this.job?.type !== 'look') return;", "    if (this.job?.type !== 'read' && this.job?.type !== 'search') return;"],
  ],
  [
    'a search takes the email being read away',
    'lib/engine/search.ts',
    ["    if (w.at === 'reader' || w.at === 'away' || this.loop.late()) return this.answer(job, [], false);", "    if (w.at === 'away' || this.loop.late()) return this.answer(job, [], false);\n    if (w.at === 'reader') return this.loop.env.go('inbox');"],
  ],
  [
    'a search is begun while a Refresh is on its way, which then comes to nothing',
    'lib/engine/search.ts',
    ["    if (w.at !== 'list' || this.loop.freshening() || this.ticks.leaving()) return;", "    if (w.at !== 'list' || this.ticks.leaving()) return;"],
  ],
  [
    'a search is begun while the caret is in the search box',
    'lib/engine/search.ts',
    ['    if (job.hurried || this.behind.box.isBusy()) return', '    if (job.hurried || (job.trip && this.behind.box.isBusy())) return'],
  ],
  [
    'a search goes on when the user comes into the search box',
    'lib/engine/search.ts',
    ['    if (job.hurried || this.behind.box.isBusy()) return', '    if (job.hurried || (!job.trip && this.behind.box.isBusy())) return'],
  ],
  [
    'the search box shows the words of our search',
    'lib/engine/away.ts',
    ['    this.box.hold();\n    setBehind(env.doc, true);', '    setBehind(env.doc, true);'],
  ],
  [
    'the search box is held on to after the user has gone to a search of their own',
    'lib/engine/searchBox.ts',
    ["    if (w.at === 'away') this.drop();\n    else if (w.at !== 'behind') this.release();", "    if (w.at !== 'behind') this.release();"],
  ],
  [
    'what was typed in the search box is lost when Gmail writes over it',
    'lib/engine/searchBox.ts',
    ['      this.mend(h);\n      h.wake();\n', '      h.wake();\n'],
  ],
  [
    'a key pressed just after Gmail wrote over the search box goes into what Gmail wrote',
    'lib/engine/searchBox.ts',
    ['      keydown: (e) => {\n        mend();\n', '      keydown: (e) => {\n'],
    ['      beforeinput: mend,\n', ''],
  ],
  [
    'the caret goes to the end of the search box when what was typed is put back',
    'lib/engine/searchBox.ts',
    ['    input.setSelectionRange(h.from, h.to, h.way);\n', ''],
  ],
  [
    'a second search takes what Gmail wrote for the first one for what the box showed before',
    'lib/engine/searchBox.ts',
    ['      this.held.end?.();\n      this.held.end = null;\n      this.held.back = false;\n      return;', '      this.drop();'],
  ],
  [
    'words left in the search box are gone after our search',
    'lib/engine/searchBox.ts',
    ['    input.value = text;\n', '    if (this.env.doc.activeElement !== input) return;\n    input.value = text;\n'],
  ],
  [
    "a row a search found takes the place of the inbox's own",
    'lib/engine/inbox.ts',
    ['    return this.holds(id) ? undefined : this.sought.get(id);', '    return this.sought.get(id);'],
    ['      this.sought.delete(r.id);\n    }\n    if (page !== 1)', '    }\n    if (page !== 1)'],
  ],
  [
    'mail that left the inbox goes on showing its old row, whatever a search finds',
    'lib/engine/inbox.ts',
    ['    return this.outside(id)?.row ?? this.store.get(id);', '    return this.store.get(id) ?? this.outside(id)?.row;'],
  ],
  [
    'every list a search brought is kept, long after Gmail threw it away',
    'lib/engine/inbox.ts',
    ['row: { ...r, el: r.el.cloneNode(true) as HTMLElement }', 'row: { ...r, el: r.el }'],
  ],
  [
    'a row is new after every search',
    'lib/engine/inbox.ts',
    ['still ? old : {', '{'],
  ],
  [
    'rows of searches are kept for ever',
    'lib/engine/inbox.ts',
    ['    for (const id of spare.slice(0, Math.max(0, spare.length - KEPT_FOUND))) this.sought.delete(id);\n', ''],
  ],
  [
    'rows of the last search are let go of',
    'lib/engine/inbox.ts',
    ['.filter(([id, { row }]) => !wanted.has(id) && !(this.most && row.facts.inbox))', ''],
  ],
  [
    'the words Gmail searched for are marked in our rows',
    'lib/engine/look.ts',
    ['${L} tr.zA span.il { background: none !important; color: inherit !important; font-weight: inherit !important; }\n', ''],
  ],
  [
    "an email that is not in the inbox is asked for under the inbox's address",
    'lib/engine/gmailPort.ts',
    ["      const to = (inside ? 'inbox/' : 'all/') + id;", "      const to = 'inbox/' + id;"],
  ],
  [
    'our screen gives way to an email opened here that is not in the inbox',
    'lib/engine/dom.ts',
    ["h.startsWith('inbox/') || (mine && h.startsWith('all/'));", "h.startsWith('inbox/');"],
  ],
  [
    "an email the user reads in Gmail's own list of all mail counts as opened here",
    'lib/engine/dom.ts',
    ["(mine && h.startsWith('all/'))", "h.startsWith('all/')"],
  ],
  ["an email that came up over a step of Gmail's is not known as opened here", 'lib/engine/gmailPort.ts', ['    return this.env.mine() || this.env.held() || this.course.ours', '    return this.env.mine() || this.env.held()']],
  ['an email once opened here counts as opened here wherever the user reads it later', 'lib/engine/course.ts', ['    this.to = at;\n    this.by = by;\n', '    this.to = at;\n']],
  [
    'Gmail stays at its list of all mail when it has left an email that is not in the inbox',
    'lib/engine/gmailPort.ts',
    ["if (at === 'all' && this.outside && !this.behind.on", 'if (at === null && !this.behind.on'],
  ],
  [
    "the reading goes on until the list is in when the user leaves such an email with Gmail's Back",
    'lib/engine/gmailPort.ts',
    ['      else if (!this.job && this.shown !== null && !this.answers.isParting()) this.leave();\n', ''],
  ],
  [
    'Gmail leaving such an email by itself, for a change it was told, counts as the user leaving it',
    'lib/engine/gmailPort.ts',
    ['this.shown !== null && !this.answers.isParting()) this.leave();', 'this.shown !== null) this.leave();'],
  ],
  [
    'an email Gmail does not know ends the reading of whichever is wanted by then',
    'lib/engine/gmailPort.ts',
    ["      if (!job.unknown) this.say({ type: 'left' });", "      this.say({ type: 'left' });"],
  ],
  [
    'a conversation Gmail was told to bring back into the inbox still counts as out of it',
    'lib/engine/inbox.ts',
    ['this.store.has(id) && (this.returning.has(id) || this.has(id) !== false)', 'this.store.has(id) && this.has(id) !== false'],
  ],
  [
    'whoever waits for Gmail to answer a change never hears that it is slow',
    'lib/engine/answers.ts',
    ["      this.loop.say({ type: 'slow', cmd });\n", ''],
  ],
  [
    'Gmail is said to be slow over a change it has answered in time',
    'lib/engine/answers.ts',
    ['      if (t.said) return;\n', ''],
    ['      slow();\n', ''],
  ],
  [
    "a change Gmail's reader has no way for counts as one that can be made to the email in it",
    'lib/engine/gmailPort.ts',
    [' && (!op || inTheReader(op)) && ', ' && '],
  ],
  [
    "a star in Gmail's reader is said to be made with nothing there to show it",
    'lib/engine/act/star.ts',
    ['  if (holds || (t.row !== null', '  if (t || (t.row !== null'],
  ],
  [
    "a star in Gmail's reader is given up where Gmail's keys are turned off: nothing is clicked",
    'lib/engine/act/star.ts',
    ['  if (wanted) for (const star of next) tap(star);\n  else clickOff(t.clicked, tap);\n', ''],
  ],
  [
    "a star Gmail's reader does not take is waited for for ever",
    'lib/engine/act/star.ts',
    ['    if (late) notInReader(job, tools);\n', ''],
  ],
  [
    'a message that had no star keeps the one it got as another was to come off',
    'lib/engine/act/star.ts',
    ['    press(t);\n    about = changed(t);\n', '    about = null;\n'],
  ],
  [
    'a star is to come off that does not show in the reader, and one more is put on',
    'lib/engine/act/star.ts',
    ['    if (!wanted && !on().length) return notInReader(job, tools);\n', ''],
  ],
  [
    'the row out of sight is not heard when the star in the head is of a make nobody knows',
    'lib/engine/act/star.ts',
    [' || (t.row !== null && t.row !== wanted && inRow === wanted && stands)', ''],
  ],
  [
    "a star that is on in Gmail's reader already is taken off by the key that is to put it on",
    'lib/engine/act/star.ts',
    ['    if (says && (wanted || offInRow', '    if (says && (offInRow'],
  ],
  [
    "a star Gmail's reader did not take is tried there once more, not in the row",
    'lib/engine/act/act.ts',
    ['inTheReader(job.op) && !tools.inRow.has(job.cmd) ? change.reader : null', 'inTheReader(job.op) ? change.reader : null'],
  ],
  [
    'a star made in the reader passes for news of all the rest of its row, which is behind when the list is back',
    'lib/engine/inbox.ts',
    ['    d.news = d.news.filter((r) => !this.onlyStarred(r, home.rows));\n', ''],
  ],
  ["Gmail's blink of a star is told as it is: the star goes off and on again on our screen", 'lib/engine/inbox.ts', ['this.steady(readRows(view, systemNames(this.loop.env.doc)))', 'readRows(view, systemNames(this.loop.env.doc))']],
  ['a star that was put on here and taken off somewhere else a moment later stays on our screen', 'lib/engine/blink.ts', ['if (s.other?.due || (!s.other && over && !behind)) {', 'if (!s.other && over && !behind) {']],
  ['nobody looks again when a star has been off for long enough', 'lib/engine/blink.ts', ['          this.loop.reread();\n', '']],
  ["a star counts as put on before Gmail's row has shown it", 'lib/engine/blink.ts', ['    if (!s.shown && !behind) return r;\n', '    if (!behind) s.shown ??= r;\n']],
  ['a star that Gmail was told of once is steady for ever', 'lib/engine/blink.ts', ['s.at > BLINK_MS', 's.at > Infinity']],
  ['a star taken off while Gmail blinks it counts as off with nothing pressed: it comes back, and a label its row does not show yet is gone for a moment', 'lib/engine/act/star.ts', ["  if (rows && !inbox.starsStand(rows, at && (at.did === 'key' || at.did === 'click') ? at.id : null)) return;\n", '']],
  [
    'on the page made for tests an email that was asked for is one opened behind the inbox once another one was left for a list',
    'lib/fakepage/page.ts',
    ["if (what !== 'reader' && this.opened === this.wanted && !this.onceMore) this.wanted = null;", "if (what !== 'reader') this.wanted = null;"],
  ],
  [
    'on the page made for tests an email opened behind the inbox stays that when it is asked for',
    'lib/fakepage/page.ts',
    ['    this.visited = null;\n    this.opened = this.wanted = id;\n', ''],
  ],
  [
    'an email the user went to just now is taken off the screen for a look or a change by an id',
    'lib/engine/peek.ts',
    ["  if (w.at === 'reader' && w.id !== loop.shown() && !job.sent && loop.coming(w) !== 'never') {\n    loop.track(w);\n    return loop.shown() === w.id ? false : null;\n  }\n", ''],
  ],
  [
    'one that is on its way out counts as an email the user went to: a look ends with nothing for it',
    'lib/engine/peek.ts',
    ['    return loop.shown() === w.id ? false : null;\n', '    return false;\n'],
  ],
  [
    'a look waits for ever for an email that does not come',
    'lib/engine/peek.ts',
    [" && !job.sent && loop.coming(w) !== 'never') {", ' && !job.sent) {'],
  ],
  [
    'a look is not given up for an email the user went to: Gmail is sent to its list the moment after',
    'lib/engine/peek.ts',
    ['if (!there) return there === false || loop.late() ? over([]) : undefined;', 'if (!there) return loop.late() ? over([]) : undefined;'],
  ],
  [
    'an email that is asked for while Gmail has it up behind our list is opened from the list once more',
    'lib/engine/gmailPort.ts',
    ['if (!this.behind.handOver(to, job.id)) {', '{\n      return w;'],
  ],
  [
    'from an email Gmail has up behind our list it goes back to its list before it goes to another one',
    'lib/engine/gmailPort.ts',
    ['if (this.rowsDue.before(job.id) || !this.behind.goOn(this.view())) return w;', 'return w;'],
  ],
  [
    'an email is taken over from behind our list that Gmail is about to leave by itself',
    'lib/engine/away.ts',
    ['way.over || way.left || way.late || way.stay.leaves || way.to !== to', 'way.over || way.left || way.late || way.to !== to'],
  ],
  [
    'nobody says that Gmail is going to leave an email by itself after a change to it by its id',
    'lib/engine/act/byId.ts',
    ['  behind.backAfter(trip, waits, change.parts);', '  behind.backAfter(trip, waits);'],
  ],
  [
    'whatever Gmail is on its way to behind our list is taken for the email that is asked for',
    'lib/engine/away.ts',
    [' || way.to !== to || (way.view && emailIn(way.view) !== id)', ''],
  ],
  [
    'Gmail is sent on to another email before it has answered the change it was told of: its Undo is lost',
    'lib/engine/away.ts',
    ['way.stay?.leaves || !this.isDue(way, true))) return false;', 'way.stay?.leaves)) return false;'],
  ],
  [
    'Gmail is sent to another email from one it is about to leave by itself',
    'lib/engine/away.ts',
    ['way.over || way.left || way.stay?.leaves || ', 'way.over || way.left || '],
  ],
  [
    'what Gmail had up behind our list is on show until the email that was asked for is in',
    'lib/engine/away.ts',
    ['    this.release();\n    this.rest = view && view !== this.home() ? { view, email: emailIn(view) } : null;\n    return true;', '    this.release();\n    return true;'],
  ],
  [
    'the user goes to an email while another one waits for Gmail to be free: theirs is taken off the screen for it',
    'lib/engine/gmailPort.ts',
    ["      if (this.visits.coming(w, this.view() !== null) === 'yes') this.underway(job);\n", ''],
  ],
  [
    "the browser's Back is not heard while the next email waits for Gmail to be back from its list of all mail",
    'lib/engine/gmailPort.ts',
    ["      if (this.job?.type === 'open' && this.job.sent) {\n        // (Asked", "      if (this.job?.type === 'open') {\n        // (Asked"],
  ],
  [
    "an email taken over from behind our list has no focus: the arrow keys do not scroll it",
    'lib/engine/caret.ts',
    ['    if (own) given?.();\n', ''],
  ],
  [
    'Gmail is on its way back from a look before the email it has up can be asked for',
    'lib/engine/peek.ts',
    ['  behind.backAfter(job.trip!, () => false);', '  behind.back(job.trip!);'],
  ],
  [
    "an email taken over from behind our list is on show with nobody told of it, for as long as Gmail's labels are read",
    'lib/engine/gmailPort.ts',
    ["    if (at.at === 'reader' && at.id === job.id) this.answerOpen(at, true);\n", ''],
  ],
  // Gmail's search box over a trip behind our list, and what is done by its id.
  [
    "Gmail hears at once of the letters that are put back in its search box: its suggestions open for someone who did nothing",
    'lib/engine/searchBox.ts',
    ['    this.untold = { input, text };\n', '    write(input, text);\n'],
  ],
  [
    'Gmail is never told of the letters that were put back in its search box: Enter searches for nothing',
    'lib/engine/searchBox.ts',
    ['        if (ASKS.has((e as KeyboardEvent).key)) this.tell();\n', ''],
  ],
  [
    'the button of the search box searches for nothing where the letters in it were put back',
    'lib/engine/searchBox.ts',
    ["    doc.addEventListener('pointerdown', beside, true);\n", ''],
  ],
  [
    'the search box cannot be emptied by its own button while it is held: the letters come back',
    'lib/engine/searchBox.ts',
    ["    doc.addEventListener('click', pressed, true);\n", ''],
  ],
  [
    'Gmail hears no more of the letters that were put back once its search box is its own again',
    'lib/engine/searchBox.ts',
    ['    if (!this.untold) this.unlisten();\n', '    this.untold = null;\n    this.unlisten();\n'],
  ],
  [
    'what Gmail wrote into its search box itself since is told it as typed by the user',
    'lib/engine/searchBox.ts',
    ['    if (untold && untold.input.value === untold.text) write(untold.input, untold.text);', '    if (untold) write(untold.input, untold.input.value);'],
  ],
  [
    'Gmail hears that its search box lost the focus and has it again: its suggestions open for someone who did nothing',
    'lib/engine/caret.ts',
    ['    if (unheard) e.stopImmediatePropagation();\n', ''],
    ['    if (putting && unheard) e.stopImmediatePropagation();\n', ''],
  ],
  [
    'Gmail hears that its search box has the focus again, and never that it had lost it',
    'lib/engine/caret.ts',
    ['    if (putting && unheard) e.stopImmediatePropagation();\n', ''],
  ],
  [
    'letters typed in the search box are gone where Gmail goes from an email to all mail by itself',
    'lib/engine/away.ts',
    ['    this.box.hold();\n    setBehind(this.loop.env.doc, true);', '    setBehind(this.loop.env.doc, true);'],
  ],
  [
    'the caret goes to a row of the list where Gmail goes from an email to all mail by itself and is brought back',
    'lib/engine/away.ts',
    ['    this.letGo = holdCaret(this.loop.env);\n', ''],
  ],
  [
    'mail with no row at hand cannot be marked as read',
    'lib/engine/act/changes.ts',
    ["several: byTicks('read'), reader: byItself,", "several: byTicks('read'), reader: null,"],
  ],
  [
    'a toolbar is waited for where nothing is pressed: mail is marked as read later than it is, or not at all',
    'lib/engine/act/byId.ts',
    ['  if (change.reader !== byItself && !readerButton(', '  if (!readerButton('],
  ],
  [
    'a notice is waited for of mail that was marked as read by its id: Gmail gives none, and z after it waits for seconds',
    'lib/engine/act/reader.ts',
    ['{ ...change, quiet: true }', 'change'],
  ],
  [
    'an email that is up counts as one that can be marked as read where it is, and nothing is done for it',
    'lib/engine/act/changes.ts',
    [" && !(op.type === 'read' && op.on) && !!changeOf(op)?.reader;", ' && !!changeOf(op)?.reader;'],
  ],
  [
    'Move to Inbox counts as one that can be made to the email that is up in the reader, which has no such button',
    'lib/engine/act/changes.ts',
    ["boolean => op.type !== 'inbox' && ", 'boolean => '],
  ],
  [
    'a look at one conversation that something else waits for is begun all the same',
    'lib/engine/peek.ts',
    ['    const there = !job.hurried && atList(job, w, loop);\n', '    const there = atList(job, w, loop);\n'],
  ],
  [
    'a conversation that has come up is not told of where something else waits by then',
    'lib/engine/peek.ts',
    ['  if (view && job.up === undefined) {', '  if (view && !job.hurried && job.up === undefined) {'],
    ['  over(view && !bare ? [seenIn(view, job.id, tools)] : []);', '  over(view && !bare && !job.hurried ? [seenIn(view, job.id, tools)] : []);'],
  ],
  [
    'a star that is not taken by its id is left to a row, which mail that is not at hand has not',
    'lib/engine/act/byId.ts',
    ['      over: () => back(),\n', '      over: (ev) => (behind.back(trip), loop.over(ev)),\n'],
  ],
  [
    'a star that was refused by its id once is never tried there again',
    'lib/engine/act/byId.ts',
    ['    inRow: new Set(),\n', ''],
  ],
  [
    'the row that Gmail blinks counts as the proof that a star came off in its reader',
    'lib/engine/act/star.ts',
    [' && inRow === wanted && stands))', ' && inRow === wanted))'],
  ],
  [
    "the browser's Forward to mail that is not in the inbox shows an email nobody opened",
    'lib/engine/visits.ts',
    ['return name !== null && namesIn(w.view)', "return name !== null && !cleanHash(this.env.hash()).startsWith('all/') && namesIn(w.view)"],
  ],
  [
    'an address of mail that is not in the inbox counts as one that names no email',
    'lib/engine/token.ts',
    ['/^(?:inbox|all)\\/(.+)$/', '/^(?:inbox)\\/(.+)$/'],
  ],
  [
    "what our drawing over Gmail's search box went by stays in the page's style once it is let go of, and once the engine is stopped",
    'lib/engine/searchBox.ts',
    ['    for (const name of DRAWN) box?.style.removeProperty(name);\n', ''],
  ],
  // Where a press lands, the focus meanwhile, and the menu that comes late (press.ts, menu.ts).
  ["a press does not say where it landed: Gmail takes the one on a label for the end of the one on the menu's button, and does nothing", 'lib/engine/press.ts', ['cancelable: true, view, ...at }', 'cancelable: true, view }']],
  ["two presses land on one point where the menu comes up under its own button", 'lib/engine/press.ts', ['  while (last.some((p) => p.x === spot.x && p.y === spot.y)) spot.x++;\n', '']],
  ['things without a size share the points their presses land on', 'lib/engine/press.ts', ['x: -APART * numbers.get(el)!', 'x: -APART']],
  ["a button of Gmail's takes the focus from the user's box for a moment as it is pressed: a syllable is broken off", 'lib/engine/press.ts', ["    bar.setAttribute('inert', '');\n", '']],
  ["the rows are looked up anew after each tick: Gmail's page is laid out once for every row", 'lib/engine/press.ts', ["  const at = els.map(spotOn);\n  lend(els[0]!.ownerDocument, () => els.forEach((el, i) => mouse(el, ['click'], at[i])));", "  lend(els[0]!.ownerDocument, () => els.forEach((el) => mouse(el, ['click'])));"]],
  ["Gmail's filter box counts as the box the user types in, once the engine has lent it the focus: their next key goes into it", 'lib/engine/caret.ts', ['    if (isLent()) return;\n    if (!byHand', '    if (!byHand']],
  ["the button of the label menu is pressed in the step that ticks the rows, before Gmail has seen to its toolbar", 'lib/engine/act/label.ts', ['    return loop.late() ? giveUp(job, tools) : menu.soon();\n  }\n  const button = listLabels(view);', '  }\n  const button = listLabels(view);']],
  ['the same when the labels are read', 'lib/engine/labels.ts', ['this.ticks.exactly(w.view, some) && stand ? listLabels', 'this.ticks.exactly(w.view, some) ? listLabels']],
  ["a press on the label menu's button that Gmail did not take is made again only after a second and a half", 'lib/engine/menu.ts', ["    if (says === 'closed') return ms >= LOST_MS * 2 ** Math.max(0, at.tries - 2);", "    if (says === 'closed') return ms >= AGAIN_MS;"]],
  ['a menu that is on its way is closed by a second press on its button', 'lib/engine/menu.ts', ['    return old.length > 0 && ms >= (own', '    return ms >= (own']],
  ["the menu Gmail has open for other rows is closed by the press that was to open it, and nobody opens it", 'lib/engine/menu.ts', ["    if (menuSays(button) === 'open') {\n      if (own)", "    if (!button) {\n      if (own)"]],
  ['a menu that comes back for a moment after it was closed is taken for the one that was asked for', 'lib/engine/menu.ts', ['      if (!was || !same(was, saysOf(m))) return true;', '      if (m) return true;']],
  ['a menu that was hidden while a syllable was put together stays open for Gmail: the next press only closes it', 'lib/engine/menu.ts', ["      if (menuSays(button) === 'open') press(button);\n", '']],
  ["Gmail's menu Move to is hidden as if it were ours", 'lib/engine/dom.ts', [':not(.aX2):not(:has(div.J-N))', '']],
  ["a label closes Gmail's menu Move to under the user's hands", 'lib/engine/menu.ts', ['    if (moveMenu(doc)?.contains(doc.activeElement)) return true;\n', '']],
  ["a label's press on Gmail's button calls off the menu the user has just asked for with a key", 'lib/engine/menu.ts', ["      if (e.key === 'v') this.hand = this.env.now();\n", '']],
  ['mail that is marked as read by its id is kept up behind our list, though it is read as soon as it is up', 'lib/engine/act/byId.ts', ['  const trip = job.trip!;\n', '  if (change.reader === byItself && now - at.up < 50) return;\n  const trip = job.trip!;\n']],
  ['unread mail is marked as unread in the step in which it comes up: Gmail does not take that, and it ends up read', 'lib/engine/act/reader.ts', ['  return wasRead ? 0 : FRESH_MS - (loop.env.now() - loop.upSince());\n', '  return 0;\n']],
  // An email on its way out, as the user goes to another one (act.ts, answers.ts).
  ['that the email comes up the user went to counts as Gmail showing that it took the press on the one before', 'lib/engine/answers.ts', ["    if (w.at === 'list' && !p.led", "    if (w.at !== 'away' && !p.led"]],
  ["the email on show is at hand although the user has sent Gmail on to another one", 'lib/engine/gmailPort.ts', [' && !this.visits.outgoing(w);', ';']],
  ["a change to an email on its way out does not wait for the one the user went to", 'lib/engine/act/act.ts', ["  if (out && loop.coming(w) === 'yes') return loop.track(w);\n", '']],
  ["Gmail's buttons are pressed over an email with the address of another one, which does not come", 'lib/engine/act/act.ts', ['    if (out) return notInReader(job, tools);\n', '']],
  ["the stand-in: a star taken off in the reader and put back on in the list is not drawn in the row again", 'lib/fakepage/page.ts', ['      this.home!.said.set(f.id, JSON.stringify(said));\n', '']],
  ['the stand-in: a star taken off while it goes off and on again by itself comes back', 'lib/fakepage/page.ts', ["      if ((JSON.parse(l.said.get(id) ?? '[]') as unknown[])[1]) star.className = was;", '      star.className = was;']],
  ["a star taken off in a row that left the list before it could say so counts as one that could not be taken off", 'lib/engine/act/star.ts', ['    if (says && (wanted || offInRow.has(job.cmd))) return made();', '    if (says && wanted) return made();']],
  ["an email that Gmail is leaving by itself is at hand: the next change to it holds up the email the user goes on to for a second", 'lib/engine/gmailPort.ts', [' && !this.answers.isParting() && !this.visits', ' && !this.visits']],
  ["mail Gmail never said it had archived is back in the inbox on our screen because its chips are behind, although all of the inbox was read since", 'lib/engine/peek.ts', ['    const read = there !== null && inbox.knownSince(id) > at;', '    const read = false;']],
  ["after a read that could not tell all of the inbox nothing is known of it any more: chips that are behind take mail out of it", 'lib/engine/inbox.ts', ['    return this.all?.has(id) || (this.sure ? false : null);', '    return this.sure ? !!this.all?.has(id) : null;']],
  ["a click on a bundle while Gmail is on its way to a search does not call that off, and nothing done on our list afterwards is ever told", 'lib/engine/gmailPort.ts', ["    if (!this.on || isHome(this.env.hash(), this.opened()) || this.whereIs(view).at === 'behind') return;", '    if (!this.on || this.atHome()) return;']],
  ['Gmail stays for good at an address it does not get to, with our list on show and nothing told of what is done there', 'lib/engine/gmailPort.ts', ["    if (this.visits.stranded(w.at === 'away' && this.atHome() && !isOtherApp(this.env.hash()))) return this.env.go('us', 'inbox');\n", '']],
  ["the user is taken back to the inbox from a list of Gmail's own after half a minute", 'lib/engine/gmailPort.ts', ["this.visits.stranded(w.at === 'away' && this.atHome() && ", "this.visits.stranded(w.at === 'away' && "]],
  ["the stand-in: an email the browser's Forward leads to counts as one that is up behind our list", 'lib/fakepage/page.ts', ["    this.wanted = [...this.box.keys()].find((id) => at === 'all/' + gmailLongId(id)) ?? this.wanted;\n", '']],
  ['the user is taken out of Chat after half a minute, back to the inbox', 'lib/engine/gmailPort.ts', [' && !isOtherApp(this.env.hash()))) return', ')) return']],
  [
    'mail that had left the inbox before counts as deleted because it is not in there, though Gmail did not take the press',
    'lib/engine/peek.ts',
    ["(op.type === 'trash' && read && !there && head.inbox)", "(op.type === 'trash' && read && !there)"],
  ],
  ["a step of the tab's history that the user asked for counts as one of ours", 'lib/engine/browser.ts', ['if (k !== null && !theirs) ours.add(k);', 'if (k !== null) ours.add(k);']],
  ['mail Gmail never said it had archived is back in the inbox on our screen although all of the inbox stands on one page, without it', 'lib/engine/inbox.ts', ['    if (this.isMissing(id)) return false;\n', '']],
  ["mail counts as archived though Gmail did not take the press, because the user went to Gmail's list of all mail (g a) right after it", 'lib/engine/away.ts', ['const ours = isOurs(way, at) && !this.isTheirs();', 'const ours = isOurs(way, at);']],
  ["Gmail is told to come back in the moment of a press after which it leaves by itself: that is lost on it, and its list of all mail comes up later", 'lib/engine/away.ts', ['!!stay && !this.isHeld(way) && (', '!!stay && (']],
  ["an email the user goes to by one of Gmail's own ways is taken off the screen for a change that waited for the notice of the one before", 'lib/engine/act/act.ts', ['if (other && w.id !== loop.shown() && !job.sent) {', 'if (other && w.id !== loop.shown() && !job.sent && !answers.unheard()) {']],
  // The label menu that comes back by itself, and whose it is (menu.ts).
  ['the menu that came back by itself is hidden the way Gmail does it: opened after that it is open and not to be seen, and the next press only closes it', 'lib/engine/menu.ts', ['    if (p.closed) return;\n', "    if (p.closed) return void (stands(menu) && menu.style.setProperty('display', 'none'));\n"]],
  ['the menu that comes back by itself is in sight', 'lib/engine/menu.ts', ["    menu.setAttribute(AWAY, '');\n    this.put.set(menu, p);\n", '    this.put.set(menu, p);\n']],
  ['a menu that came and went between two looks is not put away: it comes back in sight', 'lib/engine/menu.ts', ['    for (const m of labelMenus(this.env.doc)) if (!at.before.has(m)) this.its.set(at.button, m);\n', '']],
  ['a menu that stands there from other mail is taken for the right one after a while, whatever it says', 'lib/engine/menu.ts', [' && this.mail.get(m) === at.mail', '']],
  ['a menu that shows only what was looked for in it is taken for all the labels there are', 'lib/engine/menu.ts', [' || filterBox(m)?.value', '']],
  ['right after a label the menu is taken as it stands there, saying how things stood before it', 'lib/engine/menu.ts', ['    if (ms && at?.menu) this.mail.delete(at.menu);\n', '']],
  ['a menu that is not drawn anew for other mail is waited for in vain', 'lib/engine/menu.ts', ['    return old.length > 0 && ms >= (own', '    return !old.length && ms >= (own']],
  ["the user's press on Gmail's button closes the menu we have open there: nothing comes of it", 'lib/engine/menu.ts', ['    if (this.use) this.end();\n    const menu', '    if (this.use) this.lift();\n    const menu']],
  ["the user's press closes the menu that had to be left open while a syllable was put together: nothing comes of it", 'lib/engine/menu.ts', ["      this.shut(menu, p);\n      p.lent", '      p.lent']],
  ["a menu the user opened with a key of Gmail's stays out of sight, where we had it open before", 'lib/engine/menu.ts', ['    this.others();\n', '']],
  ['the same where nothing tells which of the menus that stand there it is', 'lib/engine/menu.ts', ['    const guess = !labelMenu(doc) && ', '    const guess = false && ']],
  ["the menu the user opened with a key of Gmail's has the focus nowhere: what they type for its filter box goes to Gmail's keys", 'lib/engine/menu.ts', ['      if (stands(m)) enter(filterBox(m)!);\n', '']],
  ["the mouse went down on Gmail's button and up elsewhere: the menu that stands there stays in sight, with nothing in it doing anything", 'lib/engine/menu.ts', ["      p.lent = null;\n      menu.setAttribute(AWAY, '');\n", '      p.lent = null;\n']],
  ["the user's own menu, closed and back by itself, is taken for open: no label is made any more", 'lib/engine/menu.ts', ["labelButtons(doc).some((b) => menuSays(b) !== 'closed')", 'true']],
  ['as the engine stops, the menus that were put away come into sight', 'lib/engine/menu.ts', ["      menu.style.setProperty('visibility', 'hidden');\n", '']],
  ['as the engine stops, the menu that is on its way comes into sight', 'lib/engine/menu.ts', ["    for (const at of pressed) if (at?.button.isConnected && menuSays(at.button) === 'open') press(at.button);\n", '']],
  ['for a look at the email being read Gmail is taken away from it', 'lib/engine/peek.ts', ["  if (!job.trip && w.at === 'reader' && w.id === job.id && loop.shown() === job.id) return over([seenIn(w.view, job.id, tools, true)]);\n", '']],
  ['a look at the email being read goes by the labels its row had', 'lib/engine/peek.ts', [', ...(reading && { labels: head.labels })', '']],
  ['on the stand-in page Gmail leaves an email by itself though it was told in good time to go somewhere else', 'lib/fakepage/page.ts', ['    else this.departing = null;\n', '']],
  // What the user changes with Gmail itself (hands.ts, answers.ts).
  ["an Undo that comes while two changes wait for one is taken for the first one's", 'lib/engine/answers.ts', ['      return this.lapse(first.cmd);\n', '']],
  ["an Undo on offer for something nobody here heard of is passed over: z takes back an older change of ours", 'lib/engine/answers.ts', [' ?? this.byHand({ op: AWAY, ids: [], only: true });', ';\n    if (!t) return;']],
  ["Gmail's Undo for a change of the user's own is gone, and nobody says so", 'lib/engine/answers.ts', ["    if (cmd < 0) this.loop.say({ type: 'lapsed', cmd });\n", '']],
  ['a notice that comes too late for a change of ours counts as something the user did', 'lib/engine/answers.ts', ['    if (!first && !second && !theirs && this.loop.env.now() < this.overdue) {\n      this.overdue = -Infinity;\n      for (const t of this.told) delete t.loose;\n      return;\n    }\n', '']],
  ['an email Gmail leaves by itself, for what the user did to it with a key of its own, counts as left by them', 'lib/engine/hands.ts', ['    if (!d || d.labels || !d.ids.includes(id) || d.at < since) return !!this.did && !this.did.stays && this.did.ids.includes(id) && this.did.at >= since;\n', '    if (since) return false;\n']],
  ['what Gmail did for the user with no notice for it is not seen in its list', 'lib/engine/hands.ts', ['    if (!d || d.labels || !changeOf(d.op)?.gone || !d.ids.some((id) => gone.includes(id) && !this.parts.answers.takesOut(id, d.at))) return;\n', '    if (gone) return;\n']],
  ["what the user did is told after the rows that show it, and so changes nothing: z passes it over", 'lib/engine/gmailPort.ts', ['    this.byHand.witness(drawn.gone);\n    this.out.push(...rows);\n', '    this.out.push(...rows);\n    this.byHand.witness(drawn.gone);\n']],
  ['a button counts as pressed when the mouse goes up beside it', 'lib/engine/hands.ts', ['if (at && !e.button && this.pressable(e.target) === at) ', 'if (at && !e.button) ']],
  ["the engine's own presses count as the user's", 'lib/engine/hands.ts', ['        if (!(isOurs(e) && this.parts.working())) fn(e as T);', '        fn(e as T);']],
  ["what the engine presses for the user in a view of Gmail's own does not count as theirs", 'lib/engine/hands.ts', ['        if (!(isOurs(e) && this.parts.working())) fn(e as T);', '        if (!isOurs(e)) fn(e as T);']],
  ["the user's click on Gmail's own Undo is not heard", 'lib/engine/hands.ts', ['    if (offer?.link.contains(at)) return this.undone(offer);\n', '']],
  ["Gmail's key for its Undo is not heard", 'lib/engine/hands.ts', ['      if (!undoLink(env.doc) && notice(env.doc)) return this.undone(this.z.offer);\n', '']],
  ['the x of a label at the subject is not heard', 'lib/engine/hands.ts', ["    if (at.closest('.hO')) this.unlabelled(id, at);\n    else if", '    if']],
  ['a star that is clicked at the subject is not heard', 'lib/engine/hands.ts', ['    else if (headStars(view).some((star) => star.contains(at))) this.starred(id, headStars(view));\n', '']],
  ["a key of Gmail's counts as done when it is pressed, also where Gmail's keys are turned off", 'lib/engine/hands.ts', ["    if (op && ids.length) this.begin(op === 'away'", "    if (op && ids.length) this.tell(op === 'away'"]],
  ["Gmail's own Back right after a key that did nothing counts as Gmail leaving the email for that key", 'lib/engine/hands.ts', ['    // (Anything else ends what was begun: Back is no answer of Gmail\'s to a key pressed before it.)\n    this.next();\n', '']],
  ["the reader's Mark as unread is not heard", 'lib/engine/hands.ts', [", 2: { type: 'read', on: false } };", ' };']],
  ["a row's own buttons in a view of Gmail's are not heard", 'lib/engine/hands.ts', ["      if (act) this.made(act === 'archive' ? ARCHIVE : act === 'trash' ? TRASH : { type: 'read', on: act === 'read' }, [id]);\n      else if (star)", '      if (star)']],
  ['a label that is moved to counts as moved to for mail that goes to one of the tabs of the inbox too', 'lib/engine/hands.ts', ["return CATEGORIES.has(item.getAttribute('title') ?? '') ? null : 'away';", "return 'away';"]],
  // Gmail does what no command of ours stands for, to conversations chosen in our list (act/gmails.ts).
  ['conversations that are no rows of the page Gmail has on show are left out, and nobody is told', 'lib/engine/act/gmails.ts', ['    if (left) this.say(wordsFor(d.act, left));\n', '']],
  ["Gmail's button is pressed with other rows ticked too", 'lib/engine/act/gmails.ts', ['    const right = this.ticks.exactly(list, rows);\n', "    const right = rows.every((r) => r.el.classList.contains('x7')) || this.ticks.exactly(list, rows);\n"]],
  ["it is asked for while Gmail's notice for a change of ours is still to come: that one's Undo is taken for its", 'lib/engine/gmailPort.ts', ['this.gmails.turn(w, (!job || job !== this.begun) && !this.answers.unheard())', 'this.gmails.turn(w, !job || job !== this.begun)']],
  ["Gmail's menu stays where Gmail puts it, and not where the user pressed", 'lib/engine/act/gmails.ts', ['    stand(menu, left, top);\n', '']],
  ["Gmail's menu is seen where Gmail puts it, before it stands where the user pressed", 'lib/engine/act/gmails.ts', ["    if (!d.over) this.env.doc.documentElement.setAttribute(PLACING, d.act === 'row' ? '' : 'corner');\n", '']],
  ["Gmail's menu runs out of the window where there is no room under the place that was pressed", 'lib/engine/act/gmails.ts', ['    const top = under + m.height > view.innerHeight - GAP && a.top - gap - m.height >= GAP ? a.top - gap - m.height : under;\n', '    const top = under;\n']],
  ["the ticks are taken off while Gmail's menu for them is still open", 'lib/engine/act/gmails.ts', ['    return this.doing?.begun ? this.doing : null;\n', '    return this.doing?.begun && !this.doing.menu ? this.doing : null;\n']],
  ["a change of ours to other rows is told Gmail while the rows for its own menu are being ticked", 'lib/engine/gmailPort.ts', ['    if (this.gmails.turn(w, (!job || job !== this.begun) && !this.answers.unheard())) return this.meanwhile(w);\n', '    this.gmails.turn(w, (!job || job !== this.begun) && !this.answers.unheard());\n']],
  ["mail that is to be muted is not muted: Gmail's menu stays open", 'lib/engine/act/gmails.ts', ['      pick(item);\n', '']],
  // What the user presses in Gmail right before a change of ours, or twice (hands.ts, answers.ts).
  ["a change of ours is told Gmail while the Undo for what the user has just pressed is still to come: that Undo is taken for ours", 'lib/engine/answers.ts', ['    return this.waiting().length > 0 || this.begun();', '    return this.waiting().length > 0;']],
  ["the x of a label that did nothing counts as done once a label of ours is on that email: z is about the x", 'lib/engine/answers.ts', ['    this.ended();\n', '']],
  ["the reader's Archive pressed twice is two changes: z finds no Undo for the second", 'lib/engine/hands.ts', ['    if (this.parts.answers.isParting()) return void (this.did && (this.did.again = true));\n', '']],
  ["the second Undo Gmail gives for the reader's Archive, pressed twice, is taken for another change", 'lib/engine/hands.ts', ['    if (!d && did?.again && did.at >= from) {', '    if (!d && did?.again && !did) {']],
  ["what is seen a moment after the user pressed it counts as made then: z takes it for newer than a change of ours in between", 'lib/engine/answers.ts', ['...(stamp === undefined ? {} : { stamp }), ', '']],
  ["z right behind one of Gmail's keys is about an older change of ours: nothing has shown yet of what the user pressed", 'lib/engine/gmailPort.ts', ['this.byHand.admit() ||', 'false ||']],
  ["Gmail leaving an email it has up for a label of ours counts as its word on the label, also where the user pressed Archive there", 'lib/engine/act/byId.ts', ['    if (trip.left && change.parts) answers.took(told);\n', '    if (trip.left) answers.took(told);\n']],
  // ---- found by random use of the whole ----
  ['the first page of several, empty for a moment as all of its rows were archived, is taken for an empty inbox', 'lib/engine/inbox.ts', ['const whole = !this.emptied && this.whole(view, rows)', 'const whole = this.whole(view, rows)']],
  ["that the user leaves the email counts as Gmail showing that it took the press before", 'lib/engine/answers.ts', [' && !p.led && ', ' && ']],
  ["Gmail's Back button counts as Gmail leaving the email by itself", 'lib/engine/hands.ts', ['    if (act === BACK) this.parts.answers.led();\n', '']],
  ['g i counts as Gmail leaving the email by itself', 'lib/engine/gmailPort.ts', ['    this.answers.led();\n', '']],
  ["the browser's Back a while after a press counts as Gmail leaving the email by itself", 'lib/engine/answers.ts', [' && this.loop.env.now() - p.told.at <= ITSELF_MS', '']],
  ['a star taken off in a row that left the list counts as one that could not be taken off, where the user had gone to an email by then', 'lib/engine/act/star.ts', ['(wanted || offInRow.has(job.cmd))', '(wanted || !!taking.get(job))']],
  ['a menu of Gmail closes while the focus is lent: what it was lent to keeps it, and hears the next key', 'lib/engine/press.ts', ['    if (focused(doc) !== was) return focused(doc)?.blur();\n', '']],
  // The first moments of an email, and the last ones of a press after which Gmail leaves it (act/reader.ts, away.ts; live rounds 13 and 14).
  ['mail that was marked as read by its id a moment ago is unread again later than it can be', 'lib/engine/act/reader.ts', ['  return wasRead ? 0 : FRESH_MS', '  return FRESH_MS']],
  ['mail nobody ever saw a row of counts as read: Mark as unread is pressed too soon', 'lib/engine/act/reader.ts', ['inbox.row(id)?.facts.unread === false;', '!inbox.row(id)?.facts.unread;']],
  ["the user marks an email as unread the moment it is up: the time it is up is not known, and Gmail does not take it", 'lib/engine/gmailPort.ts', ['      this.upAt = this.env.now();\n', '']],
  ['the menu is opened twice where the mail stands just as the mail before did, though its button says that it was drawn', 'lib/engine/menu.ts', ['(open && at.stood.has(m)) || ', '']],
  ['as the engine stops, Gmail is told to come back in the moment of the press, which is lost on it', 'lib/engine/away.ts', ['    if (way && this.isHeld(way)) this.loop.env.after(HOLD_MS, () => isOurs(way, this.at) && this.send(way));\n    else if', '    if']],
  // An inbox that Gmail splits into tabs or sections (parted.ts, sweep.ts, glance.ts).
  ["an inbox with tabs is taken for one list: the mail of the other tabs is not in ours", 'lib/engine/parted.ts', ["  if (view.querySelector('[role=\"tablist\"]')) return 'tabs';\n", '']],
  ["an inbox with sections is taken for one list, in the order of its sections", 'lib/engine/parted.ts', [").length > 1 ? 'sections' : null", ").length > 99 ? 'sections' : null"]],
  ["with sections the count is looked for in the first one alone, also where that is empty", 'lib/engine/dom.ts', ['    if (from != null && to != null) return { from, to, total: total ?? null };\n', '    return from != null && to != null ? { from, to, total: total ?? null } : null;\n']],
  ["rows of a list that is not on show count as rows of the inbox's list", 'lib/engine/dom.ts', [".filter((tr) => tr.closest<HTMLElement>('.ae4')?.style.display !== 'none')", '']],
  ["the pages of the search count as the whole inbox though its first page was not read once more: a row that moved up meanwhile is taken for gone", 'lib/engine/sweep.ts', ['    if (s.n === 1) return this.whole(', '    if (s.n >= 1) return this.whole(']],
  ["the first page of the search was read once more, and that Gmail counts otherwise by now is not minded", 'lib/engine/sweep.ts', ['    if (still && total === first.total && s.rows.size === s.to) {', '    if (still && s.rows.size === s.to) {']],
  ["where Gmail does not count, mail that was not found once is taken for gone", 'lib/engine/sweep.ts', ['      if (total !== null || agree || !this.inbox.misses(s.rows)) return', '      if (total !== null || agree || s.rows.size) return']],
  ["a search that has no end is gone through again and again", 'lib/engine/scan.ts', ["    job.capped = came === 'capped';\n", '']],
  ["a further page of a search is waited for in vain where it comes up in the view of the first", 'lib/engine/away.ts', [" || way.past.has(first ?? '')", '']],
  ["Gmail's own list is not loaded afresh after the search was read", 'lib/engine/scan.ts', ['    // Gmail\'s own list, whose rows are changed in place, is loaded afresh once it is free.\n    this.loop.freshen();\n', '']],
  ["the look for new mail does not give way to what the user asks for", 'lib/engine/glance.ts', ['    if (waited || this.behind.box.isBusy()) {', '    if (this.behind.box.isBusy()) {']],
  ["the look for new mail gives way for good", 'lib/engine/glance.ts', ['    if (waited || this.behind.box.isBusy()) {\n      this.due = true;', '    if (waited || this.behind.box.isBusy()) {']],
  ["Gmail's count of a moment ago has the whole inbox read", 'lib/engine/glance.ts', ['    if (this.loop.env.now() - now.since < DOUBT_MS) return;\n', '']],
  ["that Gmail counts otherwise than we do over the search is not minded", 'lib/engine/glance.ts', ['    this.end(trip);\n    this.inbox.outdated();', '    this.end(trip);']],
  ["a new row in Primary is not heard of until the next look", 'lib/engine/inbox.ts', ['    if (odd) this.wonder();\n', '']],
  ["mail of another tab that was archived by its id is known to be in the inbox still: all of it is read again for that", 'lib/engine/inbox.ts', ['    if (this.parted) this.all?.delete(id);\n    const', '    const']],
  ["mail that is back in Primary is only said once the search was looked at", 'lib/engine/inbox.ts', ['        if (strange.has(r.id)) continue;\n', '        continue;\n']],
  ["an Undo of Gmail's that nobody knows the change of brings mail of another tab back, and our list does not hear of it", 'lib/engine/hands.ts', ['      this.parts.unknown();\n', '']],
  ["our screen stands in front of another tab of Gmail's until that has a view of its own", 'lib/engine/gmailPort.ts', ['    if (this.inbox.parted && isCategory(this.env.hash())) return false;\n', '']],
  ["a mail that was archived here and brought back elsewhere is taken out of our list by the next change to it, though all of the inbox was read since", 'lib/engine/sweep.ts', ['    this.answers.witness({ news: rows, gone: [] });\n', '']],
  ["the same, where the first page of the search was looked at since", 'lib/engine/glance.ts', ['      this.answers.witness({ news: rows, gone: [] });\n', '']],
  ["the user presses the Undo that still stands in the notice of the change before, and nobody here knows what it was for: that change counts as done", 'lib/engine/answers.ts', ['    this.standing = this.offer;\n', '']],
  ['mail that was brought back and has left the inbox again since is back in it on our screen, though all of the inbox was read since', 'lib/engine/peek.ts', ["    if (op.type === 'inbox' && read && !there) continue;\n", '']],
  // ---- a page of a search ("View all") ----
  ["whichever page of a search is asked for, the first one is read", "lib/engine/search.ts", ["(job.page ?? 1) > 1 ? `/p${job.page}` : ''", "''"]],
  ["a page after the last one of a search is taken for the page that Gmail shows in its place", "lib/engine/search.ts", [" || (job.page > 1 && count!.from === 1)", ""]],
  ["a page of a search is told of without what Gmail says of how many there are", "lib/engine/search.ts", ["...(page && { page })", "...(page && { page: { ...page, total: null } })"]],
  ["the rows of the pages before are let go of while they stand on the screen", "lib/engine/search.ts", ["if (this.paged?.list !== job.list) this.paged =", "this.paged ="]],
  ["the rows of another label's pages are kept as if they were on the screen", "lib/engine/search.ts", ["if (this.paged?.list !== job.list) this.paged =", "this.paged ??="]],
  ["the rows of Home are let go of while a big label is read", "lib/engine/search.ts", ["new Set([...this.once, ...(this.paged?.ids ?? [])])", "new Set(this.paged?.ids ?? this.once)"]],
  ['mail of the inbox counts as archived when a search of the inbox alone finds it: Gmail writes "Inbox" on none of those rows', 'lib/engine/dom.ts', ['  if (!onlyInbox || rows.some((r) => r.facts.inbox)) return rows;', '  if (rows) return rows;']],
  ['mail that has left the inbox counts as in it when a search of the inbox alone still finds it, though its neighbours say "Inbox"', 'lib/engine/dom.ts', ['  if (!onlyInbox || rows.some((r) => r.facts.inbox)) return rows;', '  if (!onlyInbox) return rows;']],
  ["one of Gmail's categories counts as a label on a page in another language", 'lib/engine/dom.ts', ['|category/[a-z]+)$`', ')$`']],
  ["Gmail's address runs through all pages of the inbox each time it comes back from something else", 'lib/engine/whole.ts', ['    if (left <= 0) return false;', '    if (left <= WHOLE_MS) return false;']],
  ["what changed on a further page while Gmail showed something else is not seen before the user asks for a refresh", 'lib/engine/whole.ts', ['      this.due();\n', '']],
  ["the first page is trusted however long ago the whole inbox was read", 'lib/engine/whole.ts', ['since + WHOLE_MS - this.env.now()', 'WHOLE_MS']],
  ["the whole inbox is read a second time for the same trip, though it was read since", 'lib/engine/gmailPort.ts', ['        if (this.inbox.isKnown()) this.whole.done();\n', '']],
  ["back from something else of Gmail's its first page is not loaded afresh", 'lib/engine/gmailPort.ts', ['      if (this.whole.returned()) this.want = true;', '      if (this.whole.returned()) this.want ||= false;']],
  ["Gmail draws the star in the head of an email once more as it was, and that is seen", 'lib/engine/headStar.ts', ['    this.draw(stars, wrong, h.right);\n', '']],
  ["a star in the head that Gmail takes off again for good goes on looking as if it were on", 'lib/engine/headStar.ts', ['    } else h.other ??= this.env.after(STAYS_MS, () => this.drop());', '    }']],
  ["a star in the head that the user changes anew looks as it was for a moment more", 'lib/engine/headStar.ts', ["    const key = (e: Event): void => void ((e as KeyboardEvent).key === 's' && this.drop());", '    const key = (): void => {};']],
  ["the same, where it is clicked", 'lib/engine/headStar.ts', ["      if ((e.target as Element | null)?.closest?.('span.T-KT')) this.drop();\n", '']],
  ["the other messages' stars are drawn as the one that changed", 'lib/engine/headStar.ts', ["      if (!wrong.includes(n)) star.removeAttribute(STAR);\n      else if", '      if']],
  ["what holds the star in the head stays on Gmail's page when bundles are switched off", 'lib/engine/gmailPort.ts', ['    this.headStar.stop();\n', '']],
  ["the user is in the second of two Move to menus that stand there, and a label is put on over it", 'lib/engine/dom.ts', ['  return all.find((m) => m.contains(doc.activeElement)) ?? all[0] ?? null;', '  return all[0] ?? null;']],
  ["a button of Gmail's whose first name is there and empty is not known for Reply", 'lib/engine/draft.ts', ["button.getAttribute('aria-label') || button.getAttribute('data-tooltip') || ''", "button.getAttribute('aria-label') ?? button.getAttribute('data-tooltip') ?? ''"]],
  ["the user presses Gmail's Back while its labels are read: the email stays the one being read until the menu is done with", 'lib/engine/gmailPort.ts', ["    if (this.job?.type !== 'open' && this.job?.type !== 'close') this.track(w);\n", '']],
  ['an email under all mail that Gmail is to leave, and leaves only seconds after it came up, is taken for staying: the next key is told over it, and the user is said to have left it', 'lib/engine/answers.ts', ["cleanHash(env.hash()).startsWith('all/') ? Math.max(PART_MS, this.loop.upSince() + FIRST_ALL_MS - env.now()) : PART_MS", 'PART_MS']],
  ["on Home the user goes back from an email that Gmail had left for Mute a moment before: it is taken for Gmail's doing once more, and the email comes up again", 'lib/engine/hands.ts', ['    if (this.did) this.did.stays = true;\n', '']],
  ["nobody hears that the Undo the user pressed was for one of two changes", 'lib/engine/hands.ts', ['      answers.pressed(at);\n', '']],
  ["an Undo that comes while something the user pressed has shown nothing yet is taken to be for our change", 'lib/engine/answers.ts', ['if (first && (more.length || this.untold())) {', 'if (first && more.length) {']],
  ["Gmail's Back button right behind the x of a label and z is taken for Gmail leaving by itself: the email comes up again", 'lib/engine/hands.ts', [', ...(d.labels ? { stays: true } : {}) };', ' };']],
  ["a draft thrown away among Gmail's drafts is taken for a conversation that was deleted: it is gone from our list", 'lib/engine/hands.ts', ['if (op === TRASH && (inDrafts(at) || inTrashOrSpam(at))) return;', 'if (op === TRASH && inTrashOrSpam(at)) return;']],
  ["it is not said that Gmail did nothing of what the user pressed: whose Undo it was stays open for good", 'lib/engine/hands.ts', ['    this.doing = null;\n    answers.turnedOut(d, null);\n', '    this.doing = null;\n']],
  ["it is not said what became of what the user pressed, once Gmail shows it: whose Undo it was stays open", 'lib/engine/answers.ts', ['    if (cmd !== null) e.cmds.push(cmd);\n', ''], ['    if (e.pressed) this.perhaps(e);\n', '']],
  ["whose Undo it was counts as settled, though it is yet to be seen what became of what the user pressed", 'lib/engine/answers.ts', [', ...(untold ? { open: true } : {}) });', ' });']],
  // The search for Home before the inbox is read, as a tab starts (search.ts, scan.ts).
  ["a search Gmail leaves for its inbox, which it has only just loaded, is not made again", 'lib/engine/search.ts', ['if (trip.over && !this.came', 'if (!trip && !this.came']],
  ['such a search is made again without end', 'lib/engine/search.ts', [' && this.sent < SENDS && ', ' && ']],
  ['a search is made again although the user has taken Gmail somewhere else', 'lib/engine/search.ts', [' && pageOf(this.loop.env.hash()) === 1) {', ') {']],
  ["a search Gmail leaves for its inbox is made again also later in the tab's life, when that is the user's doing", 'lib/engine/search.ts', ['if (trip.over && !this.came && ', 'if (trip.over && ']],
  ['the first page is loaded afresh before the further ones although the tab has only just started, with a search', 'lib/engine/scan.ts', ['      if (!this.waits() && !this.young(job, w.view) && !this.spares(job)) this.press', '      this.press']],
  ['the rows a tab started with are given as read for the asking', 'lib/engine/scan.ts', ['(job.old ? [] : ids(job.first))', 'ids(job.first)']],
  ['a read that was cut short says nothing of the first page, although that was loaded afresh for it', 'lib/engine/scan.ts', ['...(job.old ? [] : ids(job.first)), ...job.more', '...job.more']],
  ['a first page that has stood for a while counts as just loaded', 'lib/engine/scan.ts', [' && this.loop.env.now() - homeAt <= YOUNG_MS)', ')']],
  ['every first read of a tab leaves the Refresh out', 'lib/engine/scan.ts', ['(this.sought() && ', '(']],
  ['nobody hears that an inbox was too long to be read to its end', 'lib/engine/scan.ts', ['this.answer(job, all, complete, !complete && this.isLast(job));', 'this.answer(job, all, complete);']],
  ['a read that is made again in a moment is said to be all there is', 'lib/engine/scan.ts', ['    return job.capped || this.tries > MAX_RETRIES;', '    return true;']],
  ['of an inbox in tabs that is too long nobody hears how long it is', 'lib/engine/scan.ts', ['    if (sweep) return { total: sweep.first?.total ?? null, size: sweep.first?.ids.length ?? 0, ...most };\n', '']],
  // Gmail's menus that a key or a button of ours opens (act/gmails.ts, press.ts).
  ['the focus Gmail gives its menu within the press is put back: no key does anything in Move to, Escape neither', 'lib/engine/act/gmails.ts', ['      pressToOpen(button);', '      press(button);']],
  ["Gmail writes its own place on its menu once more, and it is seen there until the next look", 'lib/engine/act/gmails.ts', ['const put = (): void => (d.before!.open(menu) ? this.put(d, menu) : this.look());', 'const put = (): void => (d.before!.open(menu) ? undefined : this.look());']],
  ["a menu that Gmail does not give the focus has no keys", 'lib/engine/act/gmails.ts', ['    if (!menu.contains(this.env.doc.activeElement)) enter(filterBox(menu) ?? menu);\n', '']],
  ["a menu that is closed keeps the focus", 'lib/engine/act/gmails.ts', ['      if (d.menu.contains(has)) has!.blur();\n', '']],
  ["a press for a menu leaves the focus wherever Gmail puts it, in a menu or not", 'lib/engine/press.ts', ["(at) => !!at?.closest('body > [role=\"menu\"], body > [role=\"dialog\"], body > [role=\"alertdialog\"]')", '() => true']],
  ["nobody looks for Gmail's button again once the rows are ticked: its menu comes later than it could", 'lib/engine/act/gmails.ts', ['      this.soon();\n      return true;\n    }\n    d.before', '      return true;\n    }\n    d.before']],
  // An email no list has shown, and what it says of itself (ownHead.ts).
  ["an email no list has shown is taken for one of the inbox whatever list of Gmail's it was opened in", 'lib/engine/ownHead.ts', [" || !cleanHash(this.loop.env.hash()).startsWith('inbox/')) return;", ') return;']],
  ['its chip counts although all of the inbox was read without it', 'lib/engine/ownHead.ts', ['!inbox.row(id) && inbox.has(id) === null', '!inbox.row(id)']],
  ['its chips are not looked at any more once it is up', 'lib/engine/ownHead.ts', ['    if (this.due === w.id || (this.guessed === w.id && this.says?.id === w.id)) this.tell(w.id);\n', '']],
  ['it is said to be in the inbox before our list can be there', 'lib/engine/ownHead.ts', [' || !this.ready()) return;', ') return;']],
  ["where the user has just taken Gmail counts as an errand of ours: a tab loaded again there begins at the inbox", 'lib/engine/away.ts', ['return this.way && isOurs(this.way, this.at) && !this.isTheirs() ? this.at : null;', 'return this.way ? this.at : null;']],
  ['Gmail comes back from an errand while the tab is loaded again, and the tab begins at a page of search results', 'lib/engine/away.ts', ['return this.errand ?? (this.sent === this.at ? null : this.sent);', 'return this.errand;']],
  ['a tab the user loads again where Gmail once was for us begins at the inbox', 'lib/engine/away.ts', ['(this.sent === this.at ? null : this.sent)', 'this.sent']],
  // The user goes somewhere by a link of Gmail's while Gmail is behind our list (away.ts).
  ['a click on "Inbox" in the middle of a search of ours leaves two steps in the tab\'s history that lead nowhere', 'lib/engine/away.ts', ['if (pageOf(at) === 1 && this.loop.env.atop() && !this.loop.env.held()) {', 'if (false) {']],
  ['the next thing is asked of Gmail before it is back past the step of that click', 'lib/engine/away.ts', ['      if (way.hop && this.loop.env.steps.at() === way.hop.from) return true;\n', '']],
  ['Gmail is told to go back past that step at every look until it is', 'lib/engine/away.ts', ['      way.hop.told = true;\n', '']],
  ["the browser's Back brings the user to the list of a search of ours", 'lib/engine/gmailPort.ts', ['    if (this.behind.isLeft()) this.behind.fetch();\n', '']],
  ['a search of the user\'s own for the words of one of ours is taken from them', 'lib/engine/away.ts', ['this.lists.has(this.at) && this.isOurStep()', 'this.lists.has(this.at)']],
  // What a row that leaves the list shows (answers.ts).
  ['mail that was archived just before counts as deleted as its row leaves for that, with Gmail not having taken the delete', 'lib/engine/answers.ts', [" && !(t.op.type === 'trash' && this.archived.has(id))) this.saw", ') this.saw']],
  ['mail that was archived once and is back is never seen to be deleted by its row leaving', 'lib/engine/answers.ts', ['    for (const r of news) this.archived.delete(r.id);\n', '']],
  ["mail that was not in Trash as it was brought back is said to go there as the user presses Gmail's Undo for that", 'lib/engine/act/byId.ts', ["op.type === 'inbox' ? { type: 'inbox', from: at.trash ? 'trash' : 'archive' } : op", 'op']],
  ['mail that is not in the command is ticked with the rest in the list of a search', 'lib/engine/act/gather.ts', ['all.filter((r) => wanted.has(r.id))', 'all.filter(() => wanted.size > 0)']],
  ['those of a second page of the search are taken for told with the first', 'lib/engine/act/gather.ts', ['now.length < wanted.size', 'false']],
  ['an email asked for waits until many were archived in the list of a search', 'lib/engine/act/gather.ts', ['  if (job.hurried) return giveUp(true);\n', '']],
  ['a search for many is made though the user has taken Gmail somewhere else: the change goes one by one', 'lib/engine/act/gather.ts', ['return giveUp(pageOf(loop.env.hash()) === null || tools.taken(walk.since))', 'return giveUp()']],
  ['a search of ours writes over what the user types in the search box', 'lib/engine/act/gather.ts', ['behind.box.isBusy()', 'false']],
  ['a search that finds nothing is waited for to the end', 'lib/engine/act/gather.ts', ["  if (!all.length && [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim())) return giveUp();\n", '']],
  ['Gmail is not told of the email that is wanted while a change is made in the list of a search', 'lib/engine/gmailPort.ts', ["    if (this.job?.type === 'act' || this.job?.type === 'undo') {", "    if ((this.job?.type === 'act' && !this.job.among) || this.job?.type === 'undo') {"]],
  // What each sign of Gmail's proves (answers.ts).
  ["what Gmail shows of a change counts though the user has pressed something else about that mail since", 'lib/engine/answers.ts', ['      if (this.overlaid(t)) continue;\n', '']],
  ["what has shown of a change by the time that is known is forgotten", 'lib/engine/answers.ts', ['      if (!t.said && this.shown(t) && this.overlaid(t)) return void (t.late = true);\n', '']],
  ["that Gmail took its Undo of Mute is taken for the mail being back", 'lib/engine/answers.ts', ['(t.taken !== undefined && !t.shows.unsaid)', 't.taken !== undefined']],
  ["the user pressed that Undo: it is taken for the mail being back", 'lib/engine/hands.ts', ['o.only ? { unsaid: true } : {}, o.cmd', '{}, o.cmd']],
  ["mail that is not back after its Undo is looked up only once all the time for an answer is up", 'lib/engine/answers.ts', ['now - t.taken >= SLOW_MS) this.unshown(t)', 'false) this.unshown(t)']],
  ["the second of two notices is for something nobody heard of, though the first was for what the user had pressed", 'lib/engine/answers.ts', ['first || theirs ? undefined : this.second()', 'undefined']],
  ["what the user pressed in Gmail is forgotten as a change of ours is told, and its notice taken for ours", 'lib/engine/hands.ts', ['void (this.doing?.labels && (this.doing = null))', 'void (this.doing = null)']],
  ["a row that leaves for a change of ours shows that Gmail did what the user pressed before it", 'lib/engine/hands.ts', [' && !this.parts.answers.takesOut(id, d.at))) return;', ')) return;']],
  // A star in the head of the email that is up (act/star.ts).
  ["a star in the head that Gmail draws for a moment as it was is taken for what was asked for", 'lib/engine/act/star.ts', ['now >= saying.get(job)! + HOLDS_MS', 'true']],
  ["the row is gone to because a star in the head looks gone for a moment, and it waits there until the email is left", 'lib/engine/act/star.ts', ['    if (says && !holds) return;\n', '']],
  // A Refresh answers what Gmail was told before it (inbox.ts).
  ["a Refresh says that mail is not in the inbox which Gmail was told to bring back only after it was pressed", 'lib/engine/inbox.ts', ['if (at < since) this.returning.delete(id);', 'if (at) this.returning.delete(id);']],
  ["mail that did not come back is waited for though the list was loaded afresh since", 'lib/engine/inbox.ts', ['if (at < since) this.returning.delete(id);', 'if (at < 0) this.returning.delete(id);']],
  ["z between Gmail's Undo for a label the user took off at the subject and the subject showing it is told as another change, and that Undo is not pressed", 'lib/engine/hands.ts', ['const told = d.told ?? answers.byHand(', 'const told = answers.byHand(']],
  ["random use does not see that a row of ours says nothing of the tab Gmail has its mail in", 'lib/fakepage/screenRules.ts', ["  if (!may.includes(shown.join(' '))) fail(", "  if (shown.length > 1) fail("]],
  ['the copies Gmail keeps of ticked rows out of sight count as rows of the list of a search: its ticks never come out right', 'lib/engine/act/gather.ts', ['const list = rowsOnShow(view);', 'const list = view;']],
  ['a toolbar that is out of sight counts: there are two Archive buttons over a search, and none is pressed', 'lib/engine/dom.ts', [".filter((b) => inSight(b, view));\n  if (found.length > 1) found = found.filter((b) => isDrawn(b, view));", ".filter((b) => b.style.display !== 'none' && b.closest<HTMLElement>('.G-Ni')?.style.display !== 'none');"]],
  ['the count over a search is waited for, though its rows are all there', 'lib/engine/act/gather.ts', ['  if (!all.length) return;\n', "  if (!all.length || !view.querySelector('span.Dj .ts')) return;\n"]],
  ['Gmail is sent back from a search before the notice of what was done there is up', 'lib/engine/act/gather.ts', ['behind.backAfter(trip, () => answers.waits(told));', 'behind.backAfter(trip, () => false);']],
  ['a page of a search with none of the mail on it ends the search: the next page is not looked at', 'lib/engine/act/gather.ts', ['count.to === count.total || walk.page === PAGES', 'count']],
  ['the page before is taken for the next one of a search, as long as it is on show', 'lib/engine/act/gather.ts', ['    if (all.every((r) => walk.seen.has(r.id))) return;\n', '']],
  ['whether a search has a further page is said before its count is there', 'lib/engine/act/gather.ts', ['    if (!count) return;\n    if (count.to', '    if (!count) return giveUp();\n    if (count.to']],
  ['Archive is pressed for mail that is to come back into the inbox: nothing comes back', 'lib/engine/dom.ts', ["read: '1', unread: '2', inbox: '8' }", "read: '1', unread: '2', inbox: '7' }"]],
  ['the row of a conversation that Move to Inbox brings back in the list of a search is taken for one that left', 'lib/engine/act/gather.ts', ["  else if (job.op.type === 'inbox') inbox.comingBack(now.map((r) => r.id));\n", '']],
  // ---- an inbox in tabs or sections, after a Refresh of ours (inbox.ts, `standing`) ----
  ['an email that Gmail left unread shows as read for good in an inbox with tabs', 'lib/engine/gmailPort.ts', ['rows: this.inbox.standing(), complete: false, asked: false, apart: true', 'rows: [], complete: false, asked: false, apart: true']],
  ['a new mail of one tab is in our list before the search has said where it stands', 'lib/engine/inbox.ts', ['(this.all ? this.all.has(r.id) : !this.wondered.has(r.id))', 'true']],
  ['the rows of one part of an inbox put all of it into their order', 'lib/core/runner.ts', ['      if (ev.apart) return this.core.each(ev.list, ev.stamp, ev.rows);\n', '']],
  // One menu of Gmail's after another in the same page (came.ts, act/gmails.ts: came.test.ts, act/menus.test.ts).
  ['a menu Gmail keeps in its page does not come up again, where nothing but its class says that it was closed', 'lib/engine/came.ts', ['    if (written(menu) !== was.says) {', "    if (was.stood === 'no' && written(menu) !== was.says) {"]],
  ['a menu that is closed and transparent is taken for one that came', 'lib/engine/came.ts', ["    if (was.stood === 'clear') return false;\n", '']],
  ['a menu that is as it was before it was opened still counts as open', 'lib/engine/came.ts', [' || (this.changed.has(menu) && written(menu) === this.before.get(menu)!.says)', '']],
  ['a menu the press made counts as open though it has been transparent since', 'lib/engine/came.ts', ['else if (this.solid.has(menu)) return false;', '']],
  ["the label menu, on its way back, is taken for the one that was asked for", 'lib/engine/came.ts', ["Object.values(KNOWN).some((cls) => menu.matches(cls)) ? 'no'", "false ? 'no'"]],
  ['the menu that is known to be the right one is not taken where nothing is written on it', 'lib/engine/came.ts', ["return ms >= SURE_MS && is(menu, kind) === 'yes';", 'return false;']],
  ["a closed menu of Gmail's with no size counts as open", 'lib/engine/came.ts', ['(width > 0 && height > 0) || !drawn(doc)', 'width + height >= 0 || !drawn(doc)']],
  ["a press on Gmail's button that brought no menu is not made again", 'lib/engine/act/gmails.ts', ['if (d.button && now >= d.since + (AGAIN_MS[d.again] ?? Infinity)) {', 'if (d.button && now < d.since) {']],
  ["Gmail's button is pressed again although it says that its menu is open", 'lib/engine/act/gmails.ts', ["menuSays(d.button) !== 'open' && ", '']],
  ["Gmail's button is pressed again with other rows ticked by then", 'lib/engine/act/gmails.ts', ['!this.hands.busy && this.ticks.only(list, d.ids)) {', '!this.hands.busy) {']],
  ["the menu stands in the window's corner once the row that was pressed is drawn anew", 'lib/engine/act/gmails.ts', ['if (at && box && (box.width || box.height)) d.stood', 'if (at && box) d.stood']],
  ["Gmail's page is read all the time while its menu is waited for: every key of the user's waits", 'lib/engine/act/gmails.ts', ['      if (this.still()) this.soon();\n      else this.look();\n', '      this.look();\n']],
  ["nothing holds the menu at its place but what is written on it, which Gmail writes over", 'lib/engine/act/gmails.ts', ["  if (!menu.hasAttribute(PUT)) menu.setAttribute(PUT, '');\n", '']],
  ['a menu that comes to another size stays where there was no room for it', 'lib/engine/act/gmails.ts', ['this.env.sizes([menu], put), ', '']],
  ["a menu that is much too wide as it comes is seen, and far to the left of what was pressed", 'lib/engine/act/gmails.ts', [' || (menu.getBoundingClientRect().width > WIDE && this.env.now() < d.seenBy)', '']],
  ["a menu that stays so wide is never seen, and has the user's keys", 'lib/engine/act/gmails.ts', [', this.env.after(WIDE_MS, put)]', ']']],
  // What Gmail shows of an email that is not up any more, or still (hands.ts, gmailPort.ts: hands.test.ts, next.test.ts).
  ['the user took one label off and left the email: with no subject to read them at, all of its labels count as taken off', 'lib/engine/hands.ts', ['    if (!this.isUp(d.ids)) return;\n    const now', '    if (this.mail().join() !== d.ids.join()) return;\n    const now']],
  ["Gmail's Back button over an email from all mail does not end the reading while the next one is slow to come", 'lib/engine/gmailPort.ts', [' || this.lingers(at))', ')']],
  ['that the user left it is said once the list is in, and not at the press', 'lib/engine/gmailPort.ts', ["        if (!this.job.apart) this.say({ type: 'left' });\n        this.job.unknown = true;", '        this.job.unknown = this.job.apart;']],
  // What the user goes on from before it is up (act/called.ts, act/gmails.ts: act/called.test.ts).
  ['a menu that was called off before anything was pressed comes up later, and takes the keys', 'lib/engine/act/gmails.ts', ['    if (!d.before) {\n      this.drop();\n      return this.look();\n    }\n', '    if (!d.before) return;\n']],
  ["a menu that was called off after Gmail's button was pressed is let come up", 'lib/engine/act/gmails.ts', ['    if (!d.before) {\n      this.drop();', '    if (d) {\n      this.drop();']],
  ["a key pressed while a menu has the focus that nobody has seen goes to that menu", 'lib/engine/act/called.ts', ['      if (menu?.contains(e.target as Node | null)) this.instead(e, menu);\n', '']],
  ['Shift alone calls a menu off', 'lib/engine/act/called.ts', ['if (HELD.includes(e.key) || this.to.keeps(e)) return;', 'if (this.to.keeps(e)) return;']],
  ['a key that is held down calls off the menu it asked for', 'lib/engine/act/called.ts', ['if (!e.repeat) this.to.next', 'this.to.next']],
  ['a press of the mouse does not call a menu off', 'lib/engine/act/called.ts', ["    hear('mousedown', (e) => (this.to.heard(e), this.to.next(!inMenu(e.target))));\n", '']],
  ['a report of spam is called off by the next key', 'lib/engine/act/gmails.ts', ["const isMenu = (act: Doing['act']): boolean => act === 'snooze'", "const isMenu = (act: Doing['act']): boolean => act === 'spam' || act === 'snooze'"]],
  ['a change that waits for Gmail is given up for the next one', 'lib/engine/act/gmails.ts', ['if (this.doing && !this.doing.off && (isMenu(this.doing.act) || this.doing.over)) this.drop();', 'if (this.doing && !this.doing.off) this.drop();']],
  ["after Escape in the menu of a row Gmail is waited for as if something had been picked in it", 'lib/engine/act/gmails.ts', ['if (d.on !== null && !d.dismissed && ', 'if (d.on !== null && ']],
  // How long a menu may be looked at, and where Snooze's hangs for one row (act/gmails.ts: act/gmails.test.ts, lib/screen/rowMenu.test.ts).
  ['an entry of the menu of a row that is picked after some seconds brings a false word, and Snooze no times', 'lib/engine/act/gmails.ts', ['    d.until = now + RUN_MS;\n    if (d.before!.open(d.menu)) {', '    if (d.before!.open(d.menu)) {']],
  // The menu of the input tools, which is of another make (barMenu.ts: act/menus.test.ts).
  ['the menu of the input tools never opens: nothing in it says that it is one', 'lib/engine/barMenu.ts', ["body > ${TOOLS}:not([${OUR_MENU}]), div.G-atb div[role=\"menu\"]`)];", "div.G-atb div[role=\"menu\"]`)];"]],
  ['an input tool that Gmail has in its menu and does not show is in ours', 'lib/engine/barMenu.ts', ['        if (!onShow(theirs[i]!)) it.remove();\n        else if (can', '        if (can']],
  // What only the stand-in did (page.ts, tab.ts, lib/sim/sched.ts: lib/fakepage/faithful.test.ts).
  ["the stand-in: the browser's Forward with no step to go to makes an email behind the inbox the one that is read", 'lib/fakepage/page.ts', ['    if (this.tab.forward() === false) return;\n', '    this.tab.forward();\n']],
  ["the stand-in: Gmail's Undo of Move to Inbox leaves mail from Trash in the archive", 'lib/fakepage/page.ts', ["{ type: o.binned?.has(id) ? 'trash' : 'archive' }", "{ type: 'archive' }"]],
  ['the stand-in: a timer runs between a change of the page and those who watch it', 'lib/fakepage/page.ts', ['    if (this.sched.next) this.sched.next(fn);\n    else this.sched.after(0, fn);', '    this.sched.after(0, fn);']],
  ['the stand-in: a search has no more than its first page shows', 'lib/fakepage/page.ts', ["    if (list.startsWith(SEARCH)) return this.order.map((id) => this.box.get(id)!).filter(finds(list.slice(SEARCH.length)));\n", '']],
  // Gmail's keys turned off, and a list drawn anew under a menu (hands.ts, act/ticks.ts: hands.test.ts, act/gmails.test.ts, lib/app).
  ["a key of Gmail's that is turned off counts as done where the user leaves the email right after it: mail that is in the inbox is off our list", 'lib/engine/hands.ts', ['menu || this.parts.keysOff() || ', 'menu || ']],
  ["Gmail draws its list anew under its open menu: what is picked there is for nothing", 'lib/engine/act/gmails.ts', ['      if (!this.ticks.keep(list, d.ids)) this.soon();\n', '']],
  // What Gmail does itself to mail that is not on the page it has on show (act/far.ts: act/far.test.ts).
  ['Gmail is not sent to a further page for what it is to do itself to mail there', 'lib/engine/act/gmails.ts', ['} else if (this.far.go(d.ids, d)) return', '} else if (false as boolean) return']],
  ['Gmail is left on the further page where the user goes on before the menu is up', 'lib/engine/act/gmails.ts', ['    this.far.back();\n', '    if (d?.before) this.far.back();\n']],
  ['a menu comes for those of the rows that are on that page, and nothing is said of the others', 'lib/engine/act/far.ts', ['if (ids.every((id) => here.includes(id))) return { view, rows };', 'if (ids.some((id) => here.includes(id))) return { view, rows };']],
  ['the page after the one they are not on is not looked at', 'lib/engine/act/far.ts', ['.filter((p) => p >= 1 && (p - 1) * size < all.length)', '.filter((p) => p === 1)']],
  ['rows that stood one page lower than thought are looked for by their label no more', 'lib/engine/act/far.ts', ['...(key ? [searched(key)] : beside.map(page))', '...beside.map(page)']],
  ['the list that did not have them is taken for the next one', 'lib/engine/act/far.ts', ['if (said && !(this.was?.view === view && this.was.rows === here.join())) return', 'if (said) return']],
  ['rows that leave the further page for what was pressed are waited for there', 'lib/engine/act/far.ts', ['      if (any) return { view, rows };\n', '']],
  ['a page of the inbox Gmail was sent to for that is taken for one it was left at: no read of the inbox gets past it', 'lib/engine/away.ts', ['    if (pageOf(to) === null) this.lists.add(to);\n', '    this.lists.add(to);\n']],
  ['on a further page, where no notice comes, it is not seen that Gmail did it', 'lib/engine/act/gmails.ts', ['      if (d.far && (this.hands.busy || d.unheard)) this.left(d, list);\n', '']],
  ['an inbox that Gmail splits is gone through by the pages of its first tab', 'lib/engine/act/far.ts', ['p === 1 ? ALL_HASH : parted ? `${ALL_HASH}/p${p}` : pageHash(p)', 'pageHash(p)']],
  ['a folder picked in Move to by its name and Enter, for mail on a further page, leaves that mail in our list', 'lib/engine/act/gmails.ts', ['    d.unheard = d.far && !d.dismissed && !this.hands.picks && !dialogUp(this.env.doc);\n', '']],
  ['a page that does not come is waited for without end', 'lib/engine/act/far.ts', ['    return trip.late ? false : null;\n', '    return null;\n']],
  // The layout switched while Gmail is away for us (away.ts: gather.test.ts), and what the stand-in says of an email on its way out (visit.test.ts, hands.test.ts).
  ["the inbox's list, built anew for another layout as Gmail is on its way to a search for us, is taken for the list of that search", 'lib/engine/away.ts', ["    if (this.way && !this.way.over && !this.way.view && home && !home.isConnected && isList(view)) return 'inbox';\n", '']],
  ['the stand-in: an email asked for once more on its way out is one that nobody asked for', 'lib/fakepage/page.ts', [' && !this.onceMore) this.wanted = null;', ') this.wanted = null;']],
  ["the stand-in: an email stays the one being read while Gmail's address is that of its list", 'lib/fakepage/page.ts', ['    return this.opened !== null && /^inbox(?:\\/p\\d+)?$/.test(cleanHash(this.address));', '    return false;']],
  ['a menu called off while Gmail is on its way to a further page: the user is told that it could not be done, for the browser tells of the way back at once', 'lib/engine/act/gmails.ts', ['    const d = this.doing;\n    this.doing = null;\n    if (d) this.hands', '    const d = this.doing;\n    this.far.back();\n    this.doing = null;\n    if (d) this.hands']],
  // A star that comes off where several kinds are in use (act/turns.ts, act/star.ts: turns.test.ts).
  ["a star of which Gmail's key made another kind is left at that until the inbox was read", 'lib/engine/act/star.ts', ["    if (came === 'next') t = t.did === 'key' ? did('tick', CURSOR_MS, false) : did('menu', 0, true);\n    else if", '    if']],
  ["Gmail's key is pressed once more before the star has changed: one too many, and the mail has a new star", 'lib/engine/act/star.ts', ["    if (came === 'next') t = t.did === 'key' ? did(", "    if (came === 'next' || came === 'same') t = t.did === 'key' ? did("]],
  ['a star that came all the way round goes round once more, and once more', 'lib/engine/act/turns.ts', ["    if (this.faces.includes(face)) return 'round';\n", '']],
  ['a star that came all the way round is not left alone before the next key', 'lib/engine/act/turns.ts', ['until: now + REST_MS * 2 ** (times - 1)', 'until: now']],
  ['a star that never comes off is tried for hours', 'lib/engine/act/turns.ts', ['times > RESTS', 'times > 9 * RESTS']],
  ["where Gmail does not take the next key the star is given up, and not clicked", 'lib/engine/act/star.ts', ["  if (t.did === 'key' && !late) return;", "  if (t.did === 'key') return late ? refuse() : undefined;"]],
  ['a star in the reader that a click has only brought to its next kind is left at that', 'lib/engine/act/turns.ts', ["turns.came(faceOf(star)) === 'next') {", "turns.came(faceOf(star)) === 'next' && !turns['faces'].length) {"]],
  ['a star that is to rest in the reader is given to the row instead, which takes the email off the screen', 'lib/engine/act/star.ts', ["    if (came === 'round' && rests.begin(id, now)) return rest(job, [id], tools);\n    if (came !== 'next')", "    if (came !== 'next')"]],
  // The stand-in's habits with several kinds (lib/fakepage/stars.test.ts).
  ["the stand-in: Gmail's key takes a star off at once, whatever is set", 'lib/fakepage/page.ts', ['const steps = this.kinds > 1 && ', 'const steps = this.kinds > 99 && ']],
  ['the stand-in: a star that changed a moment ago comes off by the key like any other', 'lib/fakepage/page.ts', ['(this.starAt.get(f.id) ?? -Infinity) < SOON_MS', '-Infinity < SOON_MS']],
  // What the user does next comes first (first.test.ts, away.test.ts, hands.test.ts).
  ['an email waits for the trip a change is on, till that was told and Gmail is back', 'lib/engine/gmailPort.ts', ['      this.job.due = this.env.now() + ms;\n', '']],
  ["what the user changed with Gmail itself is given up as an email opens, and nothing else takes it back", 'lib/engine/gmailPort.ts', ["    if (this.job?.type === 'undo' && this.job.of < 0) return;\n", '']],
  ['on its way back from behind our list Gmail goes to an email only once its list is on show', 'lib/engine/away.ts', ['if (!back && (', 'if ((']],
  ['a trip behind our list goes on although an email is asked for', 'lib/engine/act/byId.ts', ['if (job.due !== undefined) {', 'if (job.due === -1) {']],
  // Stars as they were measured (live round 20): act/star.ts, act/starMenu.ts, blink.ts (gmailPort.test.ts, turns.test.ts, blink.test.ts, stars.test.ts).
  ['the stand-in: a star goes on to its next kind for as long as it was put on a moment ago, whenever it was pressed last', 'lib/fakepage/page.ts', ["(at < this.kinds || this.sKey === 'ring');\n    this.starAt.set(f.id, this.sched.now);\n", "(at < this.kinds || this.sKey === 'ring');\n"]],
  ["the stand-in: Gmail's key for a star is about the ticked rows", 'lib/fakepage/page.ts', ['    const id = v.cursor;\n', '    const id = v.order.find((x) => v.ticked.has(x)) ?? v.cursor;\n']],
  ["the stand-in: a star in a head that is not on says so, as a row's does", 'lib/fakepage/page.ts', [": 'T-KT';\n", ": 'aXw T-KT';\n"]],
  ["the menu under Gmail's More comes up in sight as a star is taken off by it", 'lib/engine/menu.ts', ['html[${UNSEEN}] > body > div[role="menu"] { visibility: hidden !important; pointer-events: none !important; }\n', '']],
  ["the menu under Gmail's More stands open where it does not have what was looked for", 'lib/engine/act/starMenu.ts', ["      if (left && came.open(left)) press(button);\n      if (left && came.open(left)) left.style.display = 'none';\n", '']],
  ["after the menu under Gmail's More did not have what was looked for, no menu of Gmail's is seen any more", 'lib/engine/act/starMenu.ts', ['      doc.documentElement.removeAttribute(UNSEEN);\n      loop.settle();\n', '      loop.settle();\n']],
  ["the Undo Gmail offers for a star its menu took off is nobody's", 'lib/engine/act/star.ts', ['answers.tell(job.cmd, job.op, job.ids, false, {})', 'answers.tell(job.cmd, job.op, job.ids, false, change)']],
  ['a star that Gmail blinks as it is pressed to come off counts as off, whether or not Gmail took the press', 'lib/engine/blink.ts', ['(r.id === pressed && !this.mayBlink(r.id))', 'r.id === pressed']],
  ['a star that was put on a moment ago and came off by our press is not believed for 0.4s: the email asked for next waits for that', 'lib/engine/blink.ts', ['(r.id === pressed && !this.mayBlink(r.id))', 'false']],
  ['a star put on again right after it came off shows nothing new, and is looked up in the inbox seconds later', 'lib/engine/blink.ts', ['    if (ids.some((id) => this.stars.get(id)?.other)) this.loop.reread();\n', '']],
  ['a star that came off, and that its row shows once more for a moment, is on again on our screen', 'lib/engine/act/star.ts', ['    inbox.starsStand(rows.filter((r) => !r.facts.starred));\n', '']],

  // Gmail's menus for several rows, on their way, and for rows no one list has (act/ticks.ts, act/gmails.ts: menus.test.ts, far.test.ts).
  ["the stand-in: a menu's button takes a press right behind the second tick", 'lib/fakepage/page.ts', ['v.ticked.size !== v.many) this.grey(v);', 'v.ticked.size !== v.many) v.greyed++;']],
  ["the button of a menu for several rows is pressed before Gmail's toolbar is done with their ticks: the press is lost, and the next one is 0.6s later", 'lib/engine/act/ticks.ts', ['several > 1 ? SEVERAL_MS : 0', '0']],
  ['Move to and Snooze come up for some of the ticked rows only, under words that say it could not be done', 'lib/engine/act/gmails.ts', ['    if (left && isMenu(d.act)) return this.fail(d, d.ids.length, !d.far && this.far.apart);\n', '']],
  ["a menu on its way stands where Gmail has it, at the window's edge: the page is scrolled sideways to it as it gets the focus", 'lib/engine/act/gmails.ts', ["d.act === 'row' ? '' : 'corner'", "''"]],

  // Move to, back on show by itself after a quick Escape (act/closed.ts: called.test.ts).
  ['the stand-in: Move to closed again right after it came stays closed', 'lib/fakepage/moveMenu.ts', ['if (soon) this.page.after(', 'if (!soon) this.page.after(']],
  ['Move to that the user closed right after it came is back 55ms later, with the keys in it', 'lib/engine/act/gmails.ts', ['      this.shut.away(d.menu);\n', '']],
  ['a menu that comes back by itself is let out of sight for only a moment, and then stands there', 'lib/engine/act/closed.ts', ['inView(menu, true) || this.let(menu)', 'this.let(menu)']],
  ['Move to that the user closed comes back beside the menu they asked for right behind that', 'lib/engine/act/gmails.ts', ['    if (d?.menu) this.shut.away(d.menu);\n', '']],
  ['Move to that was put away is let out as another menu is opened', 'lib/engine/act/closed.ts', ['if (mayBe(menu, kind)) this.let(menu);', 'this.let(menu);']],
  ['a menu that was put away stays so as it is asked for again', 'lib/engine/act/gmails.ts', ['    this.shut.opens(kindOf(d));\n', '']],

  // What a star is called (copy.ts: copy.test.ts).
  ['a star that is off is called starred on our row for 2s more, as on Gmail\'s', 'lib/engine/copy.ts', ['star: star && starLook(star),', 'star: star && lookOf(star),']],
  // Random use, seed "566,paged": told that an email is unread, Gmail leaves it by itself, and the user presses its Back at that moment.
  ["Gmail's Back button over an email Gmail is leaving by itself does not end the reading: it comes up again", 'lib/engine/answers.ts', [" || (p.led && w.at === 'list')", '']],  // Random use, seed "14,paged": Gmail's notice said that a star is off, and its row was behind (blink.ts: gmailPort.test.ts).
  ['a row that is behind the notice for its star is gone by: z right after it is called done with nothing pressed', 'lib/engine/act/star.ts', ['      inbox.starsSaid(job.ids, () => told.said);\n', '']],
  ['a star is not put on because its row, behind what Gmail said, has one', 'lib/engine/act/star.ts', ['  if (!inbox.starsStand(rows)) return;\n', '']],
  ['the time a row gets to follow the notice for its star runs out while the list is out of sight', 'lib/engine/blink.ts', [' - s.other.due > STAYS_MS', ' - s.other.due > Infinity']],

  // An email Gmail was sent on from before it was up comes up all the same (strays.ts: strays.test.ts).
  ['the stand-in: an email Gmail was sent on from before it was up never comes', 'lib/fakepage/page.ts', ['if (this.givenUp.has(me) || !this.chance(this.quirks.comesLate)) return;', 'return;']],
  ["an email Gmail was sent on from comes up in the place of the one the user asked for, in Gmail's own view, and stays", 'lib/engine/gmailPort.ts', ['    this.strays.look(this.view());\n', '']],
  ['such an email shows for as long as Gmail takes to leave it', 'lib/engine/gmailPort.ts', ['    if (this.strays.is(view)) {\n', '    if (this.strays.is(null)) {\n']],
  ['Gmail stays at such an email, out of sight, and the one the user asked for does not come', 'lib/engine/strays.ts', ['    this.course.again();\n    this.twice', '    this.twice']],
  ['mail that came up like that, and that nobody read, stays read', 'lib/engine/strays.ts', ['      this.came(emailIn(view)!);\n', '']],
  ['an empty inbox shows such an email: the page is not told that it is nobody\'s', 'lib/engine/gmailPort.ts', ['      setBehind(this.env.doc, true);\n', '']],
  ["a link the user clicks to an email that was given up a moment ago leads nowhere", 'lib/engine/strays.ts', ['return now - this.handAt <= GO_MS && this.handAt >', 'return false && this.handAt >']],
  ["the browser's Back to such an email leads nowhere", 'lib/engine/strays.ts', ["    if (this.env.by() !== 'page') return true;\n", '']],
  ['a click long ago counts as the hand behind such an email', 'lib/engine/strays.ts', ['return now - this.handAt <= GO_MS && ', 'return ']],
  ['a click on our own list counts as the hand behind such an email', 'lib/engine/strays.ts', ['    if (!browsers && onOurs(e)) return;\n', '']],
  ['a click on nothing at all counts as the hand behind such an email', 'lib/engine/strays.ts', ['const leads = browsers || !!on?.closest?.(`${LEADS}, ${MENU}`);', 'const leads = true;']],
  ['an email that was given up is never let come up again', 'lib/engine/strays.ts', [' || this.env.now() <= gone.until)', ')']],
  ['the user cannot get to an email Gmail insists on, however often', 'lib/engine/strays.ts', ['if (++gone.tries > TRIES)', 'if (++gone.tries > Infinity)']],
  ["the user goes to a view of Gmail's own, and the email they left for it shows there for a moment", 'lib/engine/gmailPort.ts', [' || this.strays.is(view)) return true;', ') return true;']],
  ["Escape at an email Gmail insists on leads to Gmail's list of all mail", 'lib/engine/gmailPort.ts', [' || this.strays.stays;', ';']],
  ['the email Gmail was sent on to once more comes up a second time, and the trip for a star ends there', 'lib/engine/strays.ts', ['    this.twice = emailAt(this.course.to);\n    this.awaits(this.twice);\n', '    this.awaits(emailAt(this.course.to));\n']],
  ['an email that is asked for once more counts as given up still', 'lib/engine/strays.ts', ['    if (name !== null) this.gone.delete(name);\n', '']],
  // Random use, seed 713: the row lost its tick between the press on the Labels button and the menu (menu.ts: labels.test.ts).
  ["a label menu that was let go of before it was there comes up in sight, and the label fails", 'lib/engine/menu.ts', ["    if (onItsWay(at)) this.coming = { ...at, mail: '' };\n", '']],
  // Random use, seed "745,paged": the user goes to Sent as Gmail is leaving an email by itself (act.ts: elsewhere.test.ts).
  ['(the page made for tests) an email Gmail is leaving by itself counts as being read, though the user has gone to Sent', 'lib/fakepage/testPage.ts', ['return super.closing || (this.leaving && ', 'return super.closing || (false && ']],
  // The ticks under an open menu of Gmail's (ticks.ts: gmails.test.ts).
  ['ticks that Gmail takes off as fast as they are made are made again within the same moment: the tab stands still', 'lib/engine/act/ticks.ts', ['    if (this.env.now() - this.clicked < TOOLBAR_MS) return false;\n    const rows = readRows(', '    const rows = readRows(']],
  // Random use, seeds 5 and 837: an email asked for by a key and left for another by the address (page.ts: visit.test.ts).
  ['the stand-in: an email the user turned away from before it was up is one to be read when it comes up all the same', 'lib/fakepage/page.ts', ['    if (this.opened !== this.wanted) this.wanted = null;\n', '']],
  // Random use, seed "16,paged".
  ['an email the user went to by its address, and went on from by a key before it was up, comes up over the one they asked for', 'lib/engine/strays.ts', ['    // (One the user went to by themselves, and asked us for another before it was up, is given up like any other.)\n    if (!starts || name !== null) this.awaits(name);\n', '']],
  // The user's own Move to, closed too soon after it came, is back by itself (closed.ts: closed.test.ts). Random use, seeds "920,paged", 929, 931.
  ["the user's own Move to comes back into sight after an Escape, and nothing takes it away", 'lib/engine/act/closed.ts', ['    } else if (!ours) this.theirs(e);\n', '    }\n']],
  ['such a menu that stands there all the same stays at the next Escape, and at the mouse beside it', 'lib/engine/act/closed.ts', ['    if (closes(e, menu)) stops.push(this.env.after(0, away));\n', '']],
  ['an Escape for a syllable in the box of Move to puts the menu out of sight', 'lib/engine/act/closed.ts', [" && !(e as KeyboardEvent).isComposing : !e", " : !e"]],
  ['Move to that was put away stays out of sight as the user opens it with its button', 'lib/engine/act/closed.ts', ['  if (at?.closest?.(MOVE_BUTTON)) return true;\n', '']],
  // Our picture of an email has the Labels button in it as it was (dom.ts: theirMenu.test.ts). Random use, seeds 863 and "927,calm".
  ["the open Labels button in our picture of an email is taken for the user's doing: our label menu comes into sight", 'lib/engine/dom.ts', ['.filter((b) => isLabels(b) && !b.closest(STILLS));', '.filter(isLabels);']],
  ['a press on the Labels button in that picture counts as one on the real one', 'lib/engine/dom.ts', ['return b && isLabels(b) && !b.closest(STILLS) ? b : null;', 'return b && isLabels(b) ? b : null;']],
  // The user's own label menu (menu.ts: theirMenu.test.ts).
  ["the user's own label menu comes back into sight once it was closed with its button", 'lib/engine/menu.ts', ["[this.env.attr(menu, 'style', () => stands(menu) || away())]", '[() => {}]']],
  ["the user's own label menu that Gmail counts as closed stays in sight at an Escape", 'lib/engine/menu.ts', ['    if (rid) stops.push(this.env.after(0, away));\n', '']],
  // Random use, seed 931: v for a bundle of ours while Gmail is behind our list at an email (closed.ts: closed.test.ts).
  ["a v that is for our list brings Gmail's Move to into sight", 'lib/engine/act/closed.ts', ["return stage === null ? !(view && isList(view)) : !stage.startsWith('list');", 'return !(view && isList(view));']],
  ["a v no menu comes of leaves the one that was put away in sight", 'lib/engine/act/closed.ts', ["      if (e.type === 'keydown') for (const m of were)", '      if (false) for (const m of were)']],
  // Mail with no label on several pages: a search has it together (far.ts, lib/core/gather.ts: far.test.ts).
  ['mail with no label at all on several pages has no menu', 'lib/core/gather.ts', ['    ? [[NO_LABEL, (has) => !has.length]]\n', '    ? []\n']],
  ['only the first page of a search is asked for them', 'lib/engine/act/far.ts', [" + (p > 1 ? `/p${p}` : '')", '']],
  ['a page of a search that is one off is not looked past', 'lib/core/gather.ts', ['pages: [page, page - 1, page + 1]', 'pages: [page]']],
  ['the user is not told why there is no menu for mail on several pages', 'lib/engine/act/gmails.ts', [', !d.far && this.far.apart);', ');']],
  // The first page as Gmail kept it, on show again (inbox.ts: keptPage.test.ts).
  ['a row that stands on the kept first page as it was left is taken for newer than what a further page has said since', 'lib/engine/inbox.ts', ['if (old && left(r, old)) continue;\n', '']],
  ['and not gone by once it was loaded afresh either', 'lib/engine/inbox.ts', ['if (!this.parted) for (const r of this.home?.rows ?? []) this.keep(r, wordsOf(r.el));', '']],
  // An email is opened while Gmail is at a star (way.ts: act/pressed.test.ts).
  ['a star that was pressed in a row that left the list counts as never told, once an email is opened: z leaves it off', 'lib/engine/act/way.ts', ['if (job.pressed && change) answers', 'if (false && change) answers']],
  ["the user's Undo forgets the key of Gmail's they pressed a moment before: its notice is taken for that of a change of ours", 'lib/engine/hands.ts', ['if (this.doing?.labels) this.doing = null;', 'this.doing = null;']],
  // The place the user reads at while Gmail builds the email anew (emailPlace.ts: emailPlace.test.ts).
  ['an email that Gmail builds anew under the eyes of the user is at its top', 'lib/engine/emailPlace.ts', ['    if (Math.abs(el.scrollTop - to) > NEAR) el.scrollTop = to;\n', '']],
  ['the text the user reads goes down by what stands above it and is not there yet', 'lib/engine/emailPlace.ts', ['text ? down + its!.getBoundingClientRect().top - startOf(el) - text.at + off : down', 'down']],
  ['an email whose text comes a moment later stays at its top', 'lib/engine/emailPlace.ts', ['(this.there ? SETTLE_MS : WAIT_MS)', '0']],
  ['an email that was hidden for a moment, or was shorter, is at its top', 'lib/engine/emailPlace.ts', ['this.unsize = this.env.sizes(boxes, () => this.changed(true));', 'this.unsize = () => {};']],
  ['what the user has folded comes back under their eyes: the email jumps', 'lib/engine/emailPlace.ts', ['now - this.touched < HAND_MS || ', '']],
  ['the wheel is worked against while Gmail builds the email', 'lib/engine/emailPlace.ts', ['    if (this.since !== null) this.stands();\n  }\n\n  private hand', '  }\n\n  private hand']],
  ['any key at all lets the place go', 'lib/engine/emailPlace.ts', ["e.type === 'keydown' ? SCROLLS.test((e as KeyboardEvent).key)", "e.type === 'keydown' ? true"]],
  ['Gmail scrolls the email to its top behind having built it, and there it stays', 'lib/engine/emailPlace.ts', ['if (this.keeps() || this.cut(el)) return', 'if (this.cut(el)) return']],
  ['an email that was hidden for a moment is at its top, where the browser tells of the scrolling first', 'lib/engine/emailPlace.ts', ['if (this.keeps() || this.cut(el)) return', 'if (this.keeps()) return']],
  ['the email goes back to where it was after a search in the page has moved it', 'lib/engine/emailPlace.ts', ['const { place } = this;\n    const now', 'const { place } = this;\n    if (place.down) return;\n    const now']],
  ['Gmail scrolls the email to its top a moment before it builds it, and the place is lost', 'lib/engine/emailPlace.ts', ['      if (this.prior) this.place = this.prior.place;\n', '']],
  ['an email that is just coming up is pulled away from its first unread message', 'lib/engine/emailPlace.ts', ['      if (!this.theirs && now - this.came < OPENING_MS) return this.stands();\n', '']],
  ['the place goes by the how manyth text it is, though a message above it was folded', 'lib/engine/emailPlace.ts', ['if (text.of === null || (its && messageOf(its) === text.of))', 'if (its)']],
  ['the email is not where the picture over it was scrolled to', 'lib/engine/emailPlace.ts', ['if (still?.contains(e.target as Node)) return this.picture(still);', '']],
  ['an email the user has gone on from is scrolled', 'lib/engine/emailPlace.ts', ['if (this.id === null || this.id !== this.open()) return null;', '']],
  ['at its top the text of an email jumps up and down as Gmail builds it', 'lib/engine/emailPlace.ts', ['? -want : 0);', '? 0 : 0);']],
  ['the room above the text stays, though nothing comes there', 'lib/engine/emailPlace.ts', ['stop: this.env.after(LATE_MS, () => this.room(null, 0))', 'stop: () => {}']],
  ['the wheel over our own list lets the place in the email go', 'lib/engine/emailPlace.ts', ['if (its) this.moved(isDown(e));', 'if (its || e.type === "wheel") this.moved(isDown(e));']],
  ['the text that never comes is waited for as long as anything changes on the page', 'lib/engine/emailPlace.ts', ['      this.known = this.known.filter((x) => x.isConnected);\n', '']],
  ['Gmail scrolls an email whose text came late to its top right after it', 'lib/engine/emailPlace.ts', ['    if (this.gone) this.since = this.env.now();\n', '']],
  ['the page is measured at each change to it', 'lib/engine/emailPlace.ts', ['if (!this.pictured && !anew && !size && !this.keeps()) return;', 'if (this.up()!.scrollTop < 0) return;']],
  // Gmail goes to a list of its own that nobody asked for (strays.ts: nobody.test.ts).
  ["Gmail goes to a list by itself with an email up beside ours, and that is taken for the user's own way there", 'lib/engine/strays.ts', ['    if (name === null && !theirs && this.isNobodys(at)) return;\n', '']],
  ['Gmail is left at a list nobody asked for', 'lib/engine/strays.ts', ['    else if (this.list?.at === at) this.sendBack(this.list);\n', '']],
  ["a press on something of Gmail's leads nowhere where Gmail takes its time", 'lib/engine/strays.ts', [': now - this.listAt <= LIST_MS;', ': now - this.listAt <= GO_MS;']],
  ["a press long ago makes a list Gmail went to by itself the user's", 'lib/engine/strays.ts', [': now - this.listAt <= LIST_MS;', ': this.listAt > -Infinity;']],
  ["a press in the text of an email makes a list Gmail went to by itself the user's", 'lib/engine/strays.ts', ['if (leads || !on?.closest?.(`${TEXT}, ${FIELD}`)) this.listAt', 'this.listAt']],
  ["Gmail's own keys for a place lead nowhere", 'lib/engine/strays.ts', [' : now - this.gAt <= GO_MS && !this.keysOff();', ' : false;']],
  ["words typed in Gmail's search box lead nowhere", 'lib/engine/strays.ts', ["const leads = field ? key === 'Enter' && (ctrlKey || metaKey || !!on!.closest('input')) : ", 'const leads = field ? false : ']],
  ['an email that is asked for as Gmail leaves the one before never comes up', 'lib/engine/strays.ts', ['if (unknown ? this.isUnknown(due) : this.expects(at, emailAt(meant))) return false;', 'if (unknown || this.expects(at, emailAt(meant))) return false;']],
  ['an email Gmail does not know is asked for over and over', 'lib/engine/strays.ts', ['if (unknown ? this.isUnknown(due) : this.expects(at, emailAt(meant))) return false;', 'if (!unknown && this.expects(at, emailAt(meant))) return false;']],
  ["Gmail leaving an email for what it was told there is taken for nobody's doing", 'lib/engine/strays.ts', ['if (unknown ? this.isUnknown(due) : this.expects(at, emailAt(meant))) return false;', 'if (unknown && this.isUnknown(due)) return false;']],
  ['Gmail insists on a list, and the tab stays there for good', 'lib/engine/gmailPort.ts', ['    if (this.strays.idles && !this.going) this.comeHome();\n', '']],
  ['it is taken from there under the hand of the user', 'lib/engine/strays.ts', ["    this.rests();\n    if (e.type !== 'keydown') return;\n", "    if (e.type !== 'keydown') return;\n"]],
  ['Escape does nothing at a list nobody asked for', 'lib/app/app.ts', ["(k.key === 'Escape' && engine.comeHome()) || ", '']],
  ['an email that only a change was asked for comes up long after as a view of its own, and the tab stays there', 'lib/engine/strays.ts', ["name !== was && this.asked.has(name)) ? 'nobody' : 'user'", "false) ? 'nobody' : 'user'"]],
  ["the user's own way to a list is taken back after a while", 'lib/engine/strays.ts', ["? 'nobody' : 'user');", "? 'nobody' : 'nobody');"]],
  ["the first search of a tab is sent back to more often than the search itself allows", 'lib/engine/gmailPort.ts', [" || (this.job?.type === 'search' && pageOf(list) === 1);", ';']],
  ['Gmail going to a list now and then counts as insisting', 'lib/engine/strays.ts', ['STOOD_MS = 1_000', 'STOOD_MS = 60_000']],
  // The email the user asks for while Gmail goes to its list for a change to another (gmailPort.ts: strays.test.ts).
  ['a change given up on the way to it closes the email the user has just asked for', 'lib/engine/gmailPort.ts', ["ev.held && job?.type === 'act' && job.sent && ", "false && ev.held && job?.type === 'act' && job.sent && "]],
  // Our own way home is no hand of the user's (gmailPort.ts: nobody.test.ts).
  ['Gmail goes off again right after the tab went home by itself, and that is taken for the user', 'lib/engine/gmailPort.ts', ['      this.strays.over();\n', '']],
  // An email that was asked for once more after Gmail went to a list (strays.ts: nobody.test.ts).
  ['an email that was asked for once more as Gmail went to a list comes up a second time, and is taken for the way of the user', 'lib/engine/strays.ts', ['    // (Asked for twice, it can come up twice: once more after Gmail was sent on.)\n    this.twice = emailAt(this.course.to);\n', '']],
  // Whose way to a list it is, and the list that comes up late (strays.ts, away.ts: nobody.test.ts). Random use, seeds 8, 15, "2,paged", "23,paged", "313,paged,clicks".
  ['a list Gmail went to by itself comes on show for a moment after it was sent back, and its mail is taken for that of the inbox', 'lib/engine/strays.ts', ['    this.sentBack();\n', '']],
  ["Gmail's keys for a place are typed where they are turned off, and a list it goes to by itself after that counts as the user's", 'lib/engine/strays.ts', ['this.gAt <= GO_MS && !this.keysOff();', 'this.gAt <= GO_MS;']],
  ["a letter typed where Gmail's keys are turned off makes a list it goes to by itself the user's", 'lib/engine/strays.ts', ["    if (!browsers && key !== 'Enter' && this.keysOff()) return;\n", '']],
  ["a word typed in a box of ours makes a list Gmail goes to by itself the user's", 'lib/engine/strays.ts', ['    if (isOurs(e) || onOurs(e)) return;\n', '    if (isOurs(e)) return;\n']],
  // Random use, seed 929 (page.ts: visit.test.ts).
  ['the stand-in: Gmail leaves by itself an email that has just come up and that it was told nothing of', 'lib/fakepage/page.ts', ['(up === from || up === this.visited) && !this.pressedHere) return;', 'false) return;']],
  // Random use, seed "22,paged,reload" (strays.ts: strays.test.ts).
  ['the email a tab was opened on comes up after all, over the inbox the user went to before it was there', 'lib/engine/strays.ts', ['    this.awaits(this.first);\n', '']],
  // Gmail's buttons over a list say when they can be pressed (act/ready.ts: ready.test.ts; the page: fakepage/ticks.test.ts).
  ['a button that says it cannot be pressed is pressed: the press is lost', 'lib/engine/act/ready.ts', ['const can = isOff(button) ? ', 'const can = isOff(button) && from < 0 ? ']],
  ['a button that can be pressed again is pressed only when the next look comes round', 'lib/engine/act/ready.ts', ['      else if (at.off !== null) this.look();\n', '']],
  ['a button that goes on saying that it cannot be pressed never is', 'lib/engine/act/ready.ts', ['>= OFF_MS :', '>= Infinity :']],
  ['a button that has just said that it can be pressed is left alone for a while all the same', 'lib/engine/act/ready.ts', ['at.off !== null || now - from >= quiet', 'now - from >= quiet']],
  ['what a button said of the ticks before counts for these', 'lib/engine/act/ready.ts', [' || this.at.from !== from', '']],
  ['a button that says only by its class that it cannot be pressed is pressed', 'lib/engine/dom.ts', ["button.getAttribute('aria-disabled') === 'true' || button.classList.contains('T-I-JE')", "button.getAttribute('aria-disabled') === 'true'"]],
  ['the button of the label menu is pressed while it says that it cannot be', 'lib/engine/menu.ts', ['this.due() && this.ready.can(button, 0)', 'this.due()']],
  ["the button for a change to several rows is pressed while it says that it cannot be: they stay, and are said to be gone", 'lib/engine/act/several.ts', ['!b || !ticks.can(b)', '!b']],
  ['the same in the list of a search behind ours', 'lib/engine/act/gather.ts', ['!button || !ticks.can(button)', '!button']],
  ['the stand-in: a button that says it cannot be pressed takes the press', 'lib/fakepage/page.ts', ["!ids.length || b.getAttribute('aria-disabled') === 'true') return;", '!ids.length) return;']],
  ["a menu of Gmail's for mail that z has just brought back is looked for before Gmail was told of the z: no list has that mail, and the user reads that it could not be done", 'lib/engine/act/gmails.ts', ['if (!d.begun && this.env.now() < d.until && this.far.owed(d.ids)) return false;', '']],
  ['Gmail is sent to another list for mail whose row is on its way back', 'lib/engine/act/far.ts', ['return !this.inbox.parted && ids.every(', 'return !this.inbox.parted && !ids.length && ids.every(']],
  // Gmail wanders off on its way to an email it knows (strays.ts: nobody.test.ts).
  ['Gmail goes to its list twice on its way to an email, however late, and that counts as an email it does not know', 'lib/engine/strays.ts', ['UNKNOWN_MS = 300', 'UNKNOWN_MS = 60_000']],
  ['on a slow line an email Gmail does not know is asked for more often than that', 'lib/engine/strays.ts', [' || now.times >= TRIES;', ';']],
  ['the email a tab was opened on counts as given up once Gmail writes an address of its own as it starts', 'lib/engine/strays.ts', ['    if (!starts) this.leaves(name);\n', '    this.leaves(name);\n']],
  // The rules for a tab loaded anew (lib/fakepage/reload.ts: reload.test.ts).
  ['mail in Trash that somebody archives elsewhere counts as decided on, and what is due to it as done', 'lib/fakepage/reload.ts', ['  if (isNoop(by, gmail.box.get(id)!)) return false;\n', '']],
  // What the user has unfolded in the email that is up (unfolded.ts: unfolded.test.ts).
  ['the last message, which Gmail opens itself, counts as unfolded by the user', 'lib/engine/unfolded.ts', [" || (what === last && is === 'open')", '']],
  ['older messages the user unfolded from their pile do not count', 'lib/engine/unfolded.ts', ['    if (now.messages.some((id, i) => i < known && !was.messages.includes(id))) return true;\n', '']],
  ['pictures the user had shown do not count', 'lib/engine/unfolded.ts', ['is > Number(before)', 'false']],
  ['an email Gmail built anew counts as changed by the user', 'lib/engine/unfolded.ts', ['    if (head !== this.head) {', '    if (!this.head) {']],
  ['what is unfolded counts only until the next press', 'lib/engine/unfolded.ts', ['if (!this.was.is.has(what)) this.was', 'this.was']],
  ['the buttons in the box of a reply count as something unfolded', 'lib/engine/unfolded.ts', ['.filter((x) => !x.closest(REPLY))', '']],
  ['a menu that was opened over a message counts as something unfolded', 'lib/engine/unfolded.ts', [':not([aria-haspopup])', '']],
  // No row is waited for that stands on a further page (act/further.ts: byId.test.ts).
  ['a row that stands on a further page is waited for on the first one', 'lib/engine/act/byId.ts', ["w.at === 'list' && !isFurther(w.view, tools.last(id))", 'true']],
  // An email that comes up behind our list once more (upBehind.ts), and Gmail gone before it was told (nobody.test.ts).
  ['an email that comes up behind our list a second time is not said', 'lib/engine/upBehind.ts', ['if (behind) return last.id;', 'if (behind) return null;']],
  ["the user's own email counts as one that came up behind our list", 'lib/engine/upBehind.ts', ['    this.last = null;\n    return null;', '    return null;']],
  ['one asked for once more, given up before, is not taken to come up twice', 'lib/engine/strays.ts', ['return this.isGone(name) || (this.isUp(name)', 'return (this.isUp(name)']],
  ['nobody is told that Gmail went off by itself before the change', 'lib/engine/act/byId.ts', ['...(left && { left })', '']],
  // Which boxes tell of the size of an email (emailPlace.ts: emailPlace.test.ts).
  ['the size of an email is asked of the one child of what scrolls it, which never changes', 'lib/engine/emailPlace.ts', ['this.env.sizes(boxes, ', 'this.env.sizes([el.firstElementChild!], ']],
  // Gmail's count goes down before the row does (inbox.ts: countFirst.test.ts). Random use, seed "1026,paged,reload".
  ['the first page counts as the whole inbox while a row stands there that is about to go, and one of the next page to come', 'lib/engine/inbox.ts', ['(!!home?.whole || !this.stays(rows))', 'true']],
  // Gmail insists on its inbox (strays.ts: insists.test.ts). Random use, seeds "1012,paged", 1021.
  ['Gmail has its way with its inbox, and that is taken for a place nobody asked for: a key pressed there is kept from what it is for', 'lib/engine/strays.ts', ["if (this.course.by !== 'nobody' || pageOf(this.course.to) === 1) return;", "if (this.course.by !== 'nobody') return;"]],
  // The rules of the screen (screenRules.ts: screenRules.test.ts). Random use, seed "1019,paged".
  ['a panel that lists Home alone passes where the bundles are known', 'lib/fakepage/screenRules.ts', [' || !unknown(w));', ');']],
  // A step Gmail put on ours (gmailPort.ts: backStep.test.ts). Random use, seed 993.
  ["the browser's Back leads from an email to an archived one that Gmail was on its way to behind our list", 'lib/engine/gmailPort.ts', ['page === null ? /^all', 'page === null ? /^none']],
  // Random use, seed 1179 (page.ts: visit.test.ts).
  ['the stand-in: Gmail leaves an email it was told nothing of for a change to the one before', 'lib/fakepage/page.ts', ['(up === from || up === this.visited)', 'up === from']],
  // Random use, seed 1159 (page.ts: visit.test.ts).
  ['the stand-in: an email the user left by our own menu before it was up is one they read when it comes up late', 'lib/fakepage/page.ts', ['if (theirs) this.turnedAway();', '']],
  // Mail brought back and made unread again in one step (act/pair.ts: pair.test.ts, twoBack.test.ts).
  ['mail brought back is told to be unread again before Gmail takes that', 'lib/engine/act/pair.ts', ['(job.also ? FRESH_MS - since : 0)', '0']],
  ['that Gmail has left an email is taken to show both of two changes told in one step', 'lib/engine/answers.ts', ['if (this.waits(t) && !t.with) this.made(t, false);', 'if (this.waits(t)) this.made(t, false);']],
  ['two changes told in one step hold the next one up for all the time a notice can take', 'lib/engine/answers.ts', ['      one.passed = other.passed = true;\n', '']],
  ["a late notice for two changes told in one step is taken for something the user did", 'lib/engine/answers.ts', ['      this.aside(HEARD_MS);\n      this.loop.settle();', '      this.loop.settle();']],
  ['the first of two changes told in one step is not known to be made though each had its notice', 'lib/engine/answers.ts', ['if (!first.with.said) this.made(first.with, false);', '']],
  ['the change that was to go along with one that was given up is never answered', 'lib/engine/gmailPort.ts', ["    if (job?.type === 'act' && job.also) this.say({ type: 'refused', cmd: job.also.cmd, held: true });\n", '']],
  ['another mail goes along with the one that is brought back', 'lib/engine/act/pair.ts', ['job.ids[0] !== id || ', '']],
  // From one conversation straight to the next (act/straight.ts: straight.test.ts).
  ['Gmail comes back to its list between two changes by id', 'lib/engine/gmailPort.ts', ['if (!this.goesOn(w)) this.behind.tend(', 'this.behind.tend(']],
  ['Gmail is sent on to the next conversation before it heeds that', 'lib/engine/away.ts', ['return this.loop.env.now() - stay!.since >= HOLD_MS;', 'return true;']],
  ['the next conversation is changed before the notice for the one before is up', 'lib/engine/act/byId.ts', ['  if (job.straight && !job.pressed && answers.unheard()) return;\n', '']],
  ['Gmail is sent on from a step of its own, and the browser\'s Back leads to a conversation it was at behind our list', 'lib/engine/away.ts', ['isOurs(way, this.at) && this.isOurStep();', 'isOurs(way, this.at);']],
  ['a change to mail with a row on the first page is made by its id where Gmail is behind our list', 'lib/engine/act/straight.ts', [' || (change.row && rowed(id!))', '']],
  // A row is read again when something in it changed, and only then (keptRows.ts: keptRows.test.ts).
  ['every row of the list is read again at each look', 'lib/engine/keptRows.ts', ['return said.row === undefined ? (said.row = read(tr)) : said.row;', 'return read(tr);']],
  ['one row that comes or goes has all of them read again', 'lib/engine/keptRows.ts', ['for (let n: Node | null = target; n && !seen.has(n); n = n.parentNode) {', "if (target.nodeName === 'TBODY') this.said = new WeakMap();\n      for (let n: Node | null = target; n && !seen.has(n); n = n.parentNode) {"]],
  ['a row in which something changed is taken as it was read before', 'lib/engine/keptRows.ts', ['n = n.parentNode) {', 'n = null) {']],
  ['what nobody was told of yet does not count for whoever reads a row', 'lib/engine/keptRows.ts', ['system: ReadonlySet<string>, read: (tr: HTMLElement) => Row | null): (Row | null)[] {\n    this.changed(this.latest());', 'system: ReadonlySet<string>, read: (tr: HTMLElement) => Row | null): (Row | null)[] {']],
  ['the same for its words', 'lib/engine/keptRows.ts', ['read: (tr: HTMLElement) => string): string {\n    this.changed(this.latest());', 'read: (tr: HTMLElement) => string): string {']],
  ['a list that was out of the page is taken as it was when it went', 'lib/engine/keptRows.ts', ["for (const tr of (n as Element).querySelectorAll('tr')) this.said.delete(tr);", ';']],
  ["a chip with the name of one of Gmail's own folders goes on being a label where that name came late", 'lib/engine/keptRows.ts', ['if (names !== this.names) {', 'if (false) {']],
  // The list of a search in the moment Gmail blinks a star off (blink.ts: search.test.ts, sweep.test.ts). Random use, seeds "1203,calm", 1069, "1174,paged".
  ['a search that is read in the moment Gmail has a star off takes the star off our screen, for good', 'lib/engine/search.ts', ['this.inbox.steady(readFound(view, onlyInbox(job.list.slice(SEARCH.length))))', 'readFound(view, onlyInbox(job.list.slice(SEARCH.length)))']],
  ['so does the search that has all of an inbox in parts', 'lib/engine/sweep.ts', ['inbox.steady(readRows(view, systemNames(view.ownerDocument)))', 'readRows(view, systemNames(view.ownerDocument))']],
  // A list the user was on the way to as they came home by our panel (gmailPort.ts: away.test.ts). Random use, seed "1085,paged".
  ['g a and then a click on Home: the list of all mail, on show a moment late, is taken for the inbox', 'lib/engine/gmailPort.ts', ['      this.behind.beware();\n', '']],
  // What nobody does elsewhere to mail that was just brought back (reload.ts: reload.test.ts). Random use, seed "1143,reload".
  ['mail that was brought back is archived elsewhere by the note of its label, and the next tab is blamed for bringing it back', 'lib/fakepage/reload.ts', ["notes.find((n) => n.id === id && n.op.type === 'inbox')?.op ?? ", '']],
  // What the user has done with Gmail itself is told before anything is pressed (gmailPort.ts: hands.test.ts). Random use, seed 1187.
  ["mail is made unread again in the very look in which the user has marked it as read with Gmail's own Undo", 'lib/engine/gmailPort.ts', ["    if (this.out.some((ev) => ev.type === 'theirs')) return void (this.again = true);\n", '']],
  // An archive that Gmail has by the user's own hand is not owed any more (reload.ts: reload.test.ts). Random use, seed "1092,paged,reload".
  ["an archive that is kept back has to be written down though the user has made it with Gmail's own button since", 'lib/fakepage/reload.ts', ['box.get(id)?.inbox && !notes', '!notes']],
  // The user's hand and ours at one moment (hands.ts: hands.test.ts). Random use, seed 15.
  ["a label we have taken off is held to be the user's doing, who pressed the x of another one before Gmail had shown it", 'lib/engine/hands.ts', ['all.filter((op) => !ours.some(', 'all.filter((op) => !ours.slice(ours.length).some(']],
  // Mail Gmail has read behind the inbox, and the user says that it is read (page.ts: known.test.ts). Random use, "22,paged,calm", "11,paged", "313,paged,clicks".
  ['the stand-in page: the Undo of "marked as unread" is no word of the user\'s on mail that was read already', 'lib/fakepage/page.ts', ["    if (op.type === 'read' && op.on && this.users) for (const id of o.ids) this.readNow(id);\n", '']],
  // Mail brought back before Gmail had come to take its row out (inbox.ts, `cameBack`: stayed.test.ts). Live tool, round 24.
  ['the row of mail that was brought back before it had left counts as behind until the list is loaded afresh', 'lib/engine/gmailPort.ts', ['    this.answers.back = (ids) => this.inbox.cameBack(ids);\n', '']],
  ['what such a row came to say before it counted again is lost', 'lib/engine/inbox.ts', ['this.behind.delete(r.id) && !same(this.then.get(r.id)!, r.facts)', 'this.behind.delete(r.id) && false']],
  // One rule for every way Gmail can come to a list nobody asked for (strays.ts: everyWay.test.ts). The hurried user of the browser tests, "3,110,split,trips,late".
  ["a list Gmail went to by itself, soon after a hand of the user's on something else of its page, stays on show for good, and Escape does nothing", 'lib/engine/strays.ts', ['this.course.found(at, astray || (', 'this.course.found(at, (']],
  ['what the user writes in a reply is taken to lead to a list of Gmail\'s', 'lib/engine/strays.ts', ["const leads = field ? key === 'Enter' && (ctrlKey || metaKey || !!on!.closest('input')) : ", 'const leads = field || ']],
  ['the same for a letter that Gmail hears there', 'lib/engine/strays.ts', ['    if (isOurs(e) || typed) return;', '    if (isOurs(e)) return;']],
  ['Gmail leaves another email than the one it was to leave, and that is taken for what was to come', 'lib/engine/answers.ts', ['parting !== null && (from === null || from === (longId(parting.id) ?? from))', 'parting !== null']],
  // Letters typed in Gmail's search box, and the caret there (searchBox.ts: typedHere.test.ts). Live round 24, seen once.
  ['Gmail is sent out for a change by id with the user in its search box', 'lib/engine/peek.ts', ['    if (behind.box.isBusy()) return loop.limit(START_MS), null;\n', '']],
  ["letters typed soon after a click on Gmail's Inbox go as it empties its box", 'lib/engine/searchBox.ts', ['      this.hear();\n    }', '    }']],
  ['the letters stay, and the caret is gone', 'lib/engine/searchBox.ts', ['      this.wary = holdCaret(this.env);\n', '']],
  // Gmail stands on the list the user looks at (ahead.ts: ahead.test.ts).
  ["Gmail is sent to the list while the user's hands are on the keys", 'lib/engine/ahead.ts', ['this.handAt + REST_MS', 'this.handAt']],
  ['in a new tab Gmail is taken from its first page before it has loaded the mail of it', 'lib/engine/ahead.ts', ['this.begun + FIRST_MS', '-Infinity']],
  ["a list that does not come: Gmail is sent there over and over", 'lib/engine/ahead.ts', ['    if (at.trip.late) this.barred = at.to;\n', '']],
  ['Gmail stays there though something is asked of it', 'lib/engine/ahead.ts', [' && this.free(fresh)', '']],
  ['Gmail stays there in a tab nobody looks at', 'lib/engine/ahead.ts', ['!!this.finds && this.seen && ', '!!this.finds && ']],
  ['Gmail is sent there while the user writes something', 'lib/engine/ahead.ts', ['typing(doc, { target: null }) || ', '']],
  ['mail that was opened in this tab counts as not loaded', 'lib/engine/ahead.ts', ['this.had.add(id);', '']],
  ['an inbox that Gmail splits is asked for its second page', 'lib/engine/ahead.ts', ['parted && want.place?.list === INBOX', 'false']],
  ['Gmail is called back from there after the time a trip has', 'lib/engine/away.ts', ['if (way.stay?.still && way.view) way.stop();', '']],
  ['where Gmail is gets looked at fifty times a second as long as it stands there', 'lib/engine/away.ts', ['return way.stay.still ? undefined : this.looks();', 'return this.looks();']],
  ["Gmail's search box is looked at in every frame as long as it stands there", 'lib/engine/searchBox.ts', ['if (!h.back && this.env.doc.activeElement !== h.input) return;', '']],
  ['a tab that is copied, or thrown away, while Gmail stands there begins at a search', 'lib/app/app.ts', ['engine.ahead.tells = (at) => noteErrand(() => doc.defaultView!.sessionStorage, at);', '']],
  ['mail Gmail has loaded ahead is there for good, on the page made for tests', 'lib/fakepage/ahead.ts', ['|| this.sched.now - l.left < KEPT_MS', '|| true']],
  // An email whose address Gmail lets go by (saidAgain.ts: saidAgain.test.ts). Live round 24, 4 of 49 quick openings.
  ['an email whose address Gmail let go by is waited for as long as any', 'lib/engine/gmailPort.ts', ['      if (job.onward) this.saidAgain.sent();\n', '']],
  ['asked for once more, it is taken for left as Gmail is at its inbox in between', 'lib/engine/saidAgain.ts', ["    door.after(GAP_MS, this.settle);\n    return 'said';", '    door.after(GAP_MS, this.settle);\n    return null;']],
  ['an email that was closed meanwhile is asked for once more', 'lib/engine/saidAgain.ts', ["    if (!wanted) return this.drop(), 'over';\n", '']],
  ['an email Gmail is slow over is asked for once more also where it was asked for from a list', 'lib/engine/gmailPort.ts', ['      if (ofEmail) job.onward = true;', '      job.onward = true;']],
  ["an email that is not in the inbox counts as a view of Gmail's own once it was asked for once more", 'lib/engine/saidAgain.ts', ["door.go('us', due.back);", "door.go('user', due.back);"]],
  // The x of a label, and z right behind it (hands.ts: hands.test.ts). Random use, seed 1452.
  ['z right behind the x of a label does not know which label that was', 'lib/engine/hands.ts', ['d.label === undefined ?', 'true ?']],
  // One notice for two changes (answers.ts: lib/fakepage/twoBack.test.ts).
  ['one notice for two changes told in one step counts as no answer at all', 'lib/engine/answers.ts', ['      if (first.with && more.includes(first.with)) first.half = first.with.half = true;\n', '']],
  // Gmail goes back to the email its own Undo has it build anew (strays.ts: afterUndo.test.ts). Live round 25, 4 of 4.
  ['the email Gmail builds anew after its own Undo counts as one the user went to, and their key is lost', 'lib/engine/strays.ts', [' && up(anew.name) && ', ' && false && ']],
  ['that is so only where the user did not press it in the notice themselves', 'lib/engine/strays.ts', ['const name = view && undoLink', 'const name = view && isOurs(e) && undoLink']],
  // The place after a hand that leads down, and Gmail's Undo right behind it. Live round 25.
  ['an email that is at its top right after a Space is there by the Space', 'lib/engine/emailPlace.ts', ['if (!down) this.touched', 'this.touched']],
  ['a Home key right before it is no hand that leads up', 'lib/engine/emailPlace.ts', ['if (!down) this.touched', 'if (false) this.touched']],
  // Gmail draws its rows at another height while the tab is open (rowHigh.ts, copy.ts: lib/engine/rowHigh.test.ts).
  ['nobody hears that the rows are drawn at another height', 'lib/engine/rowHigh.ts', ['if (was !== null && now !== null && Math.abs(now - was) > SAME) other(was);', '']],
  ['one row that is another by itself has the whole list counted by it', 'lib/engine/copy.ts', ['first > 0 && all.every((high) => high === first)', 'first > 0']],
  ['rows a tenth of a pixel higher, at another zoom, are taken for as high as they were', 'lib/engine/rowHigh.ts', ['const SAME = 0.01;', 'const SAME = 0.5;']],
  // What of the user's leads to a list of Gmail's own (strays.ts: nobody.test.ts).
  ['Enter in an email counts as the way to such a list', 'lib/engine/strays.ts', ["key === 'Enter' && on?.closest?.(DOORS)", "key === 'Enter'"]],
  ['any button counts as one', 'lib/engine/strays.ts', ["const DOORS = 'a:not([href]), .b8 [role=\"link\"]:not(#link_undo)';", "const DOORS = 'a:not([href]), [role=\"button\"], .b8 [role=\"link\"]:not(#link_undo)';"]],
  ['whatever is called a link counts, a "Reply" and the Undo too', 'lib/engine/strays.ts', ['.b8 [role="link"]:not(#link_undo)', '[role="link"]']],
  ['a link to the inbox leads to any list', 'lib/engine/strays.ts', ['(sure.to === null || sure.to === at)', 'true']],
  ['the line of a link in the menu leads anywhere', 'lib/engine/strays.ts', [" ?? on?.closest?.('.TO')?.querySelector('a[href]')", '']],
  ["the word in Gmail's notice leads nowhere", 'lib/engine/strays.ts', ['    else if (on?.closest?.(DOORS)) this.doorAt = this.env.now();\n', '']],
  ['a key that changes mail goes to a list nobody asked for', 'lib/app/app.ts', [' || nobodys(k) ||', ' ||']],
  ['the user is not told that it did nothing', 'lib/app/app.ts', ['    engine.onWords?.(NOT_DONE);\n', '']],
  ['the keys are kept from a list the user has pressed the mouse on', 'lib/engine/strays.ts', ['return this.unasked && this.pressedAt <= this.idle!.since;', 'return this.unasked;']],
  // A star Gmail was told of, and has not shown yet as an email is asked for (star.ts: act/pressed.test.ts).
  ['a star Gmail took, and showed late, is one it could not be told of', 'lib/engine/act/star.ts', ['late && !between) return tell([row.id]);', 'late && !between) return refuse();']],
  // Gmail stands ahead only where nothing is owed (ahead.test.ts).
  ['Gmail stays ahead with something of the user\'s still owed', 'lib/engine/gmailPort.ts', ['    if (this.owes()) return false;\n', '']],
  // (lib/screen/lists.test.ts, and random use: 313,paged,clicks.)
  ["Gmail's Back button, over an email that is not in the inbox, does not lead to all mail: the email comes back", 'lib/engine/strays.ts', ["this.at === 'all' ? Math.max(this.outAt, this.doorAt) : this.doorAt", 'this.doorAt']],
  // It goes there from the click on the bundle (ahead.ts: ahead.test.ts). Live round 25.
  ['for a bundle the user has just come to Gmail waits until their hands are off', 'lib/engine/ahead.ts', ['if (screen?.fresh) return', 'if (false) return']],
  ['keys that only move in our list keep Gmail from the mail they lead to', 'lib/engine/ahead.ts', [' && !MOVES.has(key)', '']],
  ['Gmail is sent to every bundle the user steps over in the panel', 'lib/engine/ahead.ts', ['(screen.steps ? STEP_MS : SOON_MS)', 'SOON_MS']],
  ['Gmail is sent on from a search that is not in yet, and makes them all', 'lib/engine/ahead.ts', ['!at.trip.view || !this.stays(at.fresh)', '!this.stays(at.fresh)']],
  ['Gmail leaves at once for mail far down, and the email that is opened first waits for that', 'lib/engine/ahead.ts', ['if (later > 0) return this.wait(later), null;\n', '']],
  ['the first page of a new tab counts as loaded before it is', 'lib/engine/ahead.ts', ['.slice(0, this.loaded)', '']],
  ['mail below the 50th row of a page counts as loaded', 'lib/engine/ahead.ts', ['[13_000, LOADS]', '[13_000, 1000]']],
  ["after a bundle was cleared Gmail waits for its own Undo to go before it is sent to the next one's mail", 'lib/engine/gmailPort.ts', ['if (offer && !(past && ', 'if (offer && !(false && ']],
  ['it is sent there and called back at once, for that Undo', 'lib/engine/ahead.ts', ['at.given ||= !this.stays(at.fresh);', 'at.given ||= !this.stays(false);']],
  ['it is sent there with the mail that was archived still in its list', 'lib/engine/gmailPort.ts', ['(!changeOf(offer.op)?.gone || !ids(this.inbox.home?.rows ?? []).some((id) => offer.ids.includes(id)))', 'true']],
  // Whether a button leads to all mail goes by the email the user had before them, not by the one Gmail was sent to (next.test.ts).
  ['a button pressed over an email of the inbox leads to all mail', 'lib/engine/strays.ts', ["if (this.under?.startsWith('all/')) this.outAt", 'this.outAt']],
  ["Gmail's Back button leads to all mail only where that is the email Gmail was sent to last", 'lib/engine/strays.ts', ["if (this.under?.startsWith('all/')) this.outAt", "if (this.meant.startsWith('all/')) this.outAt"]],
  // A label of Gmail's own label menu, and what is pressed right behind it (hands.ts: hands.test.ts).
  ["z right behind a label in Gmail's label menu does not know which label that was", 'lib/engine/hands.ts', ['only: true }, this.labels(), op);', 'only: true }, this.labels());']],
  ['a label pressed right before the next one is forgotten: z takes back an older change', 'lib/engine/hands.ts', ['    if (!d?.label) return;\n', '    return;\n']],
  ['a label that was told as the next one was pressed is told once more when the subject shows it', 'lib/engine/hands.ts', [' && !this.isKnown(op, d)', '']],
  ["a label whose Undo had come before the next one was pressed is not named any more", 'lib/engine/hands.ts', ['    if (d.told) return answers.known(d.told, { op: d.label, ids: d.ids });\n', '    if (d.told) return;\n']],
  // After the browser's Back or Forward Gmail goes on to the list of the screen that is on show (ahead.ts: ahead.test.ts).
  ["after the browser's Back and Forward Gmail stays at its inbox until the user does something", 'lib/engine/ahead.ts', ['if (at.trip.late) this.barred = at.to;', 'if (at.trip.late || at.trip.over) this.barred = at.to;']],
  // The numbers in Gmail's menu (numbers.ts: numbers.test.ts).
  ["a label with a space in its name is another one in Gmail's menu", 'lib/engine/numbers.ts', [".replace(/\\+/g, ' ')", '']],
  ["a label's number of a thousand and more is none", 'lib/engine/numbers.ts', [".replace(/\\D/g, '')", '']],
  ["a label's address that cannot be read ends the engine's look", 'lib/engine/numbers.ts', ['  } catch {\n    return null;', '  } catch (e) {\n    throw e;']],
  // On the way back over a step Gmail added by itself (browser.test.ts; what it is for is in the screen's list: steps.test.ts).
  ['on its way back over such a step Gmail counts as being on it still', 'lib/engine/browser.ts', ['(walking && next && !next.push ? steps()[walking.to]?.key : win.navigation?.currentEntry?.key)', 'win.navigation?.currentEntry?.key']],
  ['a second step back is asked for with one on its way: two are made', 'lib/engine/browser.ts', ['const by = next ? null : past();', 'const by = past();']],
  // A star put on, and pressed again to come off before Gmail blinks it (blink.ts: blink.test.ts, act/pressed.test.ts). Seed 14,paged.
  ['the row that loses its star in a blink is the proof that it came off', 'lib/engine/blink.ts', ['if (doubt) return this.held(r, s, true, STAYS_MS);', '']],
  ['a star seen to be off in the reader is held for on in its row for 0.4 s', 'lib/engine/inbox.ts', ['    if (!on) this.blinks.off(id);\n', '']],
  ["the row is held for on though Gmail's notice says that its star is off", 'lib/engine/blink.ts', [' && !s.said?.() && !s.other?.due', ' && !s.other?.due']],
  ['a row that has its star back after a blink is off the moment it blinks again', 'lib/engine/blink.ts', ['    if (!s.shown && !behind) this.counted(s);\n', '']],
  // A press the user made on the picture of an email (press.ts: press.test.ts).
  ['what the user pressed on the picture of an email counts as a press of ours', 'lib/engine/press.ts', ['spotOn(el), 0, true);', 'spotOn(el), 0, false);']],
  // A row's own "Mark as read" in one of Gmail's own lists (hands.ts, and the stand-in's ownLists.ts: hands.test.ts). Seed 2423,calm.
  ["a row's own \"Mark as read\" counts as the user's \"Mark as unread\"", 'lib/engine/hands.ts', ["{ type: 'read', on: act === 'read' }, [id]", "{ type: 'read', on: act !== 'read' }, [id]"]],
  ["the stand-in does nothing at a row's own \"Mark as read\" in one of Gmail's own lists", 'lib/fakepage/ownLists.ts', ['      if (mark) this.mark(el, tr, mark);\n', '']],
  // The user's own hand in random use (randomHands.ts: randomHands.test.ts). Seed 1448,paged,home.
  ['random use presses an Undo nobody can see', 'lib/fakepage/randomHands.ts', ['dice() < 0.3 && noticeSeen(doc)', 'dice() < 0.3']],
  ["random use never presses the Undo in Gmail's notice", 'lib/fakepage/randomHands.ts', ['dice() < 0.3 && noticeSeen(doc)', 'dice() < 0.3 && !noticeSeen(doc)']],
  // A row that says a change is made, and it is not (act/row.ts: act/row.test.ts). Seed 294,tabs.
  ['a change is refused for as long as the row says that it is made', 'lib/engine/act/row.ts', ['isNoop(job.op, row.facts)) saidSo.add(job.cmd);', 'isNoop(job.op, row.facts)) saidSo.delete(job.cmd);']],
  // The email that is up is left for a moment for one that came up on the way to it (act/act.ts: strays.test.ts).
  ['an email that came up on the way to another one stays read for as long as that one is up, for its row still says "unread"', 'lib/engine/act/act.ts', ['(!row || (tools.saidSo.has(job.cmd) && isNoop(job.op, row.facts)))', '!row']],
  // Read in Gmail is what the user has seen, whatever they press (passedBy.test.ts).
  ['the stand-in marks an email as read up to 3s after it came up, also with the times of real Gmail', 'lib/fakepage/page.ts', ['this.newAfter ? 0 : marks', 'marks']],
  // An email the user has closed stays closed, whatever they went to in between (strays.ts: upAgain.test.ts). Seed 20,paged,backs.
  ["an email the user went back to from Gmail's Sent, before that was there, comes up again after they have closed it", 'lib/engine/strays.ts', ['return this.isGone(name) || (this.isUp(name) && !this.isUp(emailAt(this.course.at)));', 'return this.isGone(name);']],
  ['an email we send Gmail back to while it is still on show comes up again after the user has closed it', 'lib/engine/strays.ts', ['    const again = name !== null && this.isAgain(name);\n    this.leaves(name);', '    const again = name !== null && this.isGone(name);\n    this.leaves(name);']],
  ["the hand that led to a label of Gmail's has led to the email that comes up over it, too", 'lib/engine/strays.ts', ['    if (name === null) this.handAt = -Infinity;\n', '']],
  // Which list has come up, where Gmail was sent on before the one before was in (whichList.ts: whichList.test.ts, and viewAll.test.ts here).
  ['the list of the search before is taken for the one Gmail was sent on to: "View all" has the two rows of the bundle for good', 'lib/engine/away.ts', ['return this.owed.which(view, at, way.since) ?? STRANGE;', 'return at;']],
  ['a list that is there sooner than Gmail finds anything is taken for the one that was asked for last', 'lib/engine/whichList.ts', ['now - since >= (onlyInbox(words) ? FASTEST_MS : FASTEST_OTHER_MS)', 'now >= since']],
  ['nobody looks whether the rows of a list can be those of the search before', 'lib/engine/whichList.ts', ['const other = due.find((l) => fits(view, l.to));', 'const other = undefined;']],
  ['nobody looks whether the rows of a list fit the search it is taken for', 'lib/engine/whichList.ts', ['if (!other && fits(view, to) !== false) return to;', 'if (!other) return to;']],
  // The line the user reads, in an email whose pictures get their height later than its text is there (line.ts, giveWay.ts, emailPlace.ts, rebuilt.ts, emailStill.ts: the test files beside them; in a real browser: e2e/v2-late-pictures.mjs).
  ['the picture of an email goes as soon as its message begins where it did, though the line the user reads stands higher', 'lib/engine/giveWay.ts', ['Math.abs(off.text) <= NEAR && Math.abs(off.line) <= NEAR', 'Math.abs(off.text) <= NEAR']],
  ['no more time is given to a line whose picture above it is still to come than to a message that has moved', 'lib/engine/giveWay.ts', ['late ? Math.max(GIVE_MS, came + LATE_MS - this.since) : GIVE_MS', 'GIVE_MS']],
  ['the picture of an email goes in the end, and the line the user reads jumps', 'lib/engine/giveWay.ts', ['to.scrollTop += off.line;', 'void 0;']],
  ['an email at its top is not at its top once its picture has gone', 'lib/engine/giveWay.ts', ['if (from.scrollTop > 0 && off', 'if (off']],
  ['the wheel is broken off as the picture of an email goes in the end', 'lib/engine/giveWay.ts', [' + (scrolls ? SCROLL_MS : 0)', '']],
  ["no picture is there where Gmail writes only what is in a message anew, and the line jumps", 'lib/engine/rebuilt.ts', [' || this.moved()) this.apart();', ') this.apart();']],
  ['a picture stands in the way of what the user folds or unfolds in the email', 'lib/engine/rebuilt.ts', [' || this.env.now() - this.handed < HAND_MS || Math.abs(el', ' || Math.abs(el']],
  ['the place in an email that is built anew is where its message begins, not the line', 'lib/engine/emailPlace.ts', ['- text.at + off : down', '- text.at : down']],
  ['a picture that comes later than an email is held has the line jump', 'lib/engine/emailPlace.ts', [' || (this.late && this.env.now() - this.since <= LONG_MS)', '']],
  ['the room above the text is taken for the line having come down', 'lib/engine/emailPlace.ts', ['this.above?.text === its ? parseFloat(its.style.paddingTop) || 0 : 0', '0']],
  ['the pictures in the picture of an email have no height until they are loaded', 'lib/engine/emailStill.ts', ['if (width && height) this.sized.push(', 'if (false) this.sized.push(']],
  ['of lines that say the same the first is taken for the one the user reads', 'lib/engine/line.ts', [' && left-- === 0', '']],
  ['an empty piece of an email is taken for the line', 'lib/engine/line.ts', ['!n.data.trim() :', 'false :']],
  ['a box with nothing to read below the edge ends the search for the line', 'lib/engine/line.ts', ['    if (its) return its;\n', '    return its;\n']],
  // Two seconds are the end of a picture, whatever took them (giveWay.ts: giveWay.test.ts; in a real browser: e2e/v2-trip-short.mjs).
  ['the pictures in the mail get two seconds more after Gmail was away from it for as long', 'lib/engine/giveWay.ts', ['Math.max(GIVE_MS, came + LATE_MS - this.since)', 'LATE_MS']],
  ['an email Gmail was away from for long is seen before what stands above its text is there', 'lib/engine/giveWay.ts', ['Math.max(GIVE_MS, came + LATE_MS - this.since)', 'came + LATE_MS - this.since']],
  // A picture in the mail is a line once it is loaded (line.ts: line.test.ts, giveWay.test.ts, emailPlace.test.ts; in a real browser: e2e/v2-place-holds.mjs).
  ['with a picture first in sight that is not loaded yet the text below it stands too high', 'lib/engine/line.ts', ['if (!at || !line.high || (box?.height ?? 0) >= line.high - NEAR) return', 'if (at !== undefined) return']],
  ['behind a picture that is the first in sight nothing is known to go by', 'lib/engine/line.ts', ['    if (isText(n)) break;\n', '    break;\n']],
  ['the still picture of an email goes while a picture the user sees first is still to come', 'lib/engine/giveWay.ts', ['(!off.late && Math.abs', '(Math.abs']],
  ['the still picture of an email waits for a picture in the mail no longer than for its head', 'lib/engine/giveWay.ts', ['(off.late || Math.abs', '(Math.abs']],
  ['the place in an email is given up while the picture the user sees first is still to come', 'lib/engine/emailPlace.ts', ['this.late = late || Math.abs', 'this.late = Math.abs']],
  // Gmail's Back button right after a change Gmail did not take (hands.ts: hands.test.ts). Seed 3103.
  ["Gmail's Back button right after a change of the user's own that Gmail did not take counts as Gmail leaving the email for that", 'lib/engine/hands.ts', ['    if (act === BACK) this.stays();\n', '']],
  // A bundle read with j, onto mail Gmail has still to load (pace.test.ts, strays.test.ts).
  ['mail Gmail had up late, after it was sent on, takes the email the user reads from them to be made unread again', 'lib/engine/gmailPort.ts', ["this.say({ type: 'peeked', id, late: true })", "this.say({ type: 'peeked', id })"]],
  ['a step from one email to the next is over before Gmail is sent on', 'lib/screen/reading.ts', ['else if (moves || run) this.wait = this.painted(this.rest);', 'else if (moves || run) this.wait = env.after(QUICK_MS, this.rest);']],
  // A star is asked for while Gmail builds the email that is up anew, with no message in it (star.ts: turns.test.ts). Random use, seed "17,calm".
  ['Gmail\'s key for a star is pressed while there is no message in the email that is up', 'lib/engine/act/star.ts', ["  if (!trying.has(job) && bare(view)) return awaits(job, tools);\n", '']],
  ['a star waits for the messages of an email for ever where they never come back', 'lib/engine/act/star.ts', ["  if (now >= bareSince.get(job)! + HEAD_MS) notInReader(job, tools);\n", '']],
  // The still picture of the email being read, with nothing asked of Gmail (screenRules.ts: screenRules.test.ts). Seed 3330.
  ['random use takes the picture of an email Gmail lost, and is sent back to, for one that nobody takes away', 'lib/fakepage/screenRules.ts', ['(!rest || comesBack(w))', '!rest']],
  ['random use lets that picture stand where Gmail is not on its way back to the email', 'lib/fakepage/screenRules.ts', ["engine.mayLose && [gmailLongId(open), legacyOf(open)].includes(/^(?:inbox|all)\\/([^?]+)/.exec(gmail.address)?.[1] ?? '')", 'engine.mayLose']],
  ['random use lets it stand for good', 'lib/fakepage/screenRules.ts', ['open !== null && engine.mayLose && [', 'open !== null && [']],
  // An email the user went to by its address and left for a list of ours before it was up (world.ts: visit.test.ts). Seed 3351.
  ['the page made for tests takes an email the user has left before it was up, for a list of ours, for one they read', 'lib/fakepage/world.ts', ['      gmail.turnedAway();\n', '']],
  // Several changes with Gmail's own buttons within a moment, and one notice for them (quickHands.test.ts, named.test.ts).
  ['a change after the one that may have had the only notice is waited for as long as if nothing had come', 'lib/engine/answers.ts', ['      for (const t of more) this.brief(t);\n', '']],
  ['the same where the notice came before that change was told', 'lib/engine/answers.ts', ['    if (t) this.brief(t);\n', '']],
  ['of two labels within a moment the notice is not asked which one it is for', 'lib/engine/answers.ts', ['const named = first ? this.named([first, ...more]) : undefined;', 'const named = undefined;']],
  ['a label the next one took the notice of is not known to be made as the subject shows it', 'lib/engine/hands.ts', ['    this.showsKnown();\n', '']],
  ["the second of two notices is taken for the one of the label pressed before", 'lib/engine/answers.ts', ['(t.at === pressed.at && t.cmd > 0)', 't.at === pressed.at']],
  ['z comes before what the user pressed in Gmail in that very moment is said', 'lib/engine/gmailPort.ts', ['this.byHand.admit() || this.out.length', 'this.byHand.admit()']],
  ['a notice is held to name a label where another change is among those it can be for', 'lib/engine/named.ts', ["  if (!ops.every((op) => op.type === 'label')) return -1;\n", '']],
  ['Gmail has a notice for each of two labels within a moment', 'lib/fakepage/page.ts', ['(this.chance(0.5) || label?.passed)', 'this.chance(0.5)']],
  ['an Undo that comes after its change was waited for no more is taken for the one of a change told since', 'lib/engine/answers.ts', ['t.passed = t.loose = true;', 't.passed = true;']],
  ['such an Undo that came with nothing told since is looked for once more', 'lib/engine/answers.ts', ['      for (const t of this.told) delete t.loose;\n', '']],
  ['such an Undo is looked for though the one of a later label has come', 'lib/engine/answers.ts', ['      before.passed = true;\n      delete before.loose;\n', '      before.passed = true;\n']],
  ['such an Undo is looked for though one has come that was for it or for a later change', 'lib/engine/answers.ts', ['      first.passed = true;\n      delete first.loose;\n', '      first.passed = true;\n']],
  ['the last of three Undos is taken for ours, though it may be for what the user pressed before that', 'lib/engine/answers.ts', ['    if (ours?.loose) return undefined;\n', '']],
  ['a label whose name is a word of the notice is taken for one whose name was cut short', 'lib/engine/named.ts', ['  if (CUT.test(said) && !names.some((name) => CUT.test(name))) return -1;\n', '']],
  ['a label with another kind of space in its name is not found in the notice', 'lib/engine/named.ts', ["words.replace(/\\s+/gu, ' ').trim()", 'words']],
  // What a search finds on the page made for tests (search.test.ts).
  ['of three words with OR between them the last is one all mail has to hold, on the page made for tests', 'lib/fakepage/search.ts', ["while (parts[at] === 'OR') {", "if (parts[at] === 'OR') {"]],
  ['a minus before a word of a search means nothing on the page made for tests', 'lib/fakepage/search.ts', ['return not ? (f) => !test(f) : test;', 'return test;']],
  ['{ } is no "or" on the page made for tests', 'lib/fakepage/search.ts', ['(any ? all.some((t) => t(f)) : all.every((t) => t(f)))', 'all.every((t) => t(f))']],
  // Back at an email a moment after going on from it (emailPlace.test.ts).
  ['the picture an email gives way to in the step it comes up in says nothing of where the user reads, and Gmail has it at its top 70ms later', 'lib/engine/emailPlace.ts', ['    if (still && of === id) this.picture(still);\n', '']],
  // Gmail's list is off show for a moment while Refresh is on its way (gmailPort.test.ts; random use, 3442).
  ['a read of the inbox takes the rows for fresh though Gmail had something else on show while its Refresh was on its way', 'lib/engine/scan.ts', ['if (!late && !left) {', 'if (!late) {']],
  ['our own Refresh has the rows taken for fresh though Gmail had something else on show while it was on its way', 'lib/engine/gmailPort.ts', ['fresh.late || fresh.left || !home', 'fresh.late || !home']],
  // Where Gmail was for us is no step to come back to (away.test.ts; random use, 3561).
  ["Gmail is sent out over a step of ours with none of our screens below it, the user goes to Gmail's Starred meanwhile, and Back leads to where it was for us", 'lib/engine/away.ts', ['else if (env.mine() && pageOf(this.at) === 1) {', 'else if (!this.way) {']],
  ["the step Gmail was sent out over is not ours any more once it is back", 'lib/engine/away.ts', ['    if (way.lent !== null && way.lent === this.loop.env.steps.at()) this.loop.env.steps.spares();\n', '']],
  // The ticks change between the press on More and its menu (act/gmails.test.ts).
  ['Mute is picked in a menu that is for other rows than were meant by then', 'lib/engine/act/gmails.ts', ['      if (!this.ticks.only(list, d.ids)) return this.unfit(d, d.menu);\n', '']],
  // An email Gmail insisted on is up beside our list (strays.test.ts).
  ['an email Gmail insisted on stands beside our list, and the tab looks at the page again and again for as long as it is up', 'lib/engine/strays.ts', ['      idle.rests = null;\n      this.settle();\n', '      idle.rests = null;\n      this.settle();\n      if (this.idle === idle) this.rests();\n']],
  ['our screen gives way to such an email long after it came up, and the tab stays there', 'lib/engine/strays.ts', [', STAGE, () => this.settle())', ', STAGE, () => {})']],
  // An archived email under its row's short id (visits.test.ts).
  ["mail that is not in the inbox counts as on its way out where the address has its row's short id", 'lib/engine/visits.ts', ['namesIn(w.view).includes(name)', "namesIn(w.view).includes(name) && !(cleanHash(this.env.hash()).startsWith('all/') && name !== longId(w.id))"]],
  // When Gmail was last sent anywhere (nobody.test.ts).
  ['all mail that comes up long after Gmail was sent to an email is taken for its answer', 'lib/engine/strays.ts', ['this.env.now() - this.course.since <= UNKNOWN_MS ? 1 : 0', 'this.env.now() - this.course.since <= Infinity ? 1 : 0']],
  ['an email Gmail does not know is asked for more often than it takes to know that: when it was sent there is not noted', 'lib/engine/course.ts', ["    this.by = 'us';\n    this.since = this.wheel.now();\n", "    this.by = 'us';\n"]],
  ['the same where it was sent back there', 'lib/engine/course.ts', ['    this.since = this.wheel.now();\n    if (!this.wheel.takeBack', '    if (!this.wheel.takeBack']],
  // Whose word it is that Gmail goes somewhere (course.ts).
  ['an email the user has just gone to by themselves counts as opened here, until the next look', 'lib/engine/course.ts', ["return this.by === 'us' && this.now === this.to;", "return this.by === 'us';"]],
  ['where the user has us take Gmail counts as where the engine sent it', 'lib/engine/course.ts', ["        if (by === 'user') return wheel.go(hash, push && !(this.by !== 'user' && wheel.by() !== 'user' && wheel.atop()), theirs);\n", '']],
  ["the user goes to a view while Gmail stands on a step it added by itself: the browser's Back leads to that one", 'lib/engine/course.ts', ["push && !(this.by !== 'user' && wheel.by() !== 'user' && wheel.atop())", 'push']],
  ['a view the user goes to is written over the one they were at', 'lib/engine/course.ts', ["!(this.by !== 'user' && wheel.by()", '!(wheel.by()']],
  ['the same where they went there just now, and nobody has looked yet', 'lib/engine/course.ts', ["this.by !== 'user' && wheel.by() !== 'user' && ", "this.by !== 'user' && "]],
  // A star Gmail put back by its own Undo (blink.test.ts).
  ["a star that is back by Gmail's own Undo is off for as long as its row is taken to be behind", 'lib/engine/act/undo.ts', ["  if (back.type === 'star') inbox.starred(o.ids, back.on);\n", '']],
  ["a star the user puts back with Gmail's own Undo is off for as long as its row is taken to be behind", 'lib/engine/hands.ts', ["    if (back.type === 'star') inbox.starred(o.ids, back.on);\n", '']],
  // An email that was given up, and the Undo of Gmail's notice pressed right after (strays.test.ts). Seed 20191 of random use.
  ["a press on the Undo in Gmail's notice counts as the user's way to an email that comes up late just then", 'lib/engine/strays.ts', [`[role="link"]:not(#link_undo), [role="menuitem"]'`, `[role="link"], [role="menuitem"]'`]],
  // A menu Gmail closed before it was up (labels.test.ts). Seed 20075 of random use.
  ['a label menu that was closed before it was up, by a button that is new, comes back in sight', 'lib/engine/menu.ts', ['for (const menu of known ? [known] : may)', 'for (const menu of known ? [known] : [])']],
  ["the whole page is styled anew for each number of what is drawn over Gmail's search box", 'lib/engine/searchBox.ts', ['=> box.style.setProperty(name', '=> root.style.setProperty(name']],
  ["what is drawn over Gmail's search box is measured after the page was told of it", 'lib/engine/searchBox.ts', ["    root.setAttribute(HELD, text ? 'words' : 'empty');\n", ''], ['    const [at, from] = [', "    root.setAttribute(HELD, text ? 'words' : 'empty');\n    const [at, from] = ["]],
  ["a label from Gmail's menu for a row waits for a subject that never comes", 'lib/engine/hands.ts', ['if (op && !this.isUp(ids))', 'if (op && ids.length > 1)']],
  ["a label from Gmail's menu over an open email is told before the subject shows it", 'lib/engine/hands.ts', ['if (op && !this.isUp(ids))', 'if (op)']],
  ["a label found by a word in Gmail's label menu and taken with Enter is not heard", 'lib/engine/hands.ts', ["e.key === 'Enter' ? '.J-N-JT, .J-LC-JT' : '.J-N-JT'", "'.J-N-JT'"]],
  ["the name of a label in Gmail's menu waits for an Apply, as its box does", 'lib/engine/hands.ts', ["if (on.closest('.J-LC-Jo'))", "if (item.matches('.J-LC'))"]],
  ["a label whose box was pressed in Gmail's menu counts as put on before its Apply", 'lib/engine/hands.ts', ["if (on.closest('.J-LC-Jo'))", 'if (!ids.length)']],
  ["a press on a label in Gmail's menu beside its name and its box waits for an Apply, as on its box", 'lib/engine/hands.ts', ["if (on.closest('.J-LC-Jo'))", "if (on.closest('.J-LC-Jo') || on.matches('.J-LC'))"]],
  ["Apply in Gmail's label menu for one label is not known by that label: once Gmail's Undo is gone z goes to the change before", "lib/engine/hands.ts", ["const op = applies && this.boxes.size === 1 ? all[0] : labelled(item);", "const op = applies ? undefined : labelled(item);\n    if (applies && this.boxes.size === 1) all.length = 0;"]],
  ["of several labels of one Apply z takes back one alone", "lib/core/commands.ts", ["const rest = c.step !== undefined && this.all.get(this.undoable.at(-1) ?? 0)?.step === c.step ? this.undo() : null;", "const rest = null;"]],
  ["a box in Gmail's label menu that is as it was counts as changed by Apply", "lib/engine/hands.ts", ["is !== was && is !== 'some'", "is !== 'some'"]],
  ["Gmail's Undo for an Apply of several labels is taken to be for something nobody heard: z is about that", "lib/engine/hands.ts", ["    answers.apart();\n", ""]],
  ["a label that was pressed and then filtered out of Gmail's menu is not known at its Apply", "lib/engine/hands.ts", ["    if (menu) this.stand(menu);\n    else this.boxes.clear();\n", "    if (!menu) this.boxes.clear();\n"]],
  // What is asked of the whole page passes over our own list (dom.ts: dom.test.ts).
  ["what stands behind our own list in the page is asked nothing: Gmail's view is not found", 'lib/engine/dom.ts', ['for (let i = path.length - 1; i > 0; i--)', 'for (let i = 0; i > 0; i--)']],
  ['what stands before our own list in what it stands in is asked nothing', 'lib/engine/dom.ts', ['    for (let el = path[i]!.firstElementChild; el && el !== path[i + 1]; el = el.nextElementSibling) yield { el, alone: false };\n', '']],
  ['what our own list stands in is asked with all that is in it: our list is gone through with it, and a thing is found once for each of them', 'lib/engine/dom.ts', ['yield { el: path[i]!, alone: true };', 'yield { el: path[i]!, alone: false };']],
  ["a part of the page is asked for what is in it and not what it is: a window of Gmail's right under body is not seen", 'lib/engine/dom.ts', ['    if (el.matches(what)) found.push(el as E);\n', '']],
  ['the first of a kind on the page is never a part of it itself', 'lib/engine/dom.ts', ['const found = el.matches(what) ? (el as E) : alone ? null : el.querySelector<E>(what);', 'const found = alone ? null : el.querySelector<E>(what);']],
  ['the first of a kind is looked for in what our own list stands in, our list and all', 'lib/engine/dom.ts', [': alone ? null : el.querySelector<E>(what);', ': el.querySelector<E>(what);']],
  ["whatever stands right under body counts as a menu of Gmail's", 'lib/engine/dom.ts', ["=> m.matches('div[role=\"menu\"]'));", '=> true);']],
];

mutate(
  MUTANTS,
  [
    ['lib/engine', {}],
    ['lib/fakepage', { TIDINGS_PAGE_SEEDS: SEEDS }],
  ],
);
