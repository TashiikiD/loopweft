// A page's first picture, drawn until two in a row agree: a browser's first drawing can differ from every one
// after it by a few pixels (src/frame.ts). What the browser really draws is checked in
// apps/studio/e2e/export-pictures.spec.ts and export-video.spec.ts, which make the same files twice.
import { describe, expect, it } from 'vitest';
import { SETTLE_DRAWS, settle } from '../src/frame.ts';

/** A browser that draws these pictures in turn, the last one ever after. */
function browser(...pictures: number[][]) {
  let draws = 0;
  return {
    draw: () => new Uint32Array(pictures[Math.min(draws++, pictures.length - 1)] as number[]),
    get draws() {
      return draws;
    },
  };
}

describe('a page’s first picture', () => {
  it('is drawn twice when the two agree, and never again for that page', () => {
    const page = {};
    const steady = browser([1, 2, 3]);
    settle(page, steady.draw);
    expect(steady.draws).toBe(2);
    settle(page, steady.draw);
    expect(steady.draws).toBe(2);
    settle({}, steady.draw);
    expect(steady.draws).toBe(4);
  });

  it('is drawn again when the first differs from the second by one pixel', () => {
    const cold = browser([1, 2, 4], [1, 2, 3]);
    settle({}, cold.draw);
    expect(cold.draws).toBe(3);
  });

  it('is given up on after a few drawings that never agree', () => {
    let n = 0;
    settle({}, () => new Uint32Array([n++]));
    expect(n).toBe(SETTLE_DRAWS);
  });
});
