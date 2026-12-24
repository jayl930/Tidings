// What the browser really painted, frame by frame. What the page says of itself (its elements, their
// boxes, their styles) is the same in a frame that is painted empty and in the next one that is not: a row
// the browser leaves undrawn for one frame shows in nothing but the picture. So the pictures are looked at:
// every frame the browser hands on while something happens (the DevTools screencast, which is how a video of
// a tab is made), each read for how many lines of text stand in a part of it.
import zlib from 'node:zlib';

/** The pixels of a PNG as the browser writes its frames: 8 bits a channel, RGB or RGBA, not interlaced. */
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
  return { width, height, channels, data: out };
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

/**
 * Every frame the browser hands on for a tab, from now on. `cut()`: the frames since the last cut, as pixels;
 * `stop()`: no more of them.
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
    async stop() {
      await cdp.send('Page.stopScreencast').catch(() => {});
      await cdp.detach().catch(() => {});
    },
  };
}
