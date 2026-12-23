import { describe, expect, it } from 'vitest';
import { locatorText } from '../src/index.ts';

describe('locatorText', () => {
  it.each([
    ['4', 'p. 4'],
    ['e11', 'p. e11'],
    ['S4', 'p. S4'],
    ['xiv', 'p. xiv'],
  ])('writes one page, %s, with p.', (pages, text) => {
    expect(locatorText(pages)).toBe(text);
  });

  it.each([
    ['559–560', 'pp. 559–560'],
    ['11-12', 'pp. 11-12'],
    ['1, 4', 'pp. 1, 4'],
    ['S23–S29', 'pp. S23–S29'],
    ['ix–xii', 'pp. ix–xii'],
    ['3 and 7', 'pp. 3 and 7'],
  ])('writes several pages, %s, with pp.', (pages, text) => {
    expect(locatorText(pages)).toBe(text);
  });

  it.each([
    'Abstract',
    'Table 2',
    'Figures 2–3',
    'Results, para. 3',
    'Data-availability statement',
    'IV',
    'Civil',
    'p. 4',
    'pp. 4–5',
  ])('leaves %s, which is not a page number, as it is written', (pages) => {
    expect(locatorText(pages)).toBe(pages);
  });
});
