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
 * The files are put back as they were, also when the run is stopped.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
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
      "        if (c.state !== 'sent') return;\n        this.verify = true;\n        return this.core.update(() => cs.check(c));",
      "        if (c.state !== 'sent') return;\n        return this.core.update(() => cs.acked(c, false));",
    ],
  ],
  ['two requests are with Gmail at once', 'lib/core/runner.ts', ['    if (this.busy) return;\n    const { commands, mail, view } = this.core;', '    const { commands, mail, view } = this.core;']],
  [
    'the inbox is loaded under the open email',
    'lib/core/runner.ts',
    ['if (!reading && this.verify) return this.read(INBOX);', 'if (this.verify) return this.read(INBOX);'],
  ],
  [
    'mail that is not at hand is acted on while an email is open',
    'lib/core/runner.ts',
    ['const next = commands.next((c, ids) => !reading || this.gmailUndo(c, ids) || this.port.near(ids));', 'const next = commands.next(() => true);'],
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
      'return !!of && of.heard && commands.lastTold === of.id && !this.byId.has(c.id) && sameIds(ids, of.asked);',
      'return !!of && of.heard && !this.byId.has(c.id);',
    ],
  ],
  [
    "Gmail's Undo is pressed though it would bring back more than was asked",
    'lib/core/runner.ts',
    [
      'return !!of && of.heard && commands.lastTold === of.id && !this.byId.has(c.id) && sameIds(ids, of.asked);',
      'return !!of && of.heard && commands.lastTold === of.id && !this.byId.has(c.id);',
    ],
  ],
  [
    'two changes to one conversation are with Gmail at once',
    'lib/core/commands.ts',
    ['      for (const id of c.ids) held.add(id);\n    }\n    return undefined;', '    }\n    return undefined;'],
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
    ['    const reading = view.open !== null && this.shows === view.open;', '    const reading = view.open !== null && this.shows !== null;'],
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
    ["      if (ev.id !== null) this.core.mail.byGmail(ev.id, { type: 'read', on: true });\n", ''],
  ],
  [
    'a change is not told because Gmail was expected to make it by itself',
    'lib/core/commands.ts',
    ['return !!f && (!isNoop(c.op, f) || this.mail.unsure(id, c.op));', 'return !!f && !isNoop(c.op, f);'],
  ],
  [
    'what Gmail does by itself goes on top of changes it has yet to be told',
    'lib/core/mail.ts',
    ['r.changes.splice(told.length, 0, { cmd: 0, op, at: this.tick() });', 'r.changes.push({ cmd: 0, op, at: this.tick() });'],
  ],
  [
    'the email being read stays open when it is marked unread',
    'lib/core/core.ts',
    ["      if (op.type === 'read' && !op.on && v.open !== null && c.ids.includes(v.open)) v.open = null;\n", ''],
  ],
  [
    'mail looked up by id and not found counts as proof',
    'lib/core/commands.ts',
    [
      "      if (c.state === 'checking' && c.told && c.ids.every((id) => c.proven.includes(id) || looked.includes(id))) this.retry(c);",
      "      if (c.state === 'checking' && c.told && c.ids.every((id) => c.proven.includes(id) || looked.includes(id))) c.state = 'done';",
    ],
  ],
];

const only = process.argv.slice(2).map(Number);
const count = (text, part) => text.split(part).length - 1;

/** The suites that fail with the tree as it is now. */
function failing() {
  return ['lib/core', 'lib/sim'].filter((suite) => {
    const run = spawnSync('npx', ['vitest', 'run', suite], { cwd: ROOT, env: { ...process.env, TIDINGS_SEEDS: SEEDS }, encoding: 'utf8' });
    return run.status !== 0;
  });
}

let restore = () => {};
process.on('SIGINT', () => {
  restore();
  process.exit(130);
});

if (failing().length) {
  console.error('The tests fail before anything is broken: fix that first.');
  process.exit(1);
}

let missed = 0;
MUTANTS.forEach(([name, file, ...edits], i) => {
  if (only.length && !only.includes(i + 1)) return;
  const path = ROOT + file;
  const source = readFileSync(path, 'utf8');
  let verdict;
  if (edits.some(([from]) => count(source, from) !== 1)) verdict = 'DOES NOT APPLY ANY MORE';
  else {
    restore = () => writeFileSync(path, source);
    try {
      writeFileSync(
        path,
        edits.reduce((text, [from, to]) => text.replace(from, () => to), source),
      );
      const by = failing();
      verdict = by.length ? 'caught by ' + by.join(' and ') : 'NOT CAUGHT';
    } finally {
      restore();
      restore = () => {};
    }
  }
  if (!verdict.startsWith('caught')) missed++;
  console.log(`${String(i + 1).padStart(2)}. ${name}: ${verdict}`);
});
console.log(missed ? `\n${missed} went unnoticed.` : '\nEvery breakage was noticed.');
process.exit(missed ? 1 : 0);
