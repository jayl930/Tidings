/**
 * What a run of the tests found, for the scripts that run them (run.mjs):
 * a vitest reporter that says nothing and writes one JSON file, named in
 * TIDINGS_OUTCOME. vitest's own JSON reporter leaves out what went wrong
 * outside of the tests, and does not say which failure came first.
 *
 * { failed: the tests that failed, in the order vitest heard of them,
 *   unloaded: files of tests that could not be loaded, and hooks that threw,
 *   loose: what was thrown outside of any test }, each { name, text }.
 */
import { writeFileSync } from 'node:fs';

/** What an error says, then where it was thrown (its stack says the first part again). */
function textOf(e) {
  const said = e?.message ?? String(e);
  const stack = e?.stack ?? '';
  const i = stack.indexOf(said);
  return said + (i < 0 ? '\n' + stack : stack.slice(i + said.length));
}

export default class {
  failed = [];
  unloaded = [];

  onTestCaseResult(test) {
    const { state, errors } = test.result();
    if (state === 'failed') this.failed.push({ name: test.fullName, text: textOf(errors?.[0]) });
  }

  onTestSuiteResult(suite) {
    for (const e of suite.errors()) this.unloaded.push({ name: suite.fullName, text: textOf(e) });
  }

  // (A file that could not be loaded is not announced by onTestModuleEnd: it is only here.)
  onTestRunEnd(modules, errors) {
    for (const module of modules) for (const e of module.errors()) this.unloaded.push({ name: module.relativeModuleId, text: textOf(e) });
    const loose = errors.map((e) => ({ name: '', text: textOf(e) }));
    writeFileSync(process.env.TIDINGS_OUTCOME, JSON.stringify({ failed: this.failed, unloaded: this.unloaded, loose }));
  }
}
