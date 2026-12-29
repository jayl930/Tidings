// What the browser really painted, frame by frame. What the page says of itself (its elements, their
// boxes, their styles) is the same in a frame that is painted empty and in the next one that is not: a row
// the browser leaves undrawn for one frame shows in nothing but the picture. So the pictures are looked at:
// every frame the browser hands on while something happens (the DevTools screencast, which is how a video of
// a tab is made), each read for how many lines of text stand in a part of it.
import zlib from 'node:zlib';
import { lately } from './failing.mjs';

/** The pixels of a PNG as the browser writes its frames: 8 bits a channel, RGB or RGBA, not interlaced. (And the file as it was, as `file`: what does not hold is kept as pictures, failing.mjs.) */
export function decodePng(buf) {
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const parts = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || (data[9] !== 2 && data[9] !== 6) || data[12]) throw new Error(`a PNG of a kind not read here: depth ${data[8]}, colour ${data[9]}, interlace ${data[12]}`);
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') parts.push(data);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  // (A line holds what each byte differs by from the ones left of it and above it, in one of five ways, each with a loop
  // of its own: most of the time of a script that reads frames goes by here.)
  for (let y = 0; y < height; y++) {
    const line = y * (stride + 1) + 1;
    const o = y * stride;
    const up = o - stride;
    const filter = raw[line - 1];
    if (!filter || (filter === 2 && !y)) {
      raw.copy(out, o, line, line + stride);
      continue;
    }
    if (filter === 2) {
      for (let x = 0; x < stride; x++) out[o + x] = raw[line + x] + out[up + x];
      continue;
    }
    // (There is nothing left of the first pixel.)
    for (let x = 0; x < channels; x++) out[o + x] = raw[line + x] + (filter === 1 || !y ? 0 : filter === 3 ? out[up + x] >> 1 : out[up + x]);
    if (filter === 1 || (filter === 4 && !y)) for (let x = channels; x < stride; x++) out[o + x] = raw[line + x] + out[o + x - channels];
    else if (filter === 3) for (let x = channels; x < stride; x++) out[o + x] = raw[line + x] + ((out[o + x - channels] + (y ? out[up + x] : 0)) >> 1);
    else
      for (let x = channels; x < stride; x++) {
        const left = out[o + x - channels];
        const above = out[up + x];
        const corner = out[up + x - channels];
        const [a, b] = [Math.abs(above - corner), Math.abs(left - corner)];
        const c = Math.abs(left + above - 2 * corner);
        out[o + x] = raw[line + x] + (a <= b && a <= c ? left : b <= c ? above : corner);
      }
  }
  return { width, height, channels, data: out, file: buf };
}

