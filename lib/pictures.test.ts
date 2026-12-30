/**
 * The pictures of the package and of the README are the picture and nothing
 * else. A tool that makes or exports one may add data of its own to the file
 * (who made it, with what, when), and that would go out with every install.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FOLDERS = ['public', 'docs/brand', 'docs/screenshots'];
/** What a PNG is drawn from. Every other chunk says something about the file. */
const DRAWN = ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'];

/** The kinds of the chunks of a PNG, in the file's order. */
function chunks(png: Buffer): string[] {
  const kinds: string[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) kinds.push(png.toString('latin1', at + 4, at + 8));
  return kinds;
}

/** What a picture holds besides itself. */
function extras(path: string): string[] {
  const file = readFileSync(join(ROOT, path));
  if (path.endsWith('.png')) return chunks(file).filter((kind) => !DRAWN.includes(kind));
  return /<metadata\b/.test(file.toString('utf8')) ? ['metadata'] : [];
}

describe('the pictures', () => {
  const pictures = FOLDERS.flatMap((folder) => readdirSync(join(ROOT, folder)).map((name) => `${folder}/${name}`)).filter((path) => /\.(png|svg)$/.test(path));

  it('are the icons, the logo and the screenshots', () => {
    expect(pictures.length).toBeGreaterThanOrEqual(11);
  });

  it('hold nothing but the picture', () => {
    expect(pictures.flatMap((path) => extras(path).map((extra) => `${path}: ${extra}`))).toEqual([]);
  });

  it('would catch a chunk that is no part of the picture', () => {
    const chunk = (kind: string, body: Buffer): Buffer => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(body.length);
      return Buffer.concat([size, Buffer.from(kind, 'latin1'), body, Buffer.alloc(4)]);
    };
    const png = Buffer.concat([Buffer.alloc(8), chunk('IHDR', Buffer.alloc(13)), chunk('caBX', Buffer.from('who made it')), chunk('IDAT', Buffer.alloc(2)), chunk('IEND', Buffer.alloc(0))]);
    expect(chunks(png)).toEqual(['IHDR', 'caBX', 'IDAT', 'IEND']);
  });
});
