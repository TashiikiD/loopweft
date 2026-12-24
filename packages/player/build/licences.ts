// The licence notices that travel with what Loopweft builds: the one-file pages (template.ts) and the Studio.
// They are read from the packages whose code, styles or fonts really went into a build, so none is listed by hand.
import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin, Rollup } from 'vite';

/** Loopweft's own terms, as every copy of any part of it must carry them (LICENSE, "Notices"). */
export const OWN_NOTICE = [
  'This contains Loopweft (https://github.com/TashiikiD/loopweft).',
  'Required Notice: Copyright (c) 2026 Tashi D (https://github.com/TashiikiD/loopweft)',
  'Licensed under the PolyForm Noncommercial License 1.0.0: https://polyformproject.org/licenses/noncommercial/1.0.0',
  'Extra permissions, including to show and share exported files: https://github.com/TashiikiD/loopweft/blob/main/PERMISSIONS.md',
].join('\n');

/** The MIT licence's own words, for the packages that say they are under it but come without a copy. */
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** A person as package.json gives them (text or an object), by name alone. */
type Person = string | { name?: string };
const nameOf = (p: Person): string =>
  (typeof p === 'string' ? p : (p.name ?? '')).replace(/\s*[<(].*$/, '').trim();

/** The folder and name of the installed package a module belongs to; null for Loopweft's own files. */
function packageOf(id: string): { name: string; dir: string } | null {
  const file = (id.replaceAll('\0', '').split('?')[0] ?? '').replaceAll('\\', '/');
  const m = /^(.*\/node_modules\/)((?:@[^/]+\/)?[^/]+)\//.exec(file);
  if (!m || (m[2] as string).startsWith('.')) return null;
  return { name: m[2] as string, dir: `${m[1]}${m[2]}` };
}

/** Everything in the chunks that comes from installed packages, with each one's licence text, by name. */
export function thirdPartyNotices(chunks: readonly Rollup.RenderedChunk[]): string {
  const dirs = new Map<string, string>();
  for (const chunk of chunks)
    for (const [id, module] of Object.entries(chunk.modules)) {
      // A stylesheet leaves no script behind, but its rules and fonts are in the build.
      if (module.renderedLength === 0 && !/\.css(\?|$)/.test(id)) continue;
      const p = packageOf(id);
      if (p) dirs.set(p.name, p.dir);
    }
  return [...dirs]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, dir]) => {
      const about = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as {
        version: string;
        license?: string;
        author?: Person;
        contributors?: Person[];
      };
      const file = readdirSync(dir)
        .sort()
        .find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
      const title = `=== ${name} ${about.version} (${about.license ?? 'see below'}) ===`;
      if (file) return `${title}\n\n${readFileSync(`${dir}/${file}`, 'utf8').replace(/\r\n/g, '\n').trim()}`;
      // Only what the package says of itself: its people and its licence, never a made-up copyright line.
      const people = [about.author ?? '', ...(about.contributors ?? [])].map(nameOf).filter(Boolean);
      if (about.license !== 'MIT' || people.length === 0)
        throw new Error(`${name} has no licence file to pass on with a build.`);
      return `${title}\n\nThe package names its licence and its authors (${people.join(', ')}), but holds no licence file.\n\n${MIT}`;
    })
    .join('\n\n');
}

const notices = (chunks: readonly Rollup.RenderedChunk[]): string =>
  `${OWN_NOTICE}\n\nIt also contains the work of others, under these licences:\n\n${thirdPartyNotices(chunks)}\n`;

/** The notices as an element of a one-file page: text that a browser neither shows nor runs. */
export function noticesElement(chunks: readonly Rollup.RenderedChunk[]): string {
  const text = notices(chunks);
  if (/<\/script|<!--/i.test(text)) throw new Error('A licence text holds "</script" or "<!--".');
  return `<script type="text/plain" id="loopweft-licences">\n${text}</script>`;
}

/** Writes the notices beside a built app, as `licences.txt`. */
export function licencesPlugin(): Plugin {
  return {
    name: 'loopweft-licences',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((f): f is Rollup.OutputChunk => f.type === 'chunk');
      this.emitFile({ type: 'asset', fileName: 'licences.txt', source: notices(chunks) });
    },
  };
}
