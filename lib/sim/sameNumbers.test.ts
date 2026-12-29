/**
 * The model of Gmail plays the engine's part for the core, so it waits as
 * long and tries as often as the engine does. The numbers are written down
 * in both (lib/sim may not import the engine), and may not part.
 */
import { expect, it } from 'vitest';
import { PAGES as SEARCHED } from '../engine/act/gather';
import { HEARD_MS, SLOW_MS } from '../engine/answers';
import { MAX_RETRIES, RETRY_MS } from '../engine/scan';
import { MAX_CUTS, PAGES, PATIENCE, RETRY, SLOW } from './fakeGmail';

it('the model of Gmail goes by the numbers of the engine', () => {
  expect({ PATIENCE, SLOW, RETRY, MAX_CUTS, PAGES }).toEqual({ PATIENCE: HEARD_MS, SLOW: SLOW_MS, RETRY: RETRY_MS, MAX_CUTS: MAX_RETRIES, PAGES: SEARCHED });
});
