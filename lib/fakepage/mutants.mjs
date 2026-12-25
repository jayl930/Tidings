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

// (One seed is three runs of several seconds each, and the tree as it is has to come through all of them first.)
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
    ['        const late = job.fresh.late;', '        const late = false;'],
  ],
  [
    'the first page is not loaded afresh once the further pages are read: what changed meanwhile goes unseen',
    'lib/engine/scan.ts',
    ["        if (w.at === 'list' && w.page === 1) return this.press(job, w.view, 'last');", "        if (w.at === 'list' && w.page === 1 && home) return this.last(job, w.view, home);"],
  ],
  [
    'pages that add up to Gmail\'s count are taken for the whole inbox though mail left a page already read',
    'lib/engine/scan.ts',
    ['    const complete = !job.holes && still && all.length === p!.total;', '    const complete = !job.holes && all.length === p?.total;'],
  ],
  [
    'a page of the inbox that did not come is passed over, and the rest is told as the whole inbox',
    'lib/engine/scan.ts',
    ['    if (!this.loop.late()) return;\n    job.holes = true;\n    this.toBack(job);', '    if (!this.loop.late()) return;\n    this.toBack(job);'],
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
    'a read that cannot come out whole is made again for ever',
    'lib/engine/scan.ts',
    ['    if (this.tries >= MAX_RETRIES) return;\n', ''],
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
    ['          this.inbox.loaded(job.stamp);\n          this.loop.sound();', '          this.inbox.loaded(job.stamp);'],
  ],
  [
    "an email is opened by its row's short id: Gmail writes its own over it as a new step, and the browser's Back opens the email again",
    'lib/engine/gmailPort.ts',
    ['      const id = longId(job.id) ?? this.inbox.row(job.id)?.legacy;', '      const id = this.inbox.row(job.id)?.legacy;'],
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
    ['    this.inbox.loaded(stamp);', '    this.inbox.loaded(home.stamp);'],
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
    ['    if (!fresh) return;\n    this.want = false;', '    this.want = false;\n    if (!fresh) return;'],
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
    ["      if (!t.said) this.loop.say({ type: 'silent', cmd });\n", ''],
  ],
  [
    'a change Gmail did show is told as unanswered all the same when its time is up',
    'lib/engine/answers.ts',
    ["      if (!t.said) this.loop.say({ type: 'silent', cmd });", "      this.loop.say({ type: 'silent', cmd });"],
  ],
  [
    "Gmail's notice is not looked for: nothing tells when it comes",
    'lib/engine/gmailPort.ts',
    [' || this.answers.pending() || this.answers.isParting() || (this.want && this.answers.offered())', ' || this.answers.isParting() || (this.want && this.answers.offered())'],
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
    ['    return drawn.filter((r) => !this.behind.has(r.id));', '    return [...drawn];'],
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
    ['    this.inbox.loaded(stamp);', '    Object.assign(home, { stamp });'],
  ],
  [
    'a row Gmail did not take out is not believed again once the inbox was read afresh',
    'lib/engine/scan.ts',
    ['          this.inbox.loaded(job.stamp);', '          Object.assign(home, { stamp: job.stamp });'],
  ],
  [
    'a change is told while an earlier one still waits for its notice: whose the Undo is that comes then, there is no telling',
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return loop.track(w);\n', ''],
  ],
  [
    'a change waits for an earlier notice that will never come: the earlier change still counts as told once its time is up',
    'lib/engine/answers.ts',
    ['      this.told = this.told.filter((x) => x !== t);\n      if (!undone', '      if (!undone'],
  ],
  [
    "a change waits for the earlier one's notice only where it is made to a row, not with the reader's toolbar",
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return loop.track(w);', "  if (answers.unheard() && w.at !== 'reader') return loop.track(w);"],
  ],
  [
    "while a change waits for its turn, nothing is told of where the user takes Gmail: an email left with Gmail's own Back stays up on our screen",
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return loop.track(w);', '  if (answers.unheard()) return;'],
  ],
  [
    'a change waits for a notice with an Undo after an Undo was pressed too, though none can come',
    'lib/engine/act/act.ts',
    ['  if (answers.unheard()) return loop.track(w);', '  if ((answers as any).pending()) return loop.track(w);'],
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
    ['    if (answers.expects(job.of)) return loop.track(w);\n', ''],
  ],
  [
    "Gmail's Undo is waited for although no notice can come for that change any more",
    'lib/engine/act/undo.ts',
    ['    if (answers.expects(job.of)) return loop.track(w);', '    if ((answers as any).pending() || !o) return loop.track(w);'],
  ],
  [
    "while Gmail's Undo is waited for, nothing is told of where the user takes Gmail: an email left with Gmail's own Back stays up on our screen",
    'lib/engine/act/undo.ts',
    ['    if (answers.expects(job.of)) return loop.track(w);', '    if (answers.expects(job.of)) return;'],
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
    ['    const plain = !link && !!notice(doc);', '    const plain = !link;'],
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
    ["(b) => b.style.display !== 'none' && b.closest<HTMLElement>('.G-Ni')?.style.display !== 'none');", "(b) => b.style.display !== 'none');"],
  ],
  [
    "the list's toolbar button is taken for there while it is hidden itself, in a group that is on show: the one for the rows ticked before",
    "lib/engine/dom.ts",
    ["(b) => b.style.display !== 'none' && b.closest", "(b) => b.closest"],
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
    ["{ archive: '7', trash: '10', read: '1', unread: '2' }", "{ archive: '7', trash: '10', read: '2', unread: '1' }"],
  ],
  [
    'rows Gmail was told to take out all at once are believed as before',
    'lib/engine/act/several.ts',
    ['    if (change.leaves) inbox.takenOut(now);\n', ''],
  ],
  [
    'a change to several counts as made as soon as Gmail has shown it of one of them',
    'lib/engine/answers.ts',
    ['!(t.ids.every((id) => t.seen.has(id))', '!(t.ids.some((id) => t.seen.has(id))'],
  ],
  [
    "the ticks are left in Gmail's list after the change",
    'lib/engine/gmailPort.ts',
    ["    this.ticks.tidy(w, this.view(), this.labels.holds ?? this.gmails.holds ?? (this.job?.type === 'act' ? this.job : null));\n", ''],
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
    ['  if (answers.unheard()) return loop.track(w);', '  if (answers.unheard() && job.ids.length === 1) return loop.track(w);'],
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
    ['(t === last && plain)', '(t.undone && plain)'],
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
    ['    if (isNewNotice(was, this.noticed)) this.onNotice?.();', '    if (this.noticed) this.onNotice?.();'],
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
    ['      this.returning.add(id);\n', ''],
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
    ["const LIST_ACT: Record<ButtonAct, string> = { archive: '7', trash: '10',", "const LIST_ACT: Record<ButtonAct, string> = { archive: '7', trash: '17',"],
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
    "a star of another kind is clicked on and on: the next kind comes, and never none",
    'lib/engine/act/star.ts',
    ['  if (!isYellow(star)) return refuse();\n', ''],
  ],
  [
    'after a click that did not take a star off, the change waits for ever',
    'lib/engine/act/star.ts',
    ["  if (t.did === 'click') return late || !isYellow(star) ? refuse() : undefined;", "  if (t.did === 'click') return;"],
  ],
  [
    "Gmail's key is pressed with one number for all of its events: Gmail does not know it for its own",
    'lib/engine/press.ts',
    ["(name === 'keypress' ? letter : upper).charCodeAt(0)", 'upper.charCodeAt(0)'],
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
    'Snooze is among the buttons of a row, and does nothing',
    'lib/engine/look.ts',
    ['${L} tr.zA li.bqX.brv { display: none !important; }\n', ''],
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
    ['    back();\n    lent--;\n', '    lent--;\n'],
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
    ["    if (this.whereIs(view).at === 'behind' || this.behind.isRest(view)) return true;", '    if (this.behind.isRest(view)) return true;'],
  ],
  [
    'what Gmail shows behind our list is where the user took it',
    'lib/engine/gmailPort.ts',
    ["    if (this.behind.look(view, first)) return { at: 'behind' };", '    this.behind.look(view, first);'],
  ],
  [
    'something else is asked of Gmail while it is behind our list',
    'lib/engine/gmailPort.ts',
    ["    if (w.at === 'behind' && !this.behind.isFor(job)) return;\n", ''],
  ],
  [
    "an email opened behind our list is the user's as soon as they go to one of the inbox",
    'lib/engine/gmailPort.ts',
    ["    return w.at === 'reader' && this.behind.isRest(view) ? { at: 'none' } : w;", '    return w;'],
  ],
  [
    'a Refresh of our own counts as done though its list was left for something behind it',
    'lib/engine/gmailPort.ts',
    ['    if (this.behind.on) this.want = true;\n', ''],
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
  [
    "the browser's Back leads to what was done behind our list, where Gmail had added a step of its own",
    'lib/engine/away.ts',
    ["    if (env.mine() || !env.rewind()) env.go('inbox');", "    env.go('inbox');"],
  ],
  [
    "each way out behind our list makes the tab's history longer",
    'lib/engine/away.ts',
    ['    env.go(to, !env.mine());', '    env.go(to, true);'],
  ],
  [
    'Gmail does not come back, and is not told again',
    'lib/engine/away.ts',
    ["      env.go('inbox');\n      this.end(way);", '      this.end(way);'],
  ],
  [
    'wherever the user takes Gmail while it is behind our list, it is brought back',
    'lib/engine/away.ts',
    ['address !== undefined && (address === way.to || !!way.makes?.test(address));', 'address !== undefined && (address !== null || !!way.makes);'],
  ],
  [
    "our screen gives way before the user's view is in: what was opened behind it shows",
    'lib/engine/away.ts',
    ['    this.rest = view && view !== this.home() ? { view, email: emailIn(view) } : null;', '    this.rest = null;'],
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
    ["  if (view) loop.say({ type: 'peeked', id: job.id });\n", ''],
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
    ['.some((r) => r.id === id))) return byId(job, w, change, tools);', '.some((r) => r.id === id))) return refuse();'],
  ],
  [
    'Move to Inbox is looked for in the reader the inbox is read in, which does not have it',
    'lib/engine/act/act.ts',
    ['inTheReader(job.op) && !tools', '!tools'],
  ],
  [
    'a row on its way back into the list is not waited for: Gmail is sent out for its conversation at once',
    'lib/engine/act/byId.ts',
    ['    if (change.row && inbox.isBehind(id) && now - (at.row ??= now) < ROW_MS) return;\n', ''],
  ],
  [
    'a row that does not come back into the list is waited for for good',
    'lib/engine/act/byId.ts',
    [' && now - (at.row ??= now) < ROW_MS) return;', ') return;'],
  ],
  [
    'what a conversation shows of itself is not told before the change to it by its id',
    'lib/engine/act/byId.ts',
    ["    loop.say({ type: 'rows', list: idList([id]), stamp: job.stamp, rows: [seenIn(view, id, tools)], complete: false, asked: false });\n", ''],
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
    ['    return answers.waits(told);', '    return false;'],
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
    ["      if (w.at !== 'reader' && !this.env.mine() && (pageOf(this.env.hash()) ?? 1) > 1) this.env.go('inbox');\n", ''],
  ],
  [
    'a search is answered only once Gmail is back from it',
    'lib/engine/search.ts',
    ['    if (!trip) return this.set(job, w);', "    if (!trip) return this.set(job, w);\n    if (!trip.over && trip.view && pagerOf(trip.view)) this.behind.back(trip);\n    if (trip.over && w.at === 'behind') return;"],
  ],
  [
    'a search of more than a page counts as complete',
    'lib/engine/search.ts',
    ['nothing || (count!.from === 1 && count!.to === count!.total && rows.length === count!.total)', 'true'],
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
    ["      if (h.back || this.env.doc.activeElement === h.input) this.mend(h);\n", ''],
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
    ['    const spare = [...this.sought.keys()].filter((id) => !wanted.has(id));', '    const spare = [...this.sought.keys()];'],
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
  [
    'an email that came up over a step of Gmail\'s is not known as opened here',
    'lib/engine/gmailPort.ts',
    ['    return this.env.mine() || cleanHash(this.env.hash()) === this.sentTo;', '    return this.env.mine();'],
  ],
  [
    'an email once opened here counts as opened here wherever the user reads it later',
    'lib/engine/gmailPort.ts',
    ['    if (at !== this.sentTo) this.sentTo = null;\n', ''],
  ],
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
    ['  if (asked() || (t.row !== null', '  if (t || (t.row !== null'],
  ],
  [
    "a star in Gmail's reader is given up where Gmail's keys are turned off: nothing is clicked",
    'lib/engine/act/star.ts',
    ['  t.clicked = next;\n  for (const star of next) tap(star);\n', '  t.clicked = next;\n'],
  ],
  [
    "a star Gmail's reader does not take is waited for for ever",
    'lib/engine/act/star.ts',
    ['    if (late || clicked.some(', '    if (clicked.some('],
  ],
  [
    'a message that had no star keeps the one it got as another was to come off',
    'lib/engine/act/star.ts',
    ["  if (wrong) pressKey(view.ownerDocument, 's');\n", ''],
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
    ['    if (asked() && (wanted || offInRow', '    if (asked() && (offInRow'],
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
  ["Gmail's blink of a star is told as it is: the star goes off and on again on our screen", 'lib/engine/inbox.ts', ['this.blinks.steady(readRows(view, systemNames(this.loop.env.doc)))', 'readRows(view, systemNames(this.loop.env.doc))']],
  ['a star that was put on here and taken off somewhere else a moment later stays on our screen', 'lib/engine/blink.ts', ['if (s.other?.due || (!s.other && over)) {', 'if (!s.other && over) {']],
  ['nobody looks again when a star has been off for long enough', 'lib/engine/blink.ts', ['          this.loop.reread();\n', '']],
  ["a star counts as put on before Gmail's row has shown it", 'lib/engine/blink.ts', ['    if (!s.shown) return r;\n', '    s.shown ??= r;\n']],
  ['a star that Gmail was told of once is steady for ever', 'lib/engine/blink.ts', ['s.at > BLINK_MS', 's.at > Infinity']],
  ['a star taken off while Gmail blinks it counts as off with nothing pressed: it comes back, and a label its row does not show yet is gone for a moment', 'lib/engine/act/star.ts', ['  if (rows && !inbox.starsStand(rows)) return;\n', '']],
  [
    'on the page made for tests an email that was asked for is one opened behind the inbox once another one was left for a list',
    'lib/fakepage/page.ts',
    ["if (what !== 'reader' && this.opened === this.wanted) this.wanted = null;", "if (what !== 'reader') this.wanted = null;"],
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
    ['if (!this.behind.handOver(to, job.id)) return this.behind.goOn() ? this.where() : w;', 'return w;'],
  ],
  [
    'from an email Gmail has up behind our list it goes back to its list before it goes to another one',
    'lib/engine/gmailPort.ts',
    ['if (!this.behind.handOver(to, job.id)) return this.behind.goOn() ? this.where() : w;', 'if (!this.behind.handOver(to, job.id)) return w;'],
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
    ['way.stay?.leaves || !this.isDue(way, true)) return false;', 'way.stay?.leaves) return false;'],
  ],
  [
    'Gmail is sent to another email from one it is about to leave by itself',
    'lib/engine/away.ts',
    ['if (!way?.view || way.over || way.left || way.stay?.leaves || ', 'if (!way?.view || way.over || way.left || '],
  ],
  [
    'what Gmail had up behind our list is on show until the email that was asked for is in',
    'lib/engine/away.ts',
    ['    this.release();\n    this.rest = { view, email: emailIn(view) };\n    return true;', '    this.release();\n    return true;'],
  ],
  [
    'the user goes to an email while another one waits for Gmail to be free: theirs is taken off the screen for it',
    'lib/engine/gmailPort.ts',
    ["      if (this.visits.coming(w, this.view() !== null) === 'yes') this.underway(job);\n", ''],
  ],
  [
    "the browser's Back is not heard while the next email waits for Gmail to be back from its list of all mail",
    'lib/engine/gmailPort.ts',
    ["if (this.job?.type === 'open' && this.job.sent) this.job.unknown = true;", "if (this.job?.type === 'open') this.job.unknown = true;"],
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
    [
      "  if (view) loop.say({ type: 'peeked', id: job.id });\n  over(view ? [seenIn(view, job.id, tools)] : []);",
      "  if (view && !job.hurried) loop.say({ type: 'peeked', id: job.id });\n  over(view && !job.hurried ? [seenIn(view, job.id, tools)] : []);",
    ],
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
    [' || h === `all/${long}`;', ';'],
  ],
  [
    'an address of mail that is not in the inbox counts as one that names no email',
    'lib/engine/visits.ts',
    ['/^(inbox|all)\\/./', '/^inbox\\/./'],
  ],
  [
    "what our drawing over Gmail's search box went by stays in the page's style once it is let go of, and once the engine is stopped",
    'lib/engine/searchBox.ts',
    ['    for (const name of this.drawn) root.style.removeProperty(name);\n', ''],
  ],
  // Where a press lands, the focus meanwhile, and the menu that comes late (press.ts, menu.ts).
  ["a press does not say where it landed: Gmail takes the one on a label for the end of the one on the menu's button, and does nothing", 'lib/engine/press.ts', ['cancelable: true, view, ...at }', 'cancelable: true, view }']],
  ["two presses land on one point where the menu comes up under its own button", 'lib/engine/press.ts', ['  while (last.some((p) => p.x === spot.x && p.y === spot.y)) spot.x++;\n', '']],
  ['things without a size share the points their presses land on', 'lib/engine/press.ts', ['x: -APART * numbers.get(el)!', 'x: -APART']],
  ["a button of Gmail's takes the focus from the user's box for a moment as it is pressed: a syllable is broken off", 'lib/engine/press.ts', ["    bar.setAttribute('inert', '');\n", '']],
  ["the rows are looked up anew after each tick: Gmail's page is laid out once for every row", 'lib/engine/press.ts', ["  const at = els.map(spotOn);\n  lend(els[0]!.ownerDocument, () => els.forEach((el, i) => mouse(el, ['click'], at[i])));", "  lend(els[0]!.ownerDocument, () => els.forEach((el) => mouse(el, ['click'])));"]],
  ["Gmail's filter box counts as the box the user types in, once the engine has lent it the focus: their next key goes into it", 'lib/engine/caret.ts', ['    if (putting || isLent()) return;', '    if (putting) return;']],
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
  ["a star taken off in a row that left the list before it could say so counts as one that could not be taken off", 'lib/engine/act/star.ts', ['    if (asked() && (wanted || offInRow.has(job.cmd))) return made();', '    if (asked() && wanted) return made();']],
  ["an email that Gmail is leaving by itself is at hand: the next change to it holds up the email the user goes on to for a second", 'lib/engine/gmailPort.ts', [' && !this.answers.isParting() && !this.visits', ' && !this.visits']],
  ["mail Gmail never said it had archived is back in the inbox on our screen because its chips are behind, although all of the inbox was read since", 'lib/engine/peek.ts', ['    const read = there !== null && inbox.knownSince(id) > at;', '    const read = false;']],
  ["after a read that could not tell all of the inbox nothing is known of it any more: chips that are behind take mail out of it", 'lib/engine/inbox.ts', ['    return this.all?.has(id) || (this.sure ? false : null);', '    return this.sure ? !!this.all?.has(id) : null;']],
  ["a click on a bundle while Gmail is on its way to a search does not call that off, and nothing done on our list afterwards is ever told", 'lib/engine/gmailPort.ts', ["    if (!this.on || isHome(this.env.hash(), this.opened()) || this.whereIs(view).at === 'behind' || this.behind.isRest(view)) return;", '    if (!this.on || this.atHome()) return;']],
  ['Gmail stays for good at an address it does not get to, with our list on show and nothing told of what is done there', 'lib/engine/gmailPort.ts', ["    if (this.visits.stranded(w.at === 'away' && this.atHome() && !isOtherApp(this.env.hash()))) return this.env.go('inbox');\n", '']],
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
  ['as the engine stops, the menu that is on its way comes into sight', 'lib/engine/menu.ts', ["    if (at?.button.isConnected && menuSays(at.button) === 'open') press(at.button);\n", '']],
  ['for a look at the email being read Gmail is taken away from it', 'lib/engine/peek.ts', ["  if (!job.trip && w.at === 'reader' && w.id === job.id && loop.shown() === job.id) return over([seenIn(w.view, job.id, tools, true)]);\n", '']],
  ['a look at the email being read goes by the labels its row had', 'lib/engine/peek.ts', [', ...(reading && { labels: head.labels })', '']],
  ['on the stand-in page Gmail leaves an email by itself though it was told in good time to go somewhere else', 'lib/fakepage/page.ts', ['    else this.departing = null;\n', '']],
  // What the user changes with Gmail itself (hands.ts, answers.ts).
  ["an Undo that comes while two changes wait for one is taken for the first one's", 'lib/engine/answers.ts', ['      first.passed = true;\n      return this.lapse(first.cmd);\n', '']],
  ["an Undo on offer for something nobody here heard of is passed over: z takes back an older change of ours", 'lib/engine/answers.ts', [' ?? this.byHand({ op: AWAY, ids: [], only: true });', ';\n    if (!t) return;']],
  ["Gmail's Undo for a change of the user's own is gone, and nobody says so", 'lib/engine/answers.ts', ["    if (cmd < 0) this.loop.say({ type: 'lapsed', cmd });\n", '']],
  ['a notice that comes too late for a change of ours counts as something the user did', 'lib/engine/answers.ts', ['    if (!first && this.loop.env.now() < this.overdue) return void (this.overdue = -Infinity);\n', '']],
  ['an email Gmail leaves by itself, for what the user did to it with a key of its own, counts as left by them', 'lib/engine/hands.ts', ['    if (!d || d.labels || !d.ids.includes(id) || d.at < since) return !!this.did && !this.did.stays && this.did.ids.includes(id) && this.did.at >= since;\n', '    if (since) return false;\n']],
  ['what Gmail did for the user with no notice for it is not seen in its list', 'lib/engine/hands.ts', ['    if (!d || d.labels || !changeOf(d.op)?.gone || !d.ids.some((id) => gone.includes(id))) return;\n', '    if (gone) return;\n']],
  ["what the user did is told after the rows that show it, and so changes nothing: z passes it over", 'lib/engine/gmailPort.ts', ['    this.byHand.witness(drawn.gone);\n    this.out.push(...rows);\n', '    this.out.push(...rows);\n    this.byHand.witness(drawn.gone);\n']],
  ['a button counts as pressed when the mouse goes up beside it', 'lib/engine/hands.ts', ['if (at && !e.button && this.pressable(e.target) === at) this.pressed(at);', 'if (at && !e.button) this.pressed(at);']],
  ["the engine's own presses count as the user's", 'lib/engine/hands.ts', ['        if (!(isOurs(e) && this.parts.working())) fn(e as T);', '        fn(e as T);']],
  ["what the engine presses for the user in a view of Gmail's own does not count as theirs", 'lib/engine/hands.ts', ['        if (!(isOurs(e) && this.parts.working())) fn(e as T);', '        if (!isOurs(e)) fn(e as T);']],
  ["the user's click on Gmail's own Undo is not heard", 'lib/engine/hands.ts', ['    if (offer?.link.contains(at)) return this.undone(offer);\n', '']],
  ["Gmail's key for its Undo is not heard", 'lib/engine/hands.ts', ['      if (!undoLink(env.doc) && notice(env.doc)) return this.undone(this.z.offer);\n', '']],
  ['the x of a label at the subject is not heard', 'lib/engine/hands.ts', ["    if (at.closest('.hO')) this.begin({ op: AWAY, ids: [id], only: true }, this.labels());\n    else if", '    if']],
  ['a star that is clicked at the subject is not heard', 'lib/engine/hands.ts', ['    else if (headStars(view).some((star) => star.contains(at))) this.starred(id, headStars(view));\n', '']],
  ["a key of Gmail's counts as done when it is pressed, also where Gmail's keys are turned off", 'lib/engine/hands.ts', ["    if (op && ids.length) this.begin(op === 'away'", "    if (op && ids.length) this.tell(op === 'away'"]],
  ["Gmail's own Back right after a key that did nothing counts as Gmail leaving the email for that key", 'lib/engine/hands.ts', ['    // (Anything else ends what was begun: Back is no answer of Gmail\'s to a key pressed before it.)\n    this.doing = null;\n', '']],
  ["the reader's Mark as unread is not heard", 'lib/engine/hands.ts', [", 2: { type: 'read', on: false } };", ' };']],
  ["a row's own buttons in a view of Gmail's are not heard", 'lib/engine/hands.ts', ["      if (act) this.made(act === 'archive' ? ARCHIVE : act === 'trash' ? TRASH : { type: 'read', on: act === 'read' }, [id]);\n      else if (star)", '      if (star)']],
  ['a label that is moved to counts as moved to for mail that goes to one of the tabs of the inbox too', 'lib/engine/hands.ts', ["return CATEGORIES.has(item.getAttribute('title') ?? '') ? null : 'away';", "return 'away';"]],
  // Gmail does what no command of ours stands for, to conversations chosen in our list (act/gmails.ts).
  ['conversations that are no rows of the page Gmail has on show are left out, and nobody is told', 'lib/engine/act/gmails.ts', ['    if (left) this.say(wordsFor(d.act, left));\n', '']],
  ["Gmail's button is pressed with other rows ticked too", 'lib/engine/act/gmails.ts', ['    const right = this.ticks.exactly(w.view, rows) && stand;\n', "    const right = rows.every((r) => r.el.classList.contains('x7')) || (this.ticks.exactly(w.view, rows) && stand);\n"]],
  ["it is asked for while Gmail's notice for a change of ours is still to come: that one's Undo is taken for its", 'lib/engine/gmailPort.ts', ['this.gmails.turn(w, (!job || job !== this.begun) && !this.answers.unheard())', 'this.gmails.turn(w, !job || job !== this.begun)']],
  ["Gmail's menu stays where Gmail puts it, and not where the user pressed", 'lib/engine/act/gmails.ts', ['      this.place(d.menu, d.at);\n', '']],
  ["Gmail's menu is seen where Gmail puts it, before it stands where the user pressed", 'lib/engine/act/gmails.ts', ["    if (!d.over) this.env.doc.documentElement.setAttribute(PLACING, '');\n", '']],
  ["Gmail's menu runs out of the window where there is no room under the place that was pressed", 'lib/engine/act/gmails.ts', ['    const top = under + m.height > view.innerHeight - GAP && a.top - GAP - m.height >= GAP ? a.top - GAP - m.height : under;\n', '    const top = under;\n']],
  ["the ticks are taken off while Gmail's menu for them is still open", 'lib/engine/act/gmails.ts', ['    return this.doing?.begun ? this.doing : null;\n', '    return this.doing?.begun && !this.doing.menu ? this.doing : null;\n']],
  ["a change of ours to other rows is told Gmail while the rows for its own menu are being ticked", 'lib/engine/gmailPort.ts', ['    if (this.gmails.turn(w, (!job || job !== this.begun) && !this.answers.unheard())) return this.meanwhile(w);\n', '    this.gmails.turn(w, (!job || job !== this.begun) && !this.answers.unheard());\n']],
  ["mail that is to be muted is not muted: Gmail's menu stays open", 'lib/engine/act/gmails.ts', ['      pick(item);\n', '']],
  // What the user presses in Gmail right before a change of ours, or twice (hands.ts, answers.ts).
  ["a change of ours is told Gmail while the Undo for what the user has just pressed is still to come: that Undo is taken for ours", 'lib/engine/answers.ts', ['    return this.waiting().length > 0 || this.begun();', '    return this.waiting().length > 0;']],
  ["a key of Gmail's that did nothing counts as done once a change of ours takes that mail out of the inbox: z is about the key", 'lib/engine/answers.ts', ['    this.ended();\n', '']],
  ["the reader's Archive pressed twice is two changes: z finds no Undo for the second", 'lib/engine/hands.ts', ['    if (this.parts.answers.isParting()) return void (this.did && (this.did.again = true));\n', '']],
  ["the second Undo Gmail gives for the reader's Archive, pressed twice, is taken for another change", 'lib/engine/hands.ts', ['    if (!d && did?.again && did.at >= from) {', '    if (!d && did?.again && !did) {']],
  ["what is seen a moment after the user pressed it counts as made then: z takes it for newer than a change of ours in between", 'lib/engine/answers.ts', ['...(stamp === undefined ? {} : { stamp }) });', '});']],
  ["z right behind one of Gmail's keys is about an older change of ours: nothing has shown yet of what the user pressed", 'lib/engine/gmailPort.ts', ['this.byHand.admit()) this.settle();', 'false) this.settle();']],
  ["Gmail leaving an email it has up for a label of ours counts as its word on the label, also where the user pressed Archive there", 'lib/engine/act/byId.ts', ['    if (trip.left && change.parts) answers.took(told);\n', '    if (trip.left) answers.took(told);\n']],
  // ---- found by random use of the whole ----
  ['the first page of several, empty for a moment as all of its rows were archived, is taken for an empty inbox', 'lib/engine/inbox.ts', ['const whole = !this.emptied && this.whole(view, rows);', 'const whole = this.whole(view, rows);']],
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
  ["an Undo of Gmail's that nobody knows the change of brings mail of another tab back, and our list does not hear of it", 'lib/engine/hands.ts', ['    if (undoLink(loop.env.doc)?.contains(at)) this.parts.unknown();\n', '']],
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
];

mutate(
  MUTANTS,
  [
    ['lib/engine', {}],
    ['lib/fakepage', { TIDINGS_PAGE_SEEDS: SEEDS }],
  ],
  !!process.env.TIDINGS_BOTH,
);
