// What the browser really painted, frame by frame. What the page says of itself (its elements, their
// boxes, their styles) is the same in a frame that is painted empty and in the next one that is not: a row
// the browser leaves undrawn for one frame shows in nothing but the picture. So the pictures are looked at:
// every frame the browser hands on while something happens (the DevTools screencast, which is how a video of
// a tab is made), each read for how many lines of text stand in a part of it.
import zlib from 'node:zlib';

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
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = y * (stride + 1) + 1;
    const o = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[o + x - channels] : 0;
      const up = y ? out[o + x - stride] : 0;
      const upLeft = x >= channels && y ? out[o + x - stride - channels] : 0;
      let v = raw[line + x];
      if (filter === 1) v += left;
      else if (filter === 2) v += up;
      else if (filter === 3) v += (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const a = Math.abs(p - left);
        const b = Math.abs(p - up);
        const c = Math.abs(p - upLeft);
        v += a <= b && a <= c ? left : b <= c ? up : upLeft;
      }
      out[o + x] = v & 255;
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

/**
 * Every frame the browser hands on for a tab, from now on. `cut()`: the frames since the last cut, as pixels;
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
  cdp.on('Page.screencastFrame', (f) => {
    shots.push({ data: f.data, at: f.metadata.timestamp ?? 0, n: shots.length });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  return {
    // (In the order they were painted: the browser makes the pictures side by side, and now and then hands on a
    // later one first.)
    cut: () => shots.splice(0).sort((p, q) => p.at - q.at || p.n - q.n).map(({ data }) => decodePng(Buffer.from(data, 'base64'))),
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
