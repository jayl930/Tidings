/**
 * Every file of tests gives way after each of its tests (vitest.config.ts
 * runs this before each file).
 *
 * vitest runs a file in a process of its own, which tells the main one how
 * far it is and waits for its answer, 60 s at most. Between two tests only
 * promises are waited for, and an answer does not come by those. Our tests
 * hardly wait for anything real, their time is made (sched.ts): so a whole
 * file is one long step, and no answer is heard before its end. A file that
 * took more than a minute ended the run with "Timeout calling onTaskUpdate",
 * with every test in it fine: on GitHub, and one to three times in each big
 * run on a busy machine.
 *
 * (One test that takes a minute by itself would still do that. None is to.)
 */
import { afterEach } from 'vitest';

// (The real one: some tests have a clock of their own.)
const { setImmediate } = globalThis;

afterEach(() => new Promise<void>((done) => void setImmediate(done)));
