// The two smaller examples: valid, cited throughout, and in the canonical form the editors write.
import { describe, expect, it } from 'vitest';
import { checkProject, readProject, serializeProject } from '../src/index.ts';
import { repoFile } from './helpers.ts';

describe.each([
  ['kelp-forest', 17, 22, []],
  // How the forest responds to more CO2 is not settled, so that link has no sign.
  ['amazon-rainfall', 28, 49, ['unknownSign']],
])('the %s example', (name, variables, links, warnings) => {
  const text = repoFile(`examples/${name}.loopweft`);
  const read = readProject(text);
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const { project } = read;

  it('is valid, in canonical form, with no warnings but the ones meant', () => {
    expect(serializeProject(project)).toBe(text);
    expect([project.variables.length, project.links.length]).toEqual([variables, links]);
    expect(checkProject(project).map((i) => i.code)).toEqual(warnings);
  });

  it('says for every link what it rests on', () => {
    for (const l of project.links) {
      expect(l.citations.length, l.id).toBeGreaterThan(0);
      expect(l.rationale, l.id).toBeTruthy();
      expect(['source', 'reading'], l.id).toContain(l.fields?.basis);
    }
  });
});
