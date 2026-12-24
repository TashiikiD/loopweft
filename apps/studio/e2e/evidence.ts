// Evidence for a check that two exports are the same bytes: when they are not, both are saved (in the review
// folder, LOOPWEFT_REVIEW, which CI keeps as the run's "screens-<system>" artifact), so a difference that comes
// and goes (as PNG pictures once did on slow macOS runners) can be looked at afterwards rather than guessed at.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REVIEW = process.env.LOOPWEFT_REVIEW ? resolve(process.env.LOOPWEFT_REVIEW) : null;

/**
 * Whether two files are the same bytes. If not, and there is a folder to keep them in, both are written to its
 * `mismatch/` folder as `<name>-a<ext>` and `<name>-b<ext>`, and the paths are logged.
 */
export function sameBytes(
  name: string,
  a: Uint8Array,
  b: Uint8Array,
  folder: string | null = REVIEW,
): boolean {
  if (Buffer.from(a).equals(Buffer.from(b))) return true;
  if (folder) {
    const dir = join(folder, 'mismatch');
    mkdirSync(dir, { recursive: true });
    const dot = name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    const files = [join(dir, `${stem}-a${ext}`), join(dir, `${stem}-b${ext}`)];
    writeFileSync(files[0] as string, a);
    writeFileSync(files[1] as string, b);
    console.log(`Not the same bytes (${a.length} and ${b.length}); both kept: ${files.join(', ')}`);
  }
  return false;
}

interface GifFrame {
  /** Hundredths of a second from the start. */
  at: number;
  /** Where it is drawn: x, y, width, height. */
  rect: [number, number, number, number];
  /** All of its bytes: its delay, place, colours and pixels. */
  bytes: Uint8Array;
}

/** A GIF's frames, each with the bytes that make it. */
function gifFrames(file: Uint8Array): GifFrame[] {
  const u8 = (at: number) => {
    const value = file[at];
    if (value === undefined) throw new Error(`The GIF ends early, at byte ${file.length}.`);
    return value;
  };
  const u16 = (at: number) => u8(at) | (u8(at + 1) << 8);
  /** The size of a colour table, from the flags that say whether there is one. */
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  /** The end of a run of data blocks: each says its length, and an empty one closes it. */
  const blocksEnd = (from: number) => {
    let at = from;
    while (u8(at) !== 0) at += u8(at) + 1;
    return at + 1;
  };
  const frames: GifFrame[] = [];
  let at = 13 + table(u8(10));
  // The file's own colours, which belong to any frame that brings none (as the first does).
  const shared = file.subarray(13, at);
  let start = at;
  let time = 0;
  let delay = 0;
  while (u8(at) !== 0x3b) {
    if (u8(at) === 0x21) {
      // An extension: the graphic control before a frame holds its delay; any other is passed over.
      if (u8(at + 1) === 0xf9) {
        start = at;
        delay = u16(at + 4);
      }
      at = blocksEnd(at + 2);
    } else if (u8(at) === 0x2c) {
      const rect: GifFrame['rect'] = [u16(at + 1), u16(at + 3), u16(at + 5), u16(at + 7)];
      const own = table(u8(at + 9));
      at = blocksEnd(at + 10 + own + 1);
      const bytes = file.subarray(start, at);
      frames.push({ at: time, rect, bytes: own ? bytes : Buffer.concat([shared, bytes]) });
      time += delay;
      delay = 0;
      start = at;
    } else throw new Error(`Byte ${at} of the GIF starts no block.`);
  }
  return frames;
}

/**
 * Where two GIFs first differ, in words: the frame (from 1, as the file holds them: a held one counts once), its
 * time and its place in each, and how many frames differ in all.
 */
export function gifsApart(a: Uint8Array, b: Uint8Array): string {
  const [x, y] = [gifFrames(a), gifFrames(b)];
  const counts = `${x.length} and ${y.length} frames`;
  const apart: number[] = [];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const [p, q] = [x[i], y[i]];
    if (!p || !q || !Buffer.from(p.bytes).equals(Buffer.from(q.bytes))) apart.push(i);
  }
  const first = apart[0];
  if (first === undefined) return `${counts}, all the same: only the bytes around them differ`;
  const place = (frame: GifFrame | undefined) =>
    frame
      ? `at ${(frame.at / 100).toFixed(2)} s, ${frame.rect[2]} × ${frame.rect[3]} at ${frame.rect[0]}, ${frame.rect[1]}`
      : 'not there';
  return `${counts}; the first to differ is frame ${first + 1} (${place(x[first])}; ${place(y[first])}); ${apart.length} differ in all`;
}
