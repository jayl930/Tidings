// The most ordinary five minutes with Tidings, as in e2e/v2-ordinary.mjs, with Gmail in its split layout: an
// email stands beside our list, the panel of bundles folds for it, and with e the next email comes up.
// node e2e/v2-ordinary-split.mjs <extension dir>
import { ordinary } from './lib/ordinary.mjs';

await ordinary(true);
