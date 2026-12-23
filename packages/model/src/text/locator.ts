// How a citation's place in its source reads, wherever a citation is written out: on slides, in the presenter
// console, in the Studio, and in the command line's answers.

/** One page number as sources print them: 7, e11, S4, 12a, or a preface's xiv. */
const PAGE = /^(?:[a-z]?\d+[a-z]?|(?=[ivxlc])(?:xc|xl|l?x{0,3}|c{1,3})(?:ix|iv|v?i{0,3}))$/i;

/** Roman page numbers are lower-case; "IV" is as likely a section, so it is left as it is written. */
const isPage = (part: string) => PAGE.test(part) && (/\d/.test(part) || part === part.toLowerCase());

/**
 * A citation's `pages` as people read it: "p. 4", "pp. 4–5", "pp. 1, 4". A locator that is not made of page
 * numbers ("Abstract", "Table 2", "Results, para. 3") stands as it is written, never called a page.
 */
export function locatorText(pages: string): string {
  const parts = pages.trim().split(/\s*(?:[–—,;&-]|\band\b)\s*/);
  if (!parts.every(isPage)) return pages;
  return `${parts.length > 1 ? 'pp.' : 'p.'} ${pages}`;
}
