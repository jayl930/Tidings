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
    ['    if (!at.has(r.id)) (i < last ? gone : lost).push(r.id);', '    if (!at.has(r.id)) gone.push(r.id);'],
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
    ['    if (this.late) this.answerOpen(w, true);\n  }\n\n  // ---- changing mail ----', '    this.answerOpen(w, true);\n  }\n\n  // ---- changing mail ----'],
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
    ['    this.home.stamp = stamp;\n    this.broken = this.blocked = false;', '    this.broken = this.blocked = false;'],
    ["    this.say({ type: 'rows', list: INBOX, stamp, rows: facts(this.home.rows), complete: this.home.whole, asked: false });", "    this.say({ type: 'rows', list: INBOX, stamp: this.home.stamp, rows: facts(this.home.rows), complete: this.home.whole, asked: false });"],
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
    ['      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.out.length || this.told.length', '      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.told.length'],
  ],
  [
    'what was left to say when the engine was stopped is said when it is started again',
    'lib/engine/gmailPort.ts',
    ['    this.job = null;\n    this.out.length = 0;', '    this.job = null;'],
  ],
  [
    'a read that waits for the user to come back to the inbox looks at Gmail ten times a second for as long as that takes',
    'lib/engine/gmailPort.ts',
    [
      '      // Gmail shows something else, and is left there: the read goes on when the inbox is back.\n      if (this.late || !this.timer) this.limit(START_MS);\n      this.asleep = true;\n',
      '      // Gmail shows something else, and is left there: the read goes on when the inbox is back.\n      if (this.late || !this.timer) this.limit(START_MS);\n',
    ],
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
    'lib/engine/gmailPort.ts',
    [
      '      // Gmail shows something else, and is left there: it is told when the inbox is back.\n      if (this.late || !this.timer) this.limit(START_MS);\n      this.asleep = true;\n',
      '      // Gmail shows something else, and is left there: it is told when the inbox is back.\n      if (this.late || !this.timer) this.limit(START_MS);\n',
    ],
  ],
  [
    "several conversations are told Gmail with the button of the first one's row",
    'lib/engine/gmailPort.ts',
    ['    const several = job.ids.length > 1;', '    const several = false;'],
  ],
  [
    "a change to a row is made to whichever email is up in Gmail's reader",
    'lib/engine/gmailPort.ts',
    ['      if (several || w.id !== id) {\n        // An email is still up', '      if (false) {\n        // An email is still up'],
  ],
  [
    "Gmail's reader being left for its list, for a change to a row, is not said",
    'lib/engine/gmailPort.ts',
    ["      this.want = true;\n      this.say({ type: 'opened', id: null, asked: false });\n    }\n    if (several)", '      this.want = true;\n    }\n    if (several)'],
  ],
  [
    "the row's Delete button is taken for its Archive",
    'lib/engine/dom.ts',
    ["{ archive: 'brq', read: 'brr', unread: 'SHFPQe' }", "{ archive: 'bru', read: 'brr', unread: 'SHFPQe' }"],
  ],
  [
    "the row's buttons for read and unread are taken for each other",
    'lib/engine/dom.ts',
    ["{ archive: 'brq', read: 'brr', unread: 'SHFPQe' }", "{ archive: 'brq', read: 'SHFPQe', unread: 'brr' }"],
  ],
  [
    "the reader's Delete is taken for its Archive",
    'lib/engine/dom.ts',
    ["{ archive: '7', unread: '2' }", "{ archive: '10', unread: '2' }"],
  ],
  [
    "the buttons on Gmail's rows are pressed like its toolbar's, which they do not take",
    'lib/engine/gmailPort.ts',
    ['    tap(b);\n', '    press(b);\n'],
  ],
  [
    "the buttons of the reader's toolbar are clicked, which they do not take",
    'lib/engine/gmailPort.ts',
    ['      press(b);\n      const row = this.home?.rows.find((r) => r.id === id);', '      tap(b);\n      const row = this.home?.rows.find((r) => r.id === id);'],
  ],
  [
    "Gmail's Undo is pressed like a toolbar button, which it does not take",
    'lib/engine/gmailPort.ts',
    ['    tap(o.link);', '    press(o.link);'],
  ],
  [
    'a change Gmail never showed is waited for without end',
    'lib/engine/gmailPort.ts',
    ["      if (!t.said) this.say({ type: 'silent', cmd });\n", ''],
  ],
  [
    'a change Gmail did show is told as unanswered all the same when its time is up',
    'lib/engine/gmailPort.ts',
    ["      if (!t.said) this.say({ type: 'silent', cmd });", "      this.say({ type: 'silent', cmd });"],
  ],
  [
    "Gmail's notice is not looked for: nothing tells when it comes",
    'lib/engine/gmailPort.ts',
    [' || this.told.length || this.parting || (this.want && this.offer)', ' || this.parting || (this.want && this.offer)'],
  ],
  [
    'a row that left the end of its page counts as taken out for the change that was told, though mail coming in may have pushed it off',
    'lib/engine/gmailPort.ts',
    ['    this.witness(news, gone);\n    if (d.changed', '    this.witness(news, [...gone, ...d.lost]);\n    if (d.changed'],
  ],
  [
    "rows that left the end of a page are told as taken out of the inbox whenever Gmail's count has stood, also on a page of several",
    'lib/engine/gmailPort.ts',
    ['    const gone = this.left(view, rows, whole, d);', '    const gone = this.left(view, rows, true, d);'],
  ],
  [
    "rows that left the end of a page that looks like the whole inbox are told as taken out at once: Gmail's count may not have caught up with its rows",
    'lib/engine/gmailPort.ts',
    ['    if (!this.stood.due) return d.gone;\n', ''],
  ],
  [
    'rows that left the end of the page are never told as taken out, also when the page holds the whole inbox',
    'lib/engine/gmailPort.ts',
    ['    const gone = [...new Set([...d.gone, ...this.unsure])];', '    const gone = d.gone;'],
  ],
  [
    'a row that still stands as it stood when Gmail was told to take its conversation out is told as news when it changes',
    'lib/engine/gmailPort.ts',
    ['    const news = d.news.filter((r) => !this.behind.has(r.id));', '    const news = d.news;'],
  ],
  [
    "a row Gmail was told to take out with its own button is believed as before",
    'lib/engine/gmailPort.ts',
    ["    tap(b);\n    if (job.op.type === 'archive') this.behind.set(id, row.el);", '    tap(b);'],
  ],
  [
    "the row of the email archived in Gmail's reader is believed as before",
    'lib/engine/gmailPort.ts',
    ["      if (row && job.op.type === 'archive') this.behind.set(id, row.el);\n", ''],
  ],
  [
    'a row Gmail drew anew for a conversation it was told to take out is not believed either',
    'lib/engine/gmailPort.ts',
    ['    for (const [id, el] of this.behind) if (here.get(id) !== el) this.behind.delete(id);\n', ''],
  ],
  [
    'a row Gmail did not take out is not believed again once the engine has loaded the list afresh',
    'lib/engine/gmailPort.ts',
    ['    // Loaded afresh: every row is as Gmail has it.\n    this.behind.clear();\n', ''],
  ],
  [
    'a row Gmail did not take out is not believed again once the inbox was read afresh',
    'lib/engine/gmailPort.ts',
    ['          this.broken = this.blocked = false;\n          this.behind.clear();', '          this.broken = this.blocked = false;'],
  ],
  [
    'a change is told while an earlier one still waits for its notice: whose the Undo is that comes then, there is no telling',
    'lib/engine/gmailPort.ts',
    ['    if (this.unheard()) return this.track(w);\n', ''],
  ],
  [
    'a change waits for an earlier notice that will never come: the earlier change still counts as told once its time is up',
    'lib/engine/gmailPort.ts',
    ["      this.told = this.told.filter((x) => x !== t);\n      if (!t.said) this.say({ type: 'silent', cmd });", "      if (!t.said) this.say({ type: 'silent', cmd });"],
  ],
  [
    "a change waits for the earlier one's notice only where it is made to a row, not with the reader's toolbar",
    'lib/engine/gmailPort.ts',
    ['    if (this.unheard()) return this.track(w);', "    if (this.unheard() && w.at !== 'reader') return this.track(w);"],
  ],
  [
    "while a change waits for its turn, nothing is told of where the user takes Gmail: an email left with Gmail's own Back stays up on our screen",
    'lib/engine/gmailPort.ts',
    ['    if (this.unheard()) return this.track(w);', '    if (this.unheard()) return;'],
  ],
  [
    'a change waits for a notice with an Undo after an Undo was pressed too, though none can come',
    'lib/engine/gmailPort.ts',
    ['    if (this.unheard()) return this.track(w);', '    if (this.told.length) return this.track(w);'],
  ],
  [
    "an Undo that comes on offer is taken for the one of an Undo that was pressed, not for the change that waits for it",
    'lib/engine/gmailPort.ts',
    ['    return this.told.find((t) => !t.undone);', '    return this.told[0];'],
  ],
  [
    "Gmail's Undo that was on offer is still pressed after Gmail was told something else",
    'lib/engine/gmailPort.ts',
    ['    this.offer = null;\n    // A conversation Gmail is told to bring back', '    // A conversation Gmail is told to bring back'],
  ],
  [
    "Gmail's Undo is pressed after its notice has gone",
    'lib/engine/gmailPort.ts',
    ['    if (this.offer && this.offer.link !== link) this.offer = null;\n', ''],
  ],
  [
    "Gmail's Undo is pressed for another command than the one its offer came for",
    'lib/engine/gmailPort.ts',
    ['    if (!o || o.cmd !== job.of) {', '    if (!o) {'],
  ],
  [
    "Gmail's Undo asked for before its notice is up is refused at once: z pressed within a moment of the change never gets Gmail's Undo",
    'lib/engine/gmailPort.ts',
    ['      if (this.unheard()?.cmd === job.of) return this.track(w);\n', ''],
  ],
  [
    "Gmail's Undo is waited for although no notice can come for that change any more",
    'lib/engine/gmailPort.ts',
    ['      if (this.unheard()?.cmd === job.of) return this.track(w);', '      if (this.told.length || !this.offer) return this.track(w);'],
  ],
  [
    "while Gmail's Undo is waited for, nothing is told of where the user takes Gmail: an email left with Gmail's own Back stays up on our screen",
    'lib/engine/gmailPort.ts',
    ['      if (this.unheard()?.cmd === job.of) return this.track(w);', '      if (this.unheard()?.cmd === job.of) return;'],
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
    'lib/engine/gmailPort.ts',
    ['    const plain = !link && !!notice(this.env.doc);', '    const plain = !link;'],
  ],
  [
    "a conversation brought back with Gmail's Undo is told as gone when its row is missing from a list that is behind",
    'lib/engine/gmailPort.ts',
    ["    if (op.type === 'inbox') for (const id of t.ids) this.unsure.delete(id);\n", ''],
  ],
  [
    "the engine's own Refresh is pressed while Gmail has yet to answer a change: its notice, and its Undo, never come",
    'lib/engine/gmailPort.ts',
    ['    if (this.told.length || this.offer) return;', '    if (this.offer) return;'],
  ],
  [
    "the engine's own Refresh is pressed while Gmail's Undo is on offer: the offer is gone",
    'lib/engine/gmailPort.ts',
    ['    if (this.told.length || this.offer) return;', '    if (this.told.length) return;'],
  ],
  [
    'Gmail is not waited for to leave its reader after a change to the email in it: that it left is taken for the user ending the reading',
    'lib/engine/gmailPort.ts',
    ['    if (!left && !p.late) return true;', '    if (!left && !p.late) return false;'],
  ],
  [
    'Gmail is waited for to leave its reader without end',
    'lib/engine/gmailPort.ts',
    ['        p.late = true;\n', ''],
  ],
  [
    "Gmail's reader being left for somewhere else altogether is taken for Gmail showing that it took the press",
    'lib/engine/gmailPort.ts',
    ["    if (w.at !== 'away' && !p.told.said && this.told.includes(p.told)) {", '    if (!p.told.said && this.told.includes(p.told)) {'],
  ],
  [
    "Gmail leaving its reader by itself is not taken for the change having been made: with no notice and no row to tell, it goes unanswered",
    'lib/engine/gmailPort.ts',
    ["      p.told.said = true;\n      this.say({ type: 'acked', cmd: p.told.cmd, undo: false });\n", ''],
  ],
  [
    'marking the email in the reader unread is not known to make Gmail leave it',
    'lib/engine/gmailPort.ts',
    [" || (op.type === 'read' && !op.on);", ';'],
  ],
  [
    'the rows of mail that left the inbox are let go at the next whole read: one that is brought back has no row to show',
    'lib/engine/gmailPort.ts',
    ['        if (this.attic.size <= KEPT_LEFT) break;\n', ''],
  ],
  [
    'the rows of mail that left the inbox are kept for good',
    'lib/engine/gmailPort.ts',
    ['        if (this.attic.size <= KEPT_LEFT) break;', '        break;'],
  ],
  // ---- changing several conversations at once ----
  [
    'several conversations are changed though one of them is not a row of the page: the others alone',
    'lib/engine/gmailPort.ts',
    ['    if (rows.length !== wanted.size || rows.some(', '    if (rows.some('],
    ['    const right = now.length === wanted.size && now.every(', '    const right = now.every('],
  ],
  [
    'several conversations are marked though one of the rows says so already: Gmail\'s Undo would then change that one too',
    'lib/engine/gmailPort.ts',
    [' || rows.some((r) => !rowButton(r.el, button))) return', ') return'],
  ],
  [
    'rows that were ticked before are changed along with the ones asked for',
    'lib/engine/gmailPort.ts',
    ['    for (const el of strays(mine)) this.untick(el);\n', ''],
    [' && !strays(new Set(now.map((r) => r.el))).length;', ';'],
  ],
  [
    'the button is pressed with a stray tick still standing: Gmail did not take the click on it',
    'lib/engine/gmailPort.ts',
    [' && !strays(new Set(now.map((r) => r.el))).length;', ';'],
  ],
  [
    'the button is pressed without a look at whether every row asked for is ticked',
    'lib/engine/gmailPort.ts',
    [' && now.every((r) => isTicked(r.el)) && !strays', ' && !strays'],
  ],
  [
    'ticks that cannot be made right are tried without end',
    'lib/engine/gmailPort.ts',
    ["      if (this.late) this.over({ type: 'refused', cmd: job.cmd });\n      return;\n    }\n    press(b);", '      return;\n    }\n    press(b);'],
  ],
  [
    "the list's toolbar button is clicked, which it does not take",
    'lib/engine/gmailPort.ts',
    ["    press(b);\n    if (job.op.type === 'archive') for", "    tap(b);\n    if (job.op.type === 'archive') for"],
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
    "lib/engine/gmailPort.ts",
    ["    if (w.at === 'reader') {\n      if (several", "    if (w.at === 'reader' && several && this.home) return this.actingOnSeveral(job, this.home.view, button);\n    if (w.at === 'reader') {\n      if (several"],
  ],
  [
    "the button of a row is pressed in the list Gmail keeps while its reader is up with another email",
    "lib/engine/gmailPort.ts",
    ["      if (several || w.id !== id) {\n", "      const kept = several || w.id === id ? undefined : this.home?.rows.find((r) => r.id === id);\n      const over = kept && rowButton(kept.el, button);\n      if (over) return tap(over), void this.tell(job.cmd, job.op, job.ids, false);\n      if (several || w.id !== id) {\n"],
  ],
  [
    "the list's toolbar buttons for read and unread are taken for each other",
    'lib/engine/dom.ts',
    ["{ archive: '7', read: '1', unread: '2' }", "{ archive: '7', read: '2', unread: '1' }"],
  ],
  [
    'rows Gmail was told to take out all at once are believed as before',
    'lib/engine/gmailPort.ts',
    ["    if (job.op.type === 'archive') for (const r of now) this.behind.set(r.id, r.el);\n", ''],
  ],
  [
    'a change to several counts as made as soon as Gmail has shown it of one of them',
    'lib/engine/gmailPort.ts',
    ['!(t.ids.every((id) => t.seen.has(id))', '!(t.ids.some((id) => t.seen.has(id))'],
  ],
  [
    "the ticks are left in Gmail's list after the change",
    'lib/engine/gmailPort.ts',
    ['    this.tidy(w);\n', ''],
  ],
  [
    'the ticks are taken off before Gmail has shown that it made the change',
    'lib/engine/gmailPort.ts',
    ['(job?.ticking || this.ticked())) return;', 'job?.ticking) return;'],
  ],
  [
    'the ticks stand while the list is being left: the user finds them there',
    'lib/engine/gmailPort.ts',
    ["    if (w.at === 'list' && (job?.ticking || this.ticked())) return;", '    if (job?.ticking || this.ticked()) return;'],
  ],
  [
    "a row Gmail's Undo brings back ticked stays ticked",
    'lib/engine/gmailPort.ts',
    ['      else if (!this.behind.has(r.id) && !this.told.some((t) => t.ids.includes(r.id))) this.owed.delete(r.id);', '      else this.owed.delete(r.id);'],
    ['    if (o.ids.length > 1) for (const id of o.ids) this.owed.add(id);\n', '    for (const id of o.ids) this.owed.delete(id);\n'],
  ],
  [
    'the inbox is read while the ticks of a change still stand: there is no Refresh, and Gmail counts as broken',
    'lib/engine/gmailPort.ts',
    ["    if (w.at === 'list' && this.owed.size && !this.late", "    if (false && !this.late"],
  ],
  [
    'the ticks are left standing when the engine is stopped',
    'lib/engine/gmailPort.ts',
    ['if (this.owed.has(r.id)) this.untick(r.el);\n    }', 'if (this.owed.has(r.id)) continue;\n    }'],
  ],
  [
    'a tick Gmail does not take off is clicked for ever',
    'lib/engine/gmailPort.ts',
    ['(this.unticks > 0 && this.unticks < UNTICK_LOOKS);', 'this.unticks > 0;'],
  ],
  [
    'a change to several does not wait for its turn: rows are ticked, and the button pressed, while the notice of the change before is still to come',
    'lib/engine/gmailPort.ts',
    ['    if (this.unheard()) return this.track(w);', '    if (this.unheard() && job.ids.length === 1) return this.track(w);'],
  ],
  [
    'the change after one to several does not wait for the notice of that one',
    'lib/engine/gmailPort.ts',
    ['    return this.told.find((t) => !t.undone);', '    return this.told.find((t) => !t.undone && t.ids.length === 1);'],
  ],
  [
    'the ticks of a change stay on for as long as the next one waits for its turn',
    'lib/engine/gmailPort.ts',
    ['(job?.ticking || this.ticked())) return;', '(job || this.ticked())) return;'],
  ],
  [
    "a row's own button is pressed while ticks of the change before still stand: those rows may go along",
    'lib/engine/gmailPort.ts',
    ['    if (this.standing(w.view)) {', '    if (false) {'],
  ],
  [
    'a change to one row waits without end for ticks Gmail does not take off',
    'lib/engine/gmailPort.ts',
    ['      if (this.unticks >= UNTICK_LOOKS) refuse();\n', ''],
  ],
  [
    "Gmail's answer to an Undo is taken for the answer to an earlier one as well, whose press it did not take",
    'lib/engine/gmailPort.ts',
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
    ['    this.hideNotice();\n    this.stood?.stop();', '    this.ownNotice = false;\n    this.stood?.stop();'],
  ],
  [
    "mail that z brought back while an email was up is told as gone when the email is closed, where the list was not seen without it before",
    'lib/engine/gmailPort.ts',
    ['        this.returning.add(id);\n', ''],
  ],
  [
    "the same for the last row of the page: a moment later it counts as gone, the page holding the whole inbox without it",
    'lib/engine/gmailPort.ts',
    ['lost: d.lost.filter(missed)', 'lost: d.lost'],
  ],
  [
    "mail that z brought back and Gmail's list showed again is not told as gone when it is archived elsewhere",
    'lib/engine/gmailPort.ts',
    ['    for (const r of news) this.returning.delete(r.id);\n', ''],
  ],
  [
    "mail that was archived, brought back with its row never gone, and archived again is not told as gone",
    'lib/engine/gmailPort.ts',
    ['      this.returning.delete(r.id);\n', ''],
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