/** A picture as a PNG file, to be looked at: `data` has red, green and blue for each pixel. */
export function encodePng({ width, height, data }) {
  const chunk = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const [len, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
    len.writeUInt32BE(body.length);
    crc.writeUInt32BE(zlib.crc32(named));
    return Buffer.concat([len, named, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const lines = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) data.copy(lines, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(lines)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * How many lines of text stand in a part of a picture: runs of pixel rows with something dark in them, top to
 * bottom. `box`: the part, in the page's px (left, right, top, bottom); `wide`: how wide the page is in its
 * own px, the picture being as many times larger as the screen is denser.
 */
export function linesIn(png, box, wide) {
  const k = png.width / wide;
  const x0 = Math.max(0, Math.round(box.left * k));
  const x1 = Math.min(png.width, Math.round(box.right * k));
  const y0 = Math.max(0, Math.round(box.top * k));
  const y1 = Math.min(png.height, Math.round(box.bottom * k));
  let lines = 0;
  let inLine = false;
  for (let y = y0; y < y1; y++) {
    let dark = false;
    for (let x = x0; x < x1 && !dark; x++) {
      const i = (y * png.width + x) * png.channels;
      dark = png.data[i] < 110 && png.data[i + 1] < 110 && png.data[i + 2] < 110;
    }
    if (dark && !inLine) lines++;
    inLine = dark;
  }
  return lines;
}

/** The colour the mark of `now()` had last, over all recorders. */
let marks = 0;

/** So high are the bars of a window on a Mac, px. */
const BARS = 87;
/**
 * On a Mac the film is of what the window has room for, and not of the page as it was told to be: 1280x713 of a page of
 * 1280x800, from its third frame or so on. An email ended 71px too high in it, and the mark of `now()`, down in the corner,
 * was never found (2026-12-29). So the window is made higher by its bars. The page itself sees nothing of it.
 * A page that has just been opened can miss that: a frame that is cut all the same is left out, and the film begun anew.
 */
async function wholePage(page, cdp) {
  const size = page.viewportSize();
  if (process.platform !== 'darwin' || !size) return;
  const { windowId } = await cdp.send('Browser.getWindowForTarget');
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: size.width, height: size.height + BARS } });
}

/** Whether this frame lacks a part of the page. Its size stands at the start of a PNG. */
const isCut = (data, size) => {
  const head = Buffer.from(data.slice(0, 32), 'base64');
  return process.platform === 'darwin' && !!size && (head.readUInt32BE(16) < size.width || head.readUInt32BE(20) < size.height);
};

/**
 * Every frame the browser hands on for a tab, from now on. `cut()`: the frames since the last cut, as pixels, and `at`, when each was painted, ms;
 * `now()`: waits for a frame of the page as it stands (below); `stop()`: no more of them.
 *
 * Not every frame that is painted is handed on: while earlier ones are on their way to us and not yet
 * answered for, the browser drops the next ones, and it does not make up for them. On a busy machine that can be
 * the last frame of a motion, and then the last one here shows the rows still on their way, however long one
 * waits, although the browser has long painted them at rest. So what the page comes to is told by the last frame only after `now()`.
 */
export async function record(page) {
  const cdp = await page.context().newCDPSession(page);
  const shots = [];
  const film = async () => {
    await wholePage(page, cdp);
    await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  };
  let anew = 0;
  cdp.on('Page.screencastFrame', (f) => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    if (!isCut(f.data, page.viewportSize())) return void shots.push({ data: f.data, at: f.metadata.timestamp ?? 0, n: shots.length });
    // (Not at every one of them: the new film takes a moment to come.)
    if (Date.now() - anew < 250) return;
    anew = Date.now();
    cdp.send('Page.stopScreencast').then(film).catch(() => {});
  });
  await film();
  return {
    // (In the order they were painted: the browser makes the pictures side by side, and now and then hands on a
    // later one first.)
    cut() {
      const all = shots.splice(0).sort((p, q) => p.at - q.at || p.n - q.n);
      const files = all.map(({ data }) => Buffer.from(data, 'base64'));
      lately(files);
      return files.map((file, i) => Object.assign(decodePng(file), { at: all[i].at * 1000 }));
    },
    /**
     * Waits until a frame painted from now on is here, and with it the page as it stands. A small mark in the
     * bottom right corner of the window is given a colour it did not have, over and over until a frame shows it: a
     * frame is the whole window, so the rest of it is what the browser has on show there. The mark is a rule of a
     * style sheet, not an element: nothing in the page changes that our code or Gmail's could hear of.
     */
    async now() {
      let seen = shots.length;
      const mine = new Set();
      for (const end = Date.now() + 15_000; Date.now() < end; ) {
        const n = (marks = (marks % 200) + 1);
        mine.add(n);
        await page.evaluate((c) => {
          window.__mark ??= new CSSStyleSheet();
          if (!document.adoptedStyleSheets.includes(window.__mark)) document.adoptedStyleSheets.push(window.__mark);
          window.__mark.replaceSync(`html::after { content: ""; position: fixed; right: 0; bottom: 0; width: 8px; height: 8px; z-index: 2147483647; pointer-events: none; background: rgb(${c}, 90, 30); }`);
        }, n);
        for (const next = Date.now() + 300; Date.now() < next; await page.waitForTimeout(20)) {
          for (; seen < shots.length; seen++) {
            const png = decodePng(Buffer.from(shots[seen].data, 'base64'));
            const i = ((png.height - 4) * png.width + png.width - 4) * png.channels;
            if (mine.has(png.data[i]) && png.data[i + 1] === 90 && png.data[i + 2] === 30) return;
          }
        }
      }
      throw new Error('the browser hands on no frame of the page as it stands');
    },
    async stop() {
      await cdp.send('Page.stopScreencast').catch(() => {});
      await cdp.detach().catch(() => {});
    },
  };
}
