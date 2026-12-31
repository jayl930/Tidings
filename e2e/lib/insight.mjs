// What is in sight, read from the pictures the browser painted (frames.mjs), for the browser tests.
// What the page says of itself is not enough: a list of Gmail's that shows for one frame, or an email that is not there
// yet, stands in nothing but the picture. So each part of the page has a colour of its own here, and a picture is read
// for which of them it has: an email in Gmail's reader, Gmail's own rows, Gmail's label menu, our rows; or Gmail's card
// with nothing in it, which is what an empty reader looks like.
import { filmed } from './failing.mjs';
import { record } from './frames.mjs';

/** The colours, as rules for the page (fakeGmail in v2.mjs takes them). Our empty pane and our panel, which go by the colour of Gmail's card, get others. */
export const COLORS = `
div.bkK > div.nH, div.Tm:has(h2.hP):not(:has(div.S3 h2.hP)), div.a98.iY { background: #40ff40 !important; }
div.a3s { background: #ff00ff !important; }
/* (Stronger than our own look of the rows of Gmail's views, lib/engine/look.ts.) */
div.bkK.bkK.bkK.bkK.bkK.bkK tr.zA { background: #00ffff !important; transition: none !important; }
div.J-M { background: #0000ff !important; }
#tidings-list, #tidings-list * { background-color: #ffff00 !important; }
#tidings-pane, #tidings-divide, #tidings-panel { background: #ffffff !important; }
`;

/** (The colours are told by which of red, green and blue stand out: so they are also under the dim of our label picker.) */
const BY = 90;
const PARTS = [
  ['an email', (r, g, b) => r - g > BY && b - g > BY],
  ["Gmail's rows", (r, g, b) => g - r > BY && b - r > BY],
  ["Gmail's menu", (r, g, b) => b - r > BY && b - g > BY],
  ['our rows', (r, g, b) => r - b > BY && g - b > BY],
  ['card', (r, g, b) => g - r > BY && g - b > BY],
];
/** So many of the pixels looked at (every fourth) have a part's colour: less is a mark in a corner. */
const ENOUGH = 300;

/** What a picture has in it, in words. */
export function partsIn(png) {
  const n = PARTS.map(() => 0);
  for (let i = 0; i < png.data.length; i += 4 * png.channels) {
    const at = PARTS.findIndex(([, is]) => is(png.data[i], png.data[i + 1], png.data[i + 2]));
    if (at >= 0) n[at]++;
  }
  const has = PARTS.filter((_, i) => n[i] >= ENOUGH).map(([name]) => name);
  // (Around an email and around rows the card is seen as well.)
  const bare = has.includes('card') && !has.includes('an email') && !has.includes("Gmail's rows");
  return [...has.filter((name) => name !== 'card'), ...(bare ? ["Gmail's empty card"] : [])].join(' and ') || 'nothing';
}

/** Reads what is in sight in a tab from now on. */
export async function insight(page) {
  const film = await record(page);
  let stood = [];
  return {
    /** What was in sight from the last time this was asked, how the page stood then, up to how it stands now: each thing once for as long as it stood. (With the first frame of each, for a check that does not hold.) */
    async seen() {
      await film.now();
      const all = [...stood, ...film.cut().map((png) => [partsIn(png), png.file])];
      stood = all.slice(-1);
      const story = all.filter(([s], i) => s !== all[i - 1]?.[0]);
      return filmed(story.map(([s]) => s), story);
    },
    stop: () => film.stop(),
  };
}
