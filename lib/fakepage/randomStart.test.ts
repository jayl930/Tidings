/**
 * Whatever gets lost while a tab reads the inbox for the first time, all of
 * it is in our list a minute after the last of that (randomStart.ts says what
 * can). TIDINGS_STARTS=300 runs more of them, TIDINGS_START=49 that one alone,
 * and says what happened in it.
 */
import { expect, it } from 'vitest';
import { randomStart, standing } from './randomStart';

const ONE = process.env.TIDINGS_START;
const COUNT = Number(process.env.TIDINGS_STARTS ?? 35);
/** These stood still before Gmail was told to come home once more, and a read was made again for as long as it takes. */
const STOOD = [98, 140, 244];

it('a tab that is left alone has all of the inbox, however it began', async () => {
  for (const seed of ONE ? [Number(ONE)] : [...STOOD, ...Array.from({ length: COUNT }, (_, i) => i + 1)]) {
    const start = randomStart(seed);
    if (ONE) console.log(start.story.join('\n'));
    expect(standing(start), `TIDINGS_START=${seed}: ${start.story.join(', ')}`).toBeNull();
    start.w.dispose();
    // (What the page of a run holds is only let go of after this.)
    await new Promise<void>((done) => setTimeout(done, 0));
  }
}, 120_000);
