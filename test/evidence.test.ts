// The export tests' evidence on a byte mismatch (apps/studio/e2e/evidence.ts): two pictures that should be the
// same bytes and are not are both kept for the review; the same bytes keep nothing. Two GIFs that differ are told
// apart by the first frame that does.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GifWriter } from '@loopweft/export';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { gifsApart, sameBytes } from '../apps/studio/e2e/evidence.ts';

const dir = mkdtempSync(join(tmpdir(), 'loopweft-evidence-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('evidence of a byte mismatch', () => {
  it('keeps both files when they differ, and nothing when they are the same', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(sameBytes('same.png', new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]), dir)).toBe(true);
      expect(existsSync(join(dir, 'mismatch'))).toBe(false);

      expect(sameBytes('png-cli-S05.6b.png', new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]), dir)).toBe(
        false,
      );
      expect(readdirSync(join(dir, 'mismatch')).sort()).toEqual([
        'png-cli-S05.6b-a.png',
        'png-cli-S05.6b-b.png',
      ]);
      expect([...readFileSync(join(dir, 'mismatch', 'png-cli-S05.6b-a.png'))]).toEqual([1, 2, 3]);
      expect([...readFileSync(join(dir, 'mismatch', 'png-cli-S05.6b-b.png'))]).toEqual([1, 2, 4]);
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/^Not the same bytes \(3 and 3\); both kept: /));

      // With no folder to keep them in, it only answers.
      expect(sameBytes('x.png', new Uint8Array([1]), new Uint8Array([2]), null)).toBe(false);
    } finally {
      log.mockRestore();
    }
  });
});

describe('where two GIFs differ', () => {
  const [W, H] = [24, 16];
  /** A GIF of a dark screen with a dot at each `x`, one frame each; null holds the frame before. */
  const gif = (dots: ({ x: number; level?: number } | null)[]) => {
    const writer = new GifWriter(W, H, 10);
    const parts: Uint8Array[] = [];
    for (const dot of dots) {
      if (!dot) {
        parts.push(...writer.add(null));
        continue;
      }
      const rgba = new Uint8Array(W * H * 4).fill(255);
      for (let i = 0; i < W * H; i++) rgba.set([10, 20, 30], i * 4);
      rgba[(5 * W + dot.x) * 4] = dot.level ?? 200;
      parts.push(...writer.add(rgba));
    }
    return new Uint8Array(Buffer.concat([...parts, ...writer.finish()]));
  };

  it('names the first frame that differs, its time and its place', () => {
    const plain = gif([{ x: 2 }, null, null, { x: 6 }, { x: 9 }]);
    expect(gifsApart(plain, plain)).toBe('3 and 3 frames, all the same: only the bytes around them differ');
    // The very first frame, a shade off, as a browser's first drawing once was.
    expect(gifsApart(plain, gif([{ x: 2, level: 230 }, null, null, { x: 6 }, { x: 9 }]))).toMatch(
      /^3 and 3 frames; the first to differ is frame 1 \(at 0\.00 s, 24 × 16 at 0, 0; at 0\.00 s, 24 × 16 at 0, 0\); /,
    );
    // A later one: after the held frame, three tenths of a second in.
    expect(gifsApart(plain, gif([{ x: 2 }, null, null, { x: 7 }, { x: 9 }]))).toBe(
      '3 and 3 frames; the first to differ is frame 2 (at 0.30 s, 5 × 1 at 2, 5; at 0.30 s, 6 × 1 at 2, 5); 2 differ in all',
    );
    // One that ends sooner.
    expect(gifsApart(plain, gif([{ x: 2 }, null, null, { x: 6 }]))).toBe(
      '3 and 2 frames; the first to differ is frame 3 (at 0.40 s, 4 × 1 at 6, 5; not there); 1 differ in all',
    );
  });
});
