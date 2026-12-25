/**
 * Do the tests bite? This breaks the core on purpose, one way at a time,
 * runs the core's tests and the random test against each breakage, and
 * says which ones went unnoticed. Every way listed here is a bug the old
 * structure had, or one the random test found in this one.
 *
 *   node lib/sim/mutants.mjs          all of them (a few minutes)
 *   node lib/sim/mutants.mjs 3 12     only numbers 3 and 12
 *
 * A breakage is a piece of text swapped for another, so one that no longer
 * applies after the code changed counts as a failure: fix its text here.
 * The files are put back as they were, also when the run is stopped
 * (mutate.mjs). The engine has a list of its own: lib/fakepage/mutants.mjs.
 */
import { mutate } from './mutate.mjs';

const SEEDS = process.env.TIDINGS_SEEDS ?? '150';

/** [what goes wrong, file, [text, its replacement]...] */
const MUTANTS = [
  [
    'Gmail is told about the row under the cursor at that moment, not the one under the key when it was pressed',
    'lib/core/runner.ts',
    ['else this.port.act(c.id, c.op, ids, mail.tick());', 'else this.port.act(c.id, c.op, this.core.view.cursor ? [this.core.view.cursor] : ids, mail.tick());'],
  ],
  [
    'a row read before Gmail was told judges the change (old news)',
    'lib/core/mail.ts',
    ['const judged = r.changes.filter((c) => c.at !== null && c.at < stamp && can(c));', 'const judged = r.changes.filter((c) => c.at !== null && can(c));'],
  ],
  [
    'no word from Gmail is taken as done',
    'lib/core/runner.ts',
    [
      "        this.fresh = true;\n        return this.core.update(() => cs.check(c));",
      '        return this.core.update(() => cs.acked(c, false));',
    ],
  ],
  ['two requests are with Gmail at once', 'lib/core/runner.ts', ['    if (this.busy) return;\n    // Gmail shows the email being read', '    // Gmail shows the email being read']],
  [
    'the inbox is loaded under the open email',
    'lib/core/runner.ts',
    ['if (!reading && this.verify) return this.read(INBOX);', 'if (this.verify) return this.read(INBOX);'],
  ],
  [
    'mail that is not at hand is acted on while an email is open',
    'lib/core/runner.ts',
    ['const other = reading ? undefined : commands.next(', 'const other = commands.next('],
  ],
  ['the cursor jumps to the top when its row leaves', 'lib/core/view.ts', ['    v.cursor = next ?? null;', '    v.cursor = after[0] ?? null;']],
  [
    'a list just loaded is taken to be as old as its request: news that came in meanwhile hides it',
    'lib/core/mail.ts',
    ['const asOf = loaded ? this.tick() : stamp;', 'const asOf = stamp;'],
  ],
  [
    'a list that has stood for a while is taken to be as new as one just loaded',
    'lib/core/mail.ts',
    ['const asOf = loaded ? this.tick() : stamp;', 'const asOf = this.tick();'],
  ],
  [
    'one page of the inbox without the mail is taken as proof that it left',
    'lib/core/mail.ts',
    ['if (list === INBOX && complete) for (const [id, r] of this.recs)', 'if (list === INBOX) for (const [id, r] of this.recs)'],
  ],
  ['what is older than the last look at a conversation is taken in all the same', 'lib/core/mail.ts', ['    if (asOf < r.seenAt) return; // older than what we have\n', '']],
  ['the inbox without the mail is taken as proof of a delete', 'lib/core/ops.ts', ['return seen.inbox ? false : (seen.trash ?? null);', 'return !seen.inbox;']],
  [
    "Gmail's Undo is pressed for an action that was not its last",
    'lib/core/runner.ts',
    [
      'return !!of && commands.lastTold === of.id && !this.byId.has(c.id) && sameIds(ids, of.asked);',
      'return !!of && !this.byId.has(c.id);',
    ],
  ],
  [
    "Gmail's Undo is pressed though it would bring back more than was asked",
    'lib/core/runner.ts',
    [
      'return !!of && commands.lastTold === of.id && !this.byId.has(c.id) && sameIds(ids, of.asked);',
      'return !!of && commands.lastTold === of.id && !this.byId.has(c.id);',
    ],
  ],
  [
    'two changes to one conversation are with Gmail at once',
    'lib/core/commands.ts',
    ['      for (const x of part ? c.ids : same) held.add(x);\n', ''],
  ],
  [
    'a command tried again goes on top of the changes made after it',
    'lib/core/mail.ts',
    ['      r.changes.splice(i < 0 ? r.changes.length : i, 0, { cmd, op, at: null });', '      r.changes.push({ cmd, op, at: null });'],
  ],
  ['a command is given up after the first try', 'lib/core/commands.ts', ['export const MAX_TRIES = 2;', 'export const MAX_TRIES = 1;']],
  [
    'z drops a command Gmail was already told',
    'lib/core/commands.ts',
    ["      if (c.state === 'queued') {\n        c.state = 'cancelled';", "      if (c.state === 'queued' || c.state === 'sent') {\n        c.state = 'cancelled';"],
  ],
  [
    'the email Gmail shows is not checked against the one being read',
    'lib/core/runner.ts',
    ['    const reading = up !== null && this.shows === up;', '    const reading = up !== null && this.shows !== null;'],
  ],
  [
    "an email is opened and the ticks stay: the next key is about other rows than the email",
    "lib/core/core.ts",
    ["      this.view.open = id;\n      this.view.guest = null;\n      this.view.picked = [];\n", "      this.view.open = id;\n      this.view.guest = null;\n"],
  ],
  [
    "a click on a row with an email up opens that one and the ticks stay",
    "lib/core/core.ts",
    ["      this.view.open = id;\n      this.view.picked = [];\n    });\n  }\n\n  /** A row's tick", "      this.view.open = id;\n    });\n  }\n\n  /** A row's tick"],
  ],
  [
    "going on to the next email takes the ticks off",
    "lib/core/core.ts",
    ["      if (v.open !== null) v.open = v.cursor;\n", "      if (v.open !== null) Object.assign(v, { open: v.cursor, picked: [] });\n"],
  ],
  ['ticks stay on rows that left the list', 'lib/core/view.ts', ['  if (v.picked.some((id) => !here.has(id))) v.picked = v.picked.filter((id) => here.has(id));', '']],
  [
    "Gmail's Back button is not taken as the end of reading: the email opens again",
    'lib/core/runner.ts',
    ['      this.shows = null;\n      return this.core.close();', '      this.shows = null;\n      return this.core.update(() => {});'],
  ],
  [
    'Gmail leaving its reader by itself is taken as the end of reading',
    'lib/core/runner.ts',
    ['return failed ? this.core.close() : this.core.update(() => {});', 'return failed || (ev.id === null && !ev.asked) ? this.core.close() : this.core.update(() => {});'],
  ],
  ['the inbox is not read again when Gmail says it changed', 'lib/core/runner.ts', ["if (ev.type === 'stale') return this.refresh();", "if (ev.type === 'stale') return;"]],
  [
    'rows Gmail took off its page are not taken as gone',
    'lib/core/runner.ts',
    ["if (ev.type === 'gone') return this.core.left(ev.ids);", "if (ev.type === 'gone') return;"],
  ],
  [
    'the email Gmail shows is not taken as read',
    'lib/core/runner.ts',
    ["        this.core.mail.byGmail(ev.id, { type: 'read', on: true });\n", ''],
  ],
  [
    'a change is not told because Gmail was expected to make it by itself',
    'lib/core/commands.ts',
    ['(!isNoop(c.op, f) || this.mail.unsure(id, c.op) || ', '(!isNoop(c.op, f) || '],
  ],
  [
    'what Gmail does by itself goes on top of changes it has yet to be told',
    'lib/core/mail.ts',
    ['r.changes.splice(told.length, 0, { cmd: 0, op, at: this.tick() });', 'r.changes.push({ cmd: 0, op, at: this.tick() });'],
  ],
  [
    'the email being read stays open when it is marked unread',
    'lib/core/core.ts',
    ["      if (op.type === 'read' && !op.on) v.open = null;\n      // (On Home and in \"View all\" an archived row stays: the list is back with the cursor on it, as in the structure in use.)\n      else if (then", '      if (then'],
  ],
  [
    'the email being read closes when another one is marked unread by its tick',
    'lib/core/core.ts',
    ['      if (v.open === null || !c.ids.includes(v.open)) return c;\n', '      if (v.open === null) return c;\n'],
  ],
  [
    'the next email comes up after the one being read was archived, although the list was asked for',
    'lib/core/core.ts',
    ["      else if (then === 'list' && (((v.key === HOME || allOf(v.key) !== null) && op.type === 'archive') || !this.rows().includes(v.open))) v.open = null;\n", ''],
  ],
  [
    'the reading is over after any change to the email being read when the list was asked for, also one that leaves it in the list (a star)',
    'lib/core/core.ts',
    ["then === 'list' && (((v.key === HOME || allOf(v.key) !== null) && op.type === 'archive') || !this.rows().includes(v.open))", "then === 'list'"],
  ],
  [
    'the reading is over after the email being read was archived, although the next one was asked for',
    'lib/core/core.ts',
    ["then === 'list' && (((v.key === HOME || allOf(v.key) !== null) && op.type === 'archive') || !this.rows().includes(v.open))", "(((v.key === HOME || allOf(v.key) !== null) && op.type === 'archive') || !this.rows().includes(v.open))"],
  ],
  [
    'mail looked up by id and not found counts as proof',
    'lib/core/commands.ts',
    [
      'due(c).every((id) => looked.includes(id)))) this.retry(c);',
      "due(c).every((id) => looked.includes(id)))) c.state = 'done';",
    ],
  ],
  // ---- the panel's entries, the zone of the keys, the next bundle ----
  [
    "the bundle on screen has nothing left and stays on screen, empty",
    "lib/core/core.ts",
    ['if (key !== INBOX && key !== HOME && allOf(key) === null && this.view.key === key && before.length && !rows.length) {', "if (false) {"],
  ],
  [
    "an emptied bundle sends the screen to the whole inbox, not on to the next bundle",
    "lib/core/core.ts",
    ["this.goesOn() ? nextOf(this.order, key, this.bundles()) : key", "this.goesOn() ? INBOX : key"],
  ],
  [
    "a bundle shown with nothing in it from the start is left for another one",
    "lib/core/core.ts",
    ["this.view.key === key && before.length && !rows.length", "this.view.key === key && !rows.length"],
  ],
  [
    "a step of several places in the panel goes one place only",
    "lib/core/core.ts",
    ['(key === INBOX ? i : Math.max(i, 0)) + by))]!;', '(key === INBOX ? i : Math.max(i, 0)) + Math.sign(by)))]!;'],
  ],
  [
    "a step from a screen the panel does not list counts from before its first entry",
    "lib/core/core.ts",
    ['(key === INBOX ? i : Math.max(i, 0)) + by))]!;', "i + by))]!;"],
  ],
  [
    "the keys go to the panel and the email being read stays up",
    "lib/core/core.ts",
    ["      if (to === 'panel') this.view.open = this.view.guest = null;\n", ""],
  ],
  [
    "moving the cursor leaves the keys with the panel",
    "lib/core/core.ts",
    ["      const v = this.view;\n      v.zone = 'list';\n      if (!rows.length) return;", "      const v = this.view;\n      if (!rows.length) return;"],
  ],
  [
    "an email is opened with the keys left in the panel",
    "lib/core/core.ts",
    ["      this.view.zone = 'list';\n      this.view.cursor = id;\n      this.view.open = id;", "      this.view.cursor = id;\n      this.view.open = id;"],
  ],
  [
    "a click on a bundle leaves the keys where they were",
    "lib/core/core.ts",
    ["{ key, cursor: null, picked: [], open: null, guest: null, zone }", "{ key, cursor: null, picked: [], open: null, guest: null }"],
  ],
  [
    "the bundles move about in the panel as their counts change",
    "lib/core/core.ts",
    ['keepOrder(this.held, bundlesOf(all(this.rows(INBOX)), this.settings()))', 'keepOrder(null, bundlesOf(all(this.rows(INBOX)), this.settings()))'],
  ],
  [
    "the panel's order is held from the first list that comes in, asked for or not",
    "lib/core/core.ts",
    ['if (list !== INBOX || !asked || (', 'if (list !== INBOX || ('],
  ],
  [
    "the panel has the counts of before the last change",
    "lib/core/core.ts",
    ["    const out = fn();\n    this.listed = null;", "    const out = fn();"],
  ],
  [
    "at the bottom of the panel an emptied bundle sends the screen to the top one, not to the one just above",
    "lib/core/panel.ts",
    ["...order.slice(0, Math.max(i, 0)).reverse()]", "...order.slice(0, Math.max(i, 0))]"],
  ],
  [
    "the screen goes on to a bundle that has nothing left itself",
    "lib/core/panel.ts",
    ["if (b && b.kind !== 'home' && !b.done && b.total > 0) return k;", "if (b && b.kind !== 'home') return k;"],
  ],
  [
    "the panel's first entry counts only what is unread",
    "lib/core/panel.ts",
    ["name: 'Inbox', total: rows.length,", "name: 'Inbox', total: rows.filter((r) => r.unread).length,"],
  ],
  // ---- a change Gmail may have made without our knowing ----
  [
    'a change Gmail was told of is forgotten when its command is off with no look at the conversation: what takes it back is called done without Gmail',
    'lib/core/mail.ts',
    ['      r.changes = r.changes.filter((c) => c.cmd !== cmd || c.at !== null);', '      r.changes = r.changes.filter((c) => c.cmd !== cmd);'],
  ],
  [
    'a change Gmail was never told is in doubt all the same when its command is off',
    'lib/core/mail.ts',
    ['      r.changes = r.changes.filter((c) => c.cmd !== cmd || c.at !== null);\n', ''],
  ],
  ['a change Gmail may have made is on screen', 'lib/core/mail.ts', ['    return r && r.changes.filter(stands).reduce(apply, r.seen);', '    return r && r.changes.reduce(apply, r.seen);']],
  [
    'a change Gmail may have made counts as made',
    'lib/core/mail.ts',
    ['    return r && r.changes.filter(stands).reduce((f, c) => (c.at === null', '    return r && r.changes.reduce((f, c) => (c.at === null'],
  ],
  [
    'an email Gmail opens stays unread on screen where Gmail may have marked it read before',
    'lib/core/mail.ts',
    ['    const now = told.filter(stands).reduce(apply, r.seen);', '    const now = told.reduce(apply, r.seen);'],
  ],
  [
    'z on a command that waits for another try tells Gmail nothing where Gmail may have made the change the first time',
    'lib/core/commands.ts',
    ['      return !!f && (!isNoop(op, f) || (undoes !== undefined && this.mail.doubted(id, op)));', '      return !!f && !isNoop(op, f);'],
  ],
  [
    'any key is for a conversation Gmail may have changed, also where it changes nothing on screen',
    'lib/core/commands.ts',
    ['(undoes !== undefined && this.mail.doubted(id, op))', 'this.mail.doubted(id, op)'],
  ],
  [
    'z on a change Gmail could not be told is called done, though nobody knows how the mail is in Gmail',
    'lib/core/commands.ts',
    ["    c.state = this.vain(c) ? 'cancelled' : 'done';", "    c.state = 'done';"],
  ],
  [
    'a change Gmail made without a word is given up when its last try is refused, though the inbox read after that shows it made',
    'lib/core/commands.ts',
    ['      if (!this.targets(c).length) this.skip(c);\n      else if (this.unknown', '      if (this.unknown'],
  ],
  [
    'the opposite change behind a command Gmail refused is called done on the strength of what was seen before its key, and Gmail is not told',
    'lib/core/commands.ts',
    [' || !this.mail.vouched(id, c.op, c.given)', ''],
  ],
  [
    'the inbox read in full without a conversation counts as a look at whether it is read',
    'lib/core/mail.ts',
    ['    if (can === any) r.rowAt = asOf;', '    r.rowAt = asOf;'],
  ],
  [
    'the inbox read in full once more without a conversation known to be out does not count as a look at where it is',
    'lib/core/mail.ts',
    ['      r.placeAt = Math.max(r.placeAt, asOf);\n', ''],
  ],
  [
    'z on a change Gmail could not be told puts mail in the inbox that was deleted somewhere else',
    'lib/core/commands.ts',
    ['    if (this.vain(c)) return [];\n', ''],
  ],
  [
    'z on a change that waits for another try, and that Gmail was never told, puts mail in the inbox that was deleted somewhere else',
    'lib/core/commands.ts',
    ['        if (!c.heard) return c;', '        if (c.tries === 0) return c;'],
  ],
  [
    'z on a change Gmail was told once and refused the second time is dropped, though Gmail made the change the first time',
    'lib/core/commands.ts',
    ["return of?.state === 'failed' && !of.heard;", "return of?.state === 'failed' && !of.told;"],
  ],
  // ---- a change to given conversations ----
  [
    'a change to given conversations is made to what is under the keys',
    'lib/core/core.ts',
    ['Command | null => this.commands.add(op, ids)): Command | null {', 'Command | null => this.commands.add(op, targetsOf(this.view, this.rows()))): Command | null {'],
  ],
  [
    'a change to one row takes the ticks off the others',
    'lib/core/core.ts',
    ['      v.picked = v.picked.filter((id) => !ids.includes(id));\n', '      v.picked = [];\n'],
  ],
  [
    'only the ticks of the rows that did change are used up',
    'lib/core/core.ts',
    ['      v.picked = v.picked.filter((id) => !ids.includes(id));\n', '      v.picked = v.picked.filter((id) => !c.ids.includes(id));\n'],
  ],
  [
    'a label taken off is said to take mail out of a bundle that holds it by another label',
    'lib/core/core.ts',
    ['      return !!f && here(f) && !here(applyOp(op, f));\n', "      return !!f && here(f) && op.type === 'label' && !op.on;\n"],
  ],
  [
    'mail that is not in the list on screen is said to leave it',
    'lib/core/core.ts',
    ['      return !!f && here(f) && !here(applyOp(op, f));\n', '      return !!f && !here(applyOp(op, f));\n'],
  ],
  // What is not at hand goes by its id: one conversation at a time, and an email that was asked for before all others.
  [
    'by id Gmail is told about several conversations at once',
    'lib/core/runner.ts',
    ['    if (!opening) return ids.slice(0, 1);\n', '    if (!opening) return ids;\n'],
  ],
  [
    'a change by id to other mail goes before the email that was asked for',
    'lib/core/runner.ts',
    ['    return ids.includes(open) ? [open] : [];\n', '    return ids.slice(0, 1);\n'],
  ],
  [
    'a change by id to the very email that is asked for waits until it is up, where it cannot be made any more',
    'lib/core/runner.ts',
    ['    return ids.includes(open) ? [open] : [];\n', '    return [];\n'],
  ],
  [
    'mail is made unread again between a key and the email it opens',
    'lib/core/runner.ts',
    ['    if (c.mends && opening) return [];\n', ''],
  ],
  [
    'a look that does not come up is not made once more',
    'lib/core/runner.ts',
    ['    if (up || missed >= LOOKS) this.looked.add(id);\n', '    if (up || id) this.looked.add(id);\n'],
  ],
  [
    'mail opened behind our list shows as read until Gmail has answered',
    'lib/core/runner.ts',
    ['    if (commands.owes()) return this.core.update(() => commands.mend());\n    if (this.busy) return;\n', '    if (this.busy) return;\n    if (commands.owes()) return this.core.update(() => commands.mend());\n'],
  ],
  [
    'mail opened behind our list is left read',
    'lib/core/commands.ts',
    ['    if (!was?.unread) return;\n', '    if (was) return;\n'],
  ],
  [
    'mail that was read is made unread once it was opened behind our list',
    'lib/core/commands.ts',
    ['    if (!was?.unread) return;\n', '    if (!was) return;\n'],
  ],
  [
    "the user's own change to read or unread, still waiting, does not decide over mail opened behind our list",
    'lib/core/commands.ts',
    ['c.ids.includes(id) && !c.told).pop() ?? null', 'c.ids.includes(id) && !c.told && !!c.mends).pop() ?? null'],
  ],
  [
    'mail the user has read since is made unread all the same',
    'lib/core/commands.ts',
    ["      if (c.state === 'running') c.undoneBy = c.id;\n      else {", "      if (c.state === 'running') continue;\n      else if (!c.mends) {"],
  ],
  [
    'mail is made unread again after whatever else waits for it',
    'lib/core/commands.ts',
    ['      this.live.splice(at, 0, ...this.live.splice(this.live.indexOf(c), 1));\n', '      this.live.splice(at, 0);\n'],
  ],
  [
    'z in the middle of a change that goes in parts lets the rest of it go on',
    'lib/core/commands.ts',
    ['      } else if (c.later.length) {\n', '      } else if (c.later.length < 0) {\n'],
  ],
  [
    'a change that goes in parts is over after its first part',
    'lib/core/commands.ts',
    ['    if (!c.later.length) {\n      c.state = ', '    if (c.later) {\n      c.state = '],
  ],
  [
    'what was made of a change is said to have failed with the rest of it',
    'lib/core/commands.ts',
    ['    if (say) this.failures.push({ ...c, ids: rest, state: ', '    if (say) this.failures.push({ ...c, state: '],
  ],
  [
    'a change Gmail may have made on an earlier try is given up without a look at the mail',
    'lib/core/commands.ts',
    ['      else if (this.unknown(c).every((id) => looked.includes(id))) this.retry(c);\n', '      else this.retry(c);\n'],
  ],
  [
    'mail Gmail was not told about yet counts as told when the first part of its change goes',
    'lib/core/mail.ts',
    ['if (!but.includes(id)) for (const c of r.changes)', 'if (id || !but.includes(id)) for (const c of r.changes)'],
  ],
  [
    'a look at a conversation by its id is taken at its word for read and unread',
    'lib/core/mail.ts',
    ['      const r = list.startsWith(BY_ID) ? this.recs.get(f.id) : undefined;\n', '      const r = list === BY_ID ? this.recs.get(f.id) : undefined;\n'],
  ],
  [
    'something is asked of Gmail before what a read proves was worked out in full: the next email opens before a change that waited for that read',
    'lib/core/runner.ts',
    ['      if (at !== null) this.sawOne(', '      this.busy = false;\n      if (at !== null) this.sawOne('],
  ],
  [
    "Gmail is sent on to the next email while a change to the one it shows only waits for its word on the change before: it goes minutes later",
    'lib/core/runner.ts',
    ['    if (!reading && commands.awaits(near, (c) => this.slow.has(c.id))) return;\n', ''],
  ],
  [
    'a slow Gmail holds up the next email for as long as it takes over a change',
    'lib/core/runner.ts',
    ['commands.awaits(near, (c) => this.slow.has(c.id))', 'commands.awaits(near, (c) => c.id < 0)'],
  ],
  [
    'Gmail leaves an email for other mail while a change to that email could be told right there',
    'lib/core/runner.ts',
    ['near(c, ids) || this.gmailUndo(c, ids) ? ids : [])', 'near(c, ids) || this.gmailUndo(c, ids) ? ids : reading ? [] : this.part(c, ids, opening))'],
  ],
  [
    "a change Gmail's reader has no way for is tried there, and refused",
    'lib/core/runner.ts',
    ['return this.port.near(ids, c.op);', "return this.port.near(ids, { type: 'archive' });"],
  ],
  [
    "a star Gmail's reader does not take has the whole inbox read before the next email opens",
    'lib/core/runner.ts',
    ['        if (ev.row && !this.inRow.has(c.id)) {', '        if (ev.row && c.id < 0) {'],
  ],
  [
    "a star Gmail's reader did not take counts as one it can be told of there",
    'lib/core/runner.ts',
    [' || (this.shows !== null && this.inRow.has(c.id))', ''],
  ],
  [
    'an email the user asks for waits until the inbox was read through all its pages',
    'lib/core/runner.ts',
    ['    r.hurried = true;\n    this.port.hurry();\n', '    r.hurried = true;\n'],
  ],
  [
    'a read that was cut short for an email counts as made: what waited for it is not asked for again',
    'lib/core/runner.ts',
    ['const cut = !!this.reading?.hurried && ', 'const cut = !this.reading && '],
  ],
  [
    'the next email waits for the proof of a change Gmail was told of',
    'lib/core/runner.ts',
    ['        this.fresh = true;\n        return this.core.update(() => cs.check(c));', '        this.verify = true;\n        return this.core.update(() => cs.check(c));'],
  ],
  [
    'Gmail counts as slow over a change it was told of once more, because it was slow the first time',
    'lib/core/runner.ts',
    ['        this.slow.delete(c.id);\n', ''],
  ],
  ['an email the user went to by one of Gmail\'s own ways is closed by us', 'lib/core/runner.ts', ['    return this.core.view.open ?? this.core.view.guest;', '    return this.core.view.open;']],
  ['an email the user went to by one of Gmail\'s own ways is not the one being read, though it is in the inbox', 'lib/core/core.ts', ['    if (id !== null && (here || inbox.includes(id))) {', '    if (false) {']],
  ['an email the user went to is being read on a screen that has no row of it', 'lib/core/core.ts', ['{ key: here ? v.key : INBOX, cursor: id,', '{ cursor: id,']],
  ['the email a tab was opened on shows as unread once its row is there', 'lib/core/core.ts', ["      this.mail.byGmail(id, { type: 'read', on: true });\n    }\n    if (this.from", '    }\n    if (this.from']],
  ['the cursor is on the first row after the email a tab was opened on was closed', 'lib/core/core.ts', ['if (v.guest !== null && !this.rows(INBOX).length) this.from = v.guest;', '']],
  ['the bundles keep the order they had before there was any mail in them, when a tab was opened on an email', 'lib/core/core.ts', [' || (!complete && !rows.length)) return;', ') return;']],
  ['an email that only Gmail had up is opened again by us when Gmail leaves it', 'lib/core/runner.ts', ['      let failed = this.core.view.guest !== null && this.core.view.guest !== ev.id;', '      let failed = false;']],
  ['another bundle is on screen, and the email that only Gmail has up stays in front of it', 'lib/core/core.ts', ['picked: [], open: null, guest: null, zone });', 'picked: [], open: null, zone });']],
  [
    'mail that two sections of Home take is in the last of them',
    'lib/core/home.ts',
    ['plan.findIndex((s) =>', 'plan.findLastIndex((s) =>'],
  ],
  [
    'mail whose star was taken off on a phone stays on Home, whatever the search says',
    'lib/core/onHome.ts',
    ['return !last || last.ids.has(id) ||', 'return true || last.ids.has(id) ||'],
  ],
  [
    'mail that is not in the inbox is not on Home when the user puts a star on it, until the next search',
    'lib/core/onHome.ts',
    ['last.ids.has(id) || this.mail.newer(id, last.stamp) ||', 'last.ids.has(id) ||'],
  ],
  [
    'mail that was deleted is on Home',
    'lib/core/onHome.ts',
    ['if (!f || f.trash || (', 'if (!f || ('],
  ],
  [
    'a row leaves Home as soon as it does not belong there any more',
    'lib/core/onHome.ts',
    ['return at === undefined ? this.fits(id) :', 'return true ? this.fits(id) :'],
  ],
  [
    'Home counts the rows that merely stay there',
    'lib/core/core.ts',
    ['homeEntry(all(this.home.now()))', 'homeEntry(all(this.home.rows()))'],
  ],
  [
    'what a search finds puts the mail of the inbox in another order',
    'lib/core/mail.ts',
    ['this.order = isSearch(list) ? ', 'this.order = false ? '],
  ],
  [
    'Home comes on screen with the rows that stayed there the last time',
    'lib/core/core.ts',
    ['    this.home.anew();\n    this.all.come(key);', '    this.all.come(key);'],
    ['    this.home.look(this.view.key === HOME);', '    if (this.view.key === HOME) this.home.look(true);'],
  ],
  [
    'the screen leaves Home when nothing is left there',
    'lib/core/core.ts',
    ['if (key !== INBOX && key !== HOME && allOf(key) === null', 'if (key !== INBOX && allOf(key) === null'],
  ],
  [
    'the first step in the panel from the whole inbox passes Home by',
    'lib/core/core.ts',
    ['(key === INBOX ? i : Math.max(i, 0)) + by', 'Math.max(i, 0) + by'],
  ],
  [
    'an email archived on Home stays up although the list was asked for',
    'lib/core/core.ts',
    ["(((v.key === HOME || allOf(v.key) !== null) && op.type === 'archive') || !this.rows().includes(v.open))", '!this.rows().includes(v.open)'],
  ],
  [
    'the search for Home goes before what the user did',
    'lib/core/runner.ts',
    ['if (!this.seek || this.core.commands.open().length) return false;', 'if (!this.seek) return false;'],
  ],
  [
    'Gmail is asked for a search that no section needs',
    'lib/core/onHome.ts',
    ['return this.asks() || ', 'return this.plan || '],
  ],
  [
    'a search that came to nothing empties Home of what the last one found',
    'lib/core/onHome.ts',
    ['    if (came) {', '    if (rows) {'],
  ],
  [
    'what a search found for a section no row can answer for is not on Home',
    'lib/core/onHome.ts',
    ['return this.found?.other.has(id) && mayBeIn(this.plan, f) ? this.plan.length : null;', 'return null;'],
  ],
  [
    'a refresh the user asked for leaves the rows on Home that do not belong there any more',
    'lib/core/onHome.ts',
    ['    if (this.due) this.anew();\n    this.due = this.waiting = false;', '    this.due = this.waiting = false;'],
    ['    this.anew();\n    this.due = true;', '    this.due = true;'],
  ],
  // ---- a bundle cleared as a whole, and the way back (trail.ts) ----
  ['only the first conversation of the bundle on screen is cleared', 'lib/core/core.ts', ["this.actOn(this.rows(), op, 'list', true)", "this.actOn(this.rows().slice(0, 1), op, 'list', true)"]],
  ['the key clears the whole inbox when that is on screen', 'lib/core/core.ts', ['labelOf(key) !== null || key === NO_LABEL ? this.actOn(', 'key ? this.actOn(']],
  ['"No label" cannot be cleared', 'lib/core/core.ts', [' || key === NO_LABEL ? this.actOn(', ' ? this.actOn(']],
  ['turned off, the screen goes on to the next bundle all the same', 'lib/core/core.ts', ['this.goesOn() ? nextOf(this.order, key, this.bundles()) : key', 'nextOf(this.order, key, this.bundles())']],
  ['z takes the change back, and the screen stays on the next bundle', 'lib/core/core.ts', ['      if (c && this.goBack(c)) return c;\n', '']],
  [
    'z takes the screen back to a bundle the user has gone on from by themselves since',
    'lib/core/core.ts',
    ['    this.trail.forget();\n    this.home.anew();', '    this.home.anew();'],
  ],
  ['z takes the screen away from under an email that is being read', 'lib/core/core.ts', ['(v.open ?? v.guest) !== null || v.picked.length', 'v.guest !== null || v.picked.length']],
  ['z takes the screen away from under an email that only Gmail has up', 'lib/core/core.ts', ['(v.open ?? v.guest) !== null || v.picked.length', 'v.open !== null || v.picked.length']],
  ['z takes the screen away from under rows that are ticked', 'lib/core/core.ts', ['(v.open ?? v.guest) !== null || v.picked.length', '(v.open ?? v.guest) !== null']],
  ['a change to other mail made in between is no matter: a later z leads back all the same', 'lib/core/trail.ts', ['    if (this.doing) this.forget();\n', '']],
  ['only the last of several bundles cleared one after the other is brought back on screen', 'lib/core/trail.ts', ['    const s = this.steps.pop();\n', '    const s = this.steps.pop();\n    this.steps = [];\n']],
  ['Gmail empties the next bundle too, and the way back is lost', 'lib/core/trail.ts', ['    else for (const s of this.steps.slice(-1)) if (s.to === from) s.to = to;\n', '']],
  ['a bundle cleared as a whole is told as one whose last row left', 'lib/core/trail.ts', ['whole: !!by?.whole, back: false', 'whole: false, back: false']],
  ['the screen goes on to Home once nothing but Home has anything left', 'lib/core/panel.ts', ["b.kind !== 'home' && !b.done && b.total > 0", '!b.done && b.total > 0']],
  // ---- what random use of the joined branches found ----
  [
    '"mark as unread" that Gmail did not answer is told once more about an email the user has read since',
    'lib/core/commands.ts',
    ['        c.proven.push(id);\n        continue;\n', '        continue;\n'],
  ],
  ['"mark as unread" pressed after the email was opened is taken for one from before', 'lib/core/commands.ts', ['if (!c.heard || c.state ===', 'if (c.state ===']],
  [
    'mail the user has read since is still in doubt, and z has Gmail mark it as read once more',
    'lib/core/mail.ts',
    ['    r.changes = r.changes.filter((c) => !c.doubt || aspect(c.op) !== aspect(op));\n', ''],
  ],
  [
    'mail is made unread again before the email that is being read is back, in the moment Gmail has left that one by itself',
    'lib/core/runner.ts',
    ['this.near(c, ids, up !== null)', 'this.near(c, ids, opening)'],
  ],
  [
    'mail opened behind our list is made unread again although the user has pressed "mark as read" since, as nothing came of the one before',
    'lib/core/commands.ts',
    ["by?.state === 'done' ? null : this.decides(id)", 'null as Command | null'],
  ],
  ["a search for what is on Home that was cut short for an email is not made again", 'lib/core/runner.ts', ['        else if (isSearch(ev.list)) this.seek = true;\n        else if (at === null)', '        else if (at === null && !isSearch(ev.list))']],
  ['a search for Home that came to nothing counts as knowing what is on it', 'lib/core/onHome.ts', ['      this.known ||= complete || this.read;\n    }\n', '    }\n    this.known ||= complete || this.read;\n']],
  ['it is never known what is on Home where there is nothing to search for', 'lib/core/onHome.ts', ['    this.due = this.waiting = false;\n    this.known = true;\n', '    this.due = this.waiting = false;\n']],
  ['a card of Home with nothing in it is counted', 'lib/core/onHome.ts', ['return cards.filter((c) => c.total);', 'return cards;']],
  ['Home is taken for known by the inbox alone', 'lib/core/core.ts', ['return this.home.known ? this.home.shape() : null;', 'return this.home.shape();']],
  ['a row that only stays on Home is counted in the first card', 'lib/core/onHome.ts', ['    for (const id of this.all()) {\n      const card = cards[this.fits(id)!]!;', '    for (const id of this.rows()) {\n      const card = cards[this.fits(id) ?? 0]!;']],
  ['a look at mail from before Gmail was told a second time counts against that: a label it has put on is given up', 'lib/core/runner.ts', ['    for (const id of ids) this.looked.delete(id);\n', '']],
  ['a label Gmail did not take for the email being read stays on it until that is closed', 'lib/core/runner.ts', ['if (reading) return commands.labelsOwed(up).length ? this.lookAt(up, true) : undefined;', 'if (reading) return;']],
  ['the next email waits for a read of the inbox although the one before has said what came of its label', 'lib/core/runner.ts', ['          this.verify &&= cs.stuck();\n', '']],
  ['a label for several conversations is settled by a look at the one of them that is being read', 'lib/core/commands.ts', ['this.unmade(c).every((x) => x === id)', 'this.unmade(c).includes(id)']],
  ['a label the email being read has by now is asked for once more, and said to have failed', 'lib/core/commands.ts', ['      if (!c.told && !this.targets(c).length) this.skip(c);\n      else this.retry(c);', '      this.retry(c);']],
  [
    'a label passes the archive of the email that is being read, and closed right after, Gmail is told to archive it before it has answered for the label',
    'lib/core/commands.ts',
    ['    return [...all.filter((c) => !waits(c)), ...all.filter(waits)];', '    return all;'],
  ],
  [
    'an archive that is kept back while the email is read keeps a label waiting as well',
    'lib/core/commands.ts',
    ['for (const x of part ? c.ids : same) held.add(x);', 'for (const x of c.ids) held.add(x);'],
  ],
  ['an email the user only passes by is asked for', 'lib/core/runner.ts', ['    if (opening && this.core.passing) return;\n', '']],
  ['an email passed by as bundles are switched off never opens', 'lib/core/runner.ts', ['    if (this.last) return this.shows === up ? undefined : this.open(up);\n    if (opening && this.core.passing) return;\n', '    if (opening && this.core.passing) return;\n    if (this.last) return this.shows === up ? undefined : this.open(up);\n']],
  ['a step past the last row holds back the email that was asked for', 'lib/core/core.ts', ['if (v.open !== was || !passing) this.by = passing ? v.open : null;', 'this.by = passing ? v.open : null;']],
  ['the email the keys rest on is not asked for either', 'lib/core/core.ts', ['    if (this.passing) this.change(() => (this.by = null));\n', '']],
  ['a click on the row of an email passed by does not open it', 'lib/core/core.ts', ['      this.view.guest = null;\n      this.view.picked = [];\n      this.by = null;\n', '      this.view.guest = null;\n      this.view.picked = [];\n']],
  ['the cursor put on the row of an email passed by does not open it', 'lib/core/core.ts', ['      this.by = null;\n      this.view.open = id;\n', '      this.view.open = id;\n']],
  ['e in a run of quick steps holds back the email that comes up after it, and the one it was about once that is back', 'lib/core/core.ts', ['    if (this.by !== this.view.open) this.by = null;\n', '']],
  ['an email that was archived beside Home goes from the screen while the user is only passing by the next one', 'lib/core/runner.ts', ['(shows === up || this.core.passing)', 'shows === up']],
  // What the user changes with Gmail itself (byHand.ts).
  ["a change the user makes with Gmail itself is no change for z: an older one of ours is taken back", 'lib/core/commands.ts', ['    if (c.undoes === undefined) this.undoable.splice(since < 0 ? this.undoable.length : since, 0, c.id);\n', '']],
  ["Gmail's Undo is asked for before Gmail has shown that it made the change it is for", 'lib/core/commands.ts', ["this.lone(c) && this.all.get(c.undoes!)!.state !== 'sent');", 'this.lone(c));']],
  ["with Gmail's Undo gone, or for something else, a mail that was snoozed or reported as spam is moved to the inbox by a change of ours", 'lib/core/runner.ts', ['    if (commands.lone(c) && !this.gmailUndo(c, ids)) return this.core.update(() => commands.fail(c));\n', ''], ['!ids.length && !commands.lone(c)', '!ids.length']],
  ["a z that cannot be carried out shows the row for a moment", 'lib/core/commands.ts', ['        if (c.lapsed || this.lastTold !== c.id) this.fail(back);\n', '']],
  ["what the user did with Gmail itself is told Gmail once more from here", 'lib/core/commands.ts', ['c.undoneBy === undefined && c.hand === undefined) {', 'c.undoneBy === undefined) {']],
  ["the user is told that a change could not be made which they made with Gmail itself", 'lib/core/commands.ts', ['!c.mends && c.hand === undefined;', '!c.mends;']],
  ["Gmail's Undo, pressed by the user for the last part of a command, brings back all of it on our screen", 'lib/core/byHand.ts', ['  const ids = of.ids.filter((id) => t.ids.includes(id));', '  const ids = [...of.ids];']],
  ["mail the user's change did nothing to is put into the inbox by z", 'lib/core/byHand.ts', ['return !!f && !isNoop(t.op, f);', 'return !!f;']],
  ["the user has pressed Gmail's Undo, and z is still about that change", 'lib/core/byHand.ts', ['    cs.forget(of);\n', '']],
  ["the email the user archived with Gmail's own button stays the one being read", 'lib/core/core.ts', ['if (t.takes === undefined) this.actOn(t.ids,', 'if (t.takes === undefined) this.actOn([],'], ['      if (v.open === null || !c.ids.includes(v.open)) return c;', '      if (v.open === null || !c.ids.includes(v.open) || c.hand) return c;']],
  ["the next one opens although our list does not stand beside the email", 'lib/core/core.ts', ['t.op, this.goes(), false', "t.op, 'next', false"]],
  ["Gmail's Undo is asked for under a number Gmail's side does not know", 'lib/core/runner.ts', ['commands.get(c.undoes!)!.hand ?? c.undoes!', 'c.undoes!']],
  ["mail that is in the inbox after all makes z go past the change Gmail has its Undo up for", 'lib/core/commands.ts', ["      c.asked = [...c.proven];\n      c.state = 'done';", "      c.asked = [...c.proven];\n      c.state = 'failed';"]],
  ["Gmail's Undo, pressed by the user as the next part of a command is on its way, is taken for that part", 'lib/core/byHand.ts', ['  const ids = of.ids.filter((id) => t.ids.includes(id));', '  const ids = of.ids.filter((id) => of.asked.includes(id));']],
  ['what the user did with Gmail itself uses up the tick of that row', 'lib/core/core.ts', ['      if (c.hand === undefined) {\n', '      {\n']],
  ["a change of the user's that is seen late is newer for z than one of ours that was given after it", 'lib/core/commands.ts', ['.given >= stamp);', '.given > Infinity);']],
  ["what the user did with Gmail itself right before z is not told first: z is about an older change", 'lib/core/core.ts', ['    if (!take) this.beforeUndo();\n', '']],
  ["a change that still waits is called done on the word of what the user has just done with Gmail itself, before Gmail has answered that", 'lib/core/commands.ts', ['    const held = new Set<string>(this.byHand().flatMap((c) => c.ids));\n', '    const held = new Set<string>();\n']],
  ["Gmail is sent on to an email while a change only waits for its word on what the user did with Gmail itself: it goes minutes later", 'lib/core/commands.ts', ["    for (const c of this.byHand()) for (const id of c.ids) held.set(id, c.state === 'sent' && !slow(c) && (held.get(id) ?? true));\n", '']],
  ['a change that waits for an email Gmail cannot leave yet counts as tried each time, and is given up in the end', 'lib/core/runner.ts', ['        if (ev.held) return this.core.update(() => cs.unstart(c));\n', '']],
  // ---- found by random use of the whole ----
  ['the change behind the opposite one Gmail could not be told of is called done by what was seen before that', 'lib/core/mail.ts', ['r.refusedAt?.get(aspect(op)) ?? 0', '0']],
  ["mail that Gmail's own Undo brought back is not archived again, for it was seen leaving the inbox", 'lib/core/commands.ts', ['    if (this.lone(c)) this.mail.shaken();\n', '']],
  ['a change that was made is said to have failed after two looks that did not come up', 'lib/core/runner.ts', ['LOOKS = 4;', 'LOOKS = 2;']],
  // ---- "View all" of a bundle (allMail.ts) ----
  ["mail in Trash is among all mail of a label", "lib/core/bundles.ts", ["return !f.trash && bundleLabels(f, g).includes(all);", "return bundleLabels(f, g).includes(all);"]],
  ["\"View all\" is there for a bundle that is not pinned", "lib/core/core.ts", ["b?.kind === 'label' && b.pinned ?", "b?.kind === 'label' ?"]],
  ["\"View all\" goes on to the next bundle when it has nothing left", "lib/core/core.ts", ["key !== HOME && allOf(key) === null && this.view.key === key", "key !== HOME && this.view.key === key"]],
  ["an email archived in \"View all\" stays up although the list was asked for", "lib/core/core.ts", ["(v.key === HOME || allOf(v.key) !== null) && op.type === 'archive'", "v.key === HOME && op.type === 'archive'"]],
  ["e in the panel archives nothing while all mail of the bundle is on screen", "lib/core/core.ts", ["    if (key !== this.view.key && this.rows(key).length) this.show(key);\n", ""]],
  ["a refresh does not read \"View all\" afresh", "lib/core/core.ts", ["      if (allOf(this.view.key) !== null) this.all.renew(true);\n", ""]],
  ["\"View all\" that stands on screen is not brought up to date with the inbox", "lib/core/core.ts", ["if (allOf(this.view.key) !== null) this.change(() => this.all.renew(false));", ""]],
  ["\"View all\" is not read again when the user comes back to it", "lib/core/allMail.ts", ["    this.renew(true);\n", "    if (!this.total) this.renew(true);\n"]],
  ["a page of \"View all\" is asked for after the user has left it", "lib/core/allMail.ts", ["if (key !== this.key) this.due = null;\n    else for", "if (key === this.key) for"], ["  come(key: ViewKey): void {\n    this.due = null;\n", "  come(key: ViewKey): void {\n"]],
  ["archived mail that no page of \"View all\" has shown yet stands at the wrong place below what was read", "lib/core/allMail.ts", ["    return !!this.mail.shown(id)?.inbox || this.mail.touched(id, this.stamp);", "    return true;"]],
  ["what is given the label while all of its mail is on screen comes in with the next page alone", "lib/core/allMail.ts", ["?.inbox || this.mail.touched(id, this.stamp)", "?.inbox"]],
  ["mail that is archived in \"View all\" leaves it", "lib/core/allMail.ts", ["(key === this.key && this.here.has(id)) || this.joins(id)", "this.counted.has(id) || this.joins(id)"], ["for (const id of this.rows(key)) this.here.add(id);", "{}"]],
  ["all of a big label is read, page after page, without the user going down", "lib/core/allMail.ts", ["if (i < this.reach(this.rows(this.key)) - AHEAD) return false;", ""]],
  ["the next page is asked for when the user is at the very end", "lib/core/allMail.ts", ["export const AHEAD = 15;", "export const AHEAD = 0;"]],
  ["the next page goes by how many were read: what moved up over the edge of a page is never shown", "lib/core/allMail.ts", ["Math.max(this.least, Math.floor(still / this.size) + 1)", "Math.max(this.least, Math.floor(this.counted.size / this.size) + 1)"], ["this.missing(found, first);", ""], ["    for (const id of this.counted) if (!on.has(id) && !this.mail.touched(id, stamp)) this.counted.delete(id);\n", ""]],
  ["a page with nothing new is asked for again and again", "lib/core/allMail.ts", ["this.least = found.some((id) => !this.counted.has(id)) ? 1 : page.n + 1;", "this.least = 1;"]],
  ["Gmail is asked for a page after the last one", "lib/core/allMail.ts", ["page.to >= page.total);", "false);"]],
  ["a search that could not be made shows \"View all\" as empty", "lib/core/allMail.ts", ["this.failed = !rows.length && !complete;", "this.failed = false;"]],
  ["the number over \"View all\" does not follow what the user does", "lib/core/allMail.ts", ["total.of - gone + joined", "total.of"]],
  ["mail that lost its label elsewhere stays in \"View all\" after a refresh", "lib/core/allMail.ts", ["    if (first || found.length) this.missing(found, first);\n", ""]],
  ["the mail below a top-level label is not looked for in its \"View all\"", "lib/core/allMail.ts", ["if (nested !== 'parent') return [label];", "return [label];"]],
  ["a further page stands above the page before it", "lib/core/mail.ts", ["    if (after !== null && !present.has(after)) seen.unshift(after);\n", ""]],
  ["\"View all\" is asked for while Gmail still has changes to make", "lib/core/runner.ts", ["const all = commands.open().length ? null : this.core.allDue();", "const all = this.core.allDue();"]],
  ["\"View all\" waits for the look nobody asked for that is with Gmail", "lib/core/runner.ts", ["if ((!all || r.all?.list === all.list) && (", "if (("]],
  ["a page of \"View all\" that was cut short is not asked for again", "lib/core/runner.ts", ["        if (all) this.core.allGoes(all, true);\n        else if (isSearch", "        if (all) {}\n        else if (isSearch"]],
  ['mail that got the label somewhere else is never in "View all" where a further page was read before', 'lib/core/allMail.ts', ['    if (first && this.afresh) this.counted.clear();\n', '']],
  ['each time the tab is looked at, all pages of "View all" down to the user are read again', 'lib/core/core.ts', ['this.all.renew(false)', 'this.all.renew(true)']],
  // ---- a Gmail whose rows do not say what is important ----
  ['the sections of the inbox alone are taken for complete by the inbox, though no row says what is important', 'lib/core/home.ts', [' || (trees.some((tree) => asksImportance(tree!)) && unmarked())', '']],
  ['Gmail is asked about sections it need not be: every search is one about importance', 'lib/core/home.ts', ["return wordOf(tree.term)?.value === 'important';", 'return true;']],
  ['a row that cannot say is a no, and a section with a minus takes it', 'lib/core/home.ts', ['return says === null ? null : !says;', 'return !says;']],
  ['one word a row cannot answer leaves the whole search open, also where another is a no', 'lib/core/home.ts', ['(says.includes(false) ? false : says.includes(null) ? null : true)', '(says.includes(null) ? null : !says.includes(false))']],
  ['one word a row cannot answer leaves the whole search open, also where another is a yes', 'lib/core/home.ts', ['(says.includes(true) ? true : says.includes(null) ? null : false)', '(says.includes(null) ? null : says.includes(true))']],
  ['mail with a star is held for important because the search found it', 'lib/core/home.ts', ['return could.length === 1 ? could[0]! : null;', 'return could[0] ?? null;']],
  ['mail the search did not find is not known to be unimportant: it stays on Home', 'lib/core/onHome.ts', ['      if (complete) this.judge(f, false);\n      else this.judged.add(id);', '      this.judged.add(id);']],
  ['a search that shows a part of what it finds makes the rest unimportant', 'lib/core/onHome.ts', ['      if (complete) this.judge(f, false);\n      else this.judged.add(id);', '      this.judge(f, false);']],
  ['mail that came in while the search was on its way is held for unimportant', 'lib/core/onHome.ts', [' || this.mail.otherSince(id, stamp)) continue;', ') continue;']],
  ['a star just taken off, which the search still finds the mail for, makes it important', 'lib/core/onHome.ts', ['    if (this.mail.toldSince(f.id, this.sentTo)) return;\n', '']],
  ['such mail stands in "Other"', 'lib/core/onHome.ts', ['(some || this.judged.has(f.id)) && ', '']],
  ['what stands in "Other" because nobody can tell stays there once it is known not to belong on Home', 'lib/core/onHome.ts', ['this.found?.other.has(id) && mayBeIn(this.plan, f) ?', 'this.found?.other.has(id) ?']],
  ['nobody asks again about mail whose star was taken off', 'lib/core/onHome.ts', [' && !this.mail.toldSince(id, this.found!.stamp)) return false;', ') return false;']],
  ['a row drawn anew while the search was on its way makes that search say nothing of it', 'lib/core/mail.ts', ['    if (says(r.seen) !== says(f)) r.otherAt = this.clock;\n', '    r.otherAt = this.clock;\n']],
  ['a search that may find mail outside the inbox counts as one of the inbox alone', 'lib/core/home.ts', ['  return !!tree && outside(tree) === false;', '  return !!tree && outside(tree) !== true;']],
  ['mail that got a reply stays where it was among the rest', 'lib/core/order.ts', ['if (place === undefined || place > highest) continue;', 'if (place === undefined) continue;']],
  ["a change the user may have taken back with Gmail's own Undo is made once more", 'lib/core/commands.ts', ['MAX_TRIES) && c.undoneBy === undefined && !c.perhaps && c.hand', 'MAX_TRIES) && c.undoneBy === undefined && c.hand']],
  ["a change the user may have taken back with Gmail's own Undo is said to have failed", 'lib/core/commands.ts', ['const say = c.undoneBy === undefined && !c.perhaps && !c.mends', 'const say = c.undoneBy === undefined && !c.mends']],
  // Home at the start of a tab: its search goes before the inbox is read (lib/core/onHome.ts).
  ['Home waits for the whole inbox to be read before Gmail is asked what is on it', 'lib/core/runner.ts', ['    if (this.core.waiting && this.core.view.key === HOME && !this.vain && this.seekHome()) return;\n', '']],
  ['its search goes before the inbox although the user has gone to a bundle', 'lib/core/runner.ts', ['this.core.waiting && this.core.view.key === HOME && !this.vain', 'this.core.waiting && !this.vain']],
  ['a search that comes to nothing at the start is made again and again before the inbox has its turn', 'lib/core/runner.ts', [' && !this.vain && this.seekHome()', ' && this.seekHome()']],
  ['a search that comes to nothing at the start is not made again after the inbox', 'lib/core/runner.ts', ['        if (!all && this.core.waiting && !some && !ev.complete) this.seek = this.vain = true;\n', '']],
  ['what is on Home is asked for before it is known what the user set', 'lib/core/runner.ts', ['    if (this.held) return;\n', '']],
  ["what the user does waits until it is known what the user set", 'lib/core/runner.ts', ['    if (this.held) return;\n    if (this.core.waiting', '    if (this.core.waiting'], ['    const reading = ', '    if (this.held) return;\n    const reading = ']],
  ['older mail that a further page of the inbox brings pushes rows of Home down under the eyes of the user', 'lib/core/onHome.ts', ['        if (this.pushes(at, i, places)) return void this.late.add(id);\n', '']],
  ['older mail that could stand below everything on Home is not shown there either', 'lib/core/onHome.ts', ['if (this.pushes(at, i, places)) return', 'if (places) return']],
  ['new mail is kept back from Home while the inbox is read for the first time', 'lib/core/onHome.ts', ['if (!known && below) {', 'if (!known) {']],
  ['what was kept back from Home never comes there', 'lib/core/onHome.ts', ['    this.late.clear();\n', '']],
  ["Home's number counts mail that is kept back from its rows", 'lib/core/onHome.ts', ['    return this.all().filter((id) => !this.late.has(id));', '    return this.all();']],
  ['where Home is one list, what could stand at its end is kept back', 'lib/core/onHome.ts', ['(!one && card !== at ? card > at', '(card !== at ? card > at']],
  ['a search made before the inbox was read does not speak for its further pages: Gmail is asked once more for nothing', 'lib/core/onHome.ts', ['    if (!this.read && this.found) this.judgeRest(this.found);\n', '']],
  ['such a search speaks for mail that came in after it', 'lib/core/onHome.ts', ['else if (below && !this.mail', 'else if (!this.mail']],
  ['a part of what is on Home counts as all of it before the inbox was read', 'lib/core/onHome.ts', ['this.known ||= complete || this.read;', 'this.known = true;']],
  ['once the inbox was read it is still not known what is on Home', 'lib/core/onHome.ts', ['    if (this.found) this.known = true;\n', '']],
  ['a search that comes to nothing before the inbox was read shows an empty Home', 'lib/core/onHome.ts', ['    if (!came && this.waiting && !this.read) return;\n', '']],
  ['an inbox of one page is waited for although Gmail has all of it on show', 'lib/core/onHome.ts', ['    if (this.waiting && this.whole && !this.asks()) this.sure();\n', '']],
  ['with sections the inbox can answer for, Home waits until all of it was read', 'lib/core/onHome.ts', ['return this.asks() || (this.waiting && !this.read) ?', 'return this.asks() ?']],
  ['a read of the inbox that is made again in a while counts as all there is to read: what the next one brings pushes rows of Home down', 'lib/core/onHome.ts', ['    if (!all) return;\n', '']],
  ['the first search that comes through after Home had to come on screen without it does not put all it found there', 'lib/core/onHome.ts', ['      if (!this.found && this.base) this.base = new Set(this.mail.all());\n', ''], ['      if (!this.found) this.late.clear();\n', '']],
  ['what is kept back from Home is left out of what is written down for the next tab', 'lib/core/onHome.ts', ['    for (const id of this.all()) {', '    for (const id of this.now()) {']],
  ['a refresh of the user goes on until the whole inbox was read: rows leave Home by themselves', 'lib/core/onHome.ts', ['    if (!this.asks()) this.due = false;\n', '']],
  // How much of an inbox is known that is not read in full (Core.inboxShort).
  ['once all of the inbox is known it is still said that a part of it is', 'lib/core/core.ts', ['    this.lacks = null;\n    this.home.inboxWhole();', '    this.home.inboxWhole();']],
  ['what is not known of the inbox grows as the user archives', 'lib/core/core.ts', ['return { seen, total: rest === null ? null : seen + rest, size };', 'return { seen, total: rest === null ? null : rest + 4, size };']],
  ['an inbox of which all is known counts as known in part, because its last read was', 'lib/core/core.ts', [' || (this.lacks.rest !== null && this.lacks.rest <= 0)) return null;', ') return null;']],
];

mutate(
  MUTANTS,
  [
    ['lib/core', {}],
    ['lib/sim', { TIDINGS_SEEDS: SEEDS }],
  ],
  true,
);
