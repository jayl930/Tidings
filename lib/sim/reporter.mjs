/**
 * What a run of the tests found, for the scripts that run them (run.mjs):
 * a vitest reporter that says nothing and writes one JSON file, named in
 * TIDINGS_OUTCOME. vitest's own JSON reporter leaves out what went wrong
 * outside of the tests, and does not say which failure came first.
 *
 * { failed: the tests that failed, in the order vitest heard of them,
 *   unloaded: files of tests that could not be loaded, and hooks that threw,
 *   loose: what was thrown outside of any test }, each { name, text }, and
 *   the first two with the `file` of tests as well.
 *
 * With TIDINGS_AT_ONCE the file is there as soon as the first test has
 * failed, and beside it an empty one that says so ('.now'): whoever waits for
 * no more than that need not wait for the end, which may never come (a
 * breakage can leave another test in an endless loop).
 */
import { renameSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';

/** What an error says, then where it was thrown (its stack says the first part again). */
function textOf(e) {
  const said = e?.message ?? String(e);
  const stack = e?.stack ?? '';
  const i = stack.indexOf(said);
  return said + (i < 0 ? '\n' + stack : stack.slice(i + said.length));
}

/**
 * The file a module of tests is, from where the run was started. (`moduleId` is what vitest itself goes by, in
 * every version of it: `relativeModuleId`, which says this by itself, is not there yet in the one we have, and
 * an undefined one went unseen: no log named a file.)
 */
const fileOf = (module) => relative(process.cwd(), module.moduleId);

export default class {
  failed = [];
  unloaded = [];

  onTestCaseResult(test) {
    const { state, errors } = test.result();
    if (state !== 'failed') return;
    this.failed.push({ name: test.fullName, text: textOf(errors?.[0]), file: fileOf(test.module) });
    if (!process.env.TIDINGS_AT_ONCE || this.failed.length > 1) return;
    this.write([]);
    writeFileSync(process.env.TIDINGS_OUTCOME + '.now', '');
  }

  onTestSuiteResult(suite) {
    for (const e of suite.errors()) this.unloaded.push({ name: suite.fullName, file: fileOf(suite.module), text: textOf(e) });
  }

  // (A file that could not be loaded is not announced by onTestModuleEnd: it is only here.)
  onTestRunEnd(modules, errors) {
    for (const module of modules) for (const e of module.errors()) this.unloaded.push({ name: fileOf(module), file: fileOf(module), text: textOf(e) });
    const loose = errors.map((e) => ({ name: '', text: textOf(e) }));
    this.write(loose);
  }

  /** (Whole or not at all: it is read as soon as it is there.) */
  write(loose) {
    const file = process.env.TIDINGS_OUTCOME;
    writeFileSync(file + '.part', JSON.stringify({ failed: this.failed, unloaded: this.unloaded, loose }));
    renameSync(file + '.part', file);
  }
}
