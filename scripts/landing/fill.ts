// Fills the landing page (site/index.html) from a map, and puts its script (page.js) inside it: the variables, links and sources its "Change one thing" map
// shows, and its list of references. A link or source the page could not show in full stops the build.
import { readFileSync } from 'node:fs';
import type { Project } from '../../packages/model/src/index.ts';

const plain = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** An APA reference as HTML: *italics*, and web addresses as links. */
const reference = (source: Project['sources'][number]): string =>
  `<li>${plain(source.apa)
    .replace(/\*([^*]+)\*/g, '<i>$1</i>')
    .replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}">${url}</a>`)}</li>`;

/** What the page's script draws, with short names to keep the page small. */
export function landingData(project: Project) {
  const optional = new Set(project.types.linkTypes.filter((t) => t.optional).map((t) => t.id));
  const colours = new Map(project.types.categories.map((c) => [c.id, c.colour]));
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  return {
    v: project.variables.map((v) => {
      const at = project.layout.positions[v.id];
      if (!at || !v.category) throw new Error(`Variable ${v.id} has no place or no category.`);
      return {
        id: v.id,
        n: v.label,
        m: v.mapLabel ?? v.label,
        x: Math.round(at.x),
        y: Math.round(at.y),
        c: colours.get(v.category),
        r: v.role,
      };
    }),
    l: project.links.map((l) => {
      if (l.sign !== '+' && l.sign !== '-') throw new Error(`Link ${l.id} has no known sign.`);
      if (!l.rationale || !l.citations?.length) throw new Error(`Link ${l.id} lacks a reason or a source.`);
      for (const c of l.citations) {
        if (!sources.get(c.source)?.label || !c.pages)
          throw new Error(`Link ${l.id} has an incomplete source.`);
      }
      return {
        id: l.id,
        a: l.from,
        b: l.to,
        p: l.sign === '+' ? 1 : 0,
        q: l.conditional ? 1 : 0,
        o: l.type && optional.has(l.type) ? 1 : 0,
        w: project.layout.bends?.[l.id] ?? 0.12,
        t: l.rationale,
        e: l.fields?.evidence,
        c: l.citations.map((c) => [c.source, c.pages]),
      };
    }),
    s: Object.fromEntries(project.sources.map((s) => [s.id, { n: s.label, d: s.doi }])),
  };
}

export function landingPage(template: string, project: Project): string {
  const fill = (page: string, slot: string, text: string): string => {
    if (page.split(slot).length !== 2) throw new Error(`The landing page needs ${slot} once.`);
    return page.replace(slot, () => text);
  };
  const data = JSON.stringify(landingData(project)).replace(/</g, '\\u003c');
  const script = readFileSync(new URL('./page.js', import.meta.url), 'utf8');
  const references = project.sources.map((s) => reference(s)).sort((a, b) => a.localeCompare(b, 'en'));
  return fill(
    fill(template, '/*SCRIPT*/', `\nconst DATA = ${data};\n${script}`),
    '{{sources}}',
    references.join('\n'),
  );
}
