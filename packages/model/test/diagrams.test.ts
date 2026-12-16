import { describe, expect, it } from 'vitest';
import { restoreStoryVisuals } from '../src/importers/story-visuals.ts';
import { CardDiagramSchema, checkStory, readProject, serializeProject } from '../src/index.ts';
import { repoFile, richProject } from './helpers.ts';

describe('audience visuals', () => {
  it('flags a changed cue without a visual change, and ignores a newly visible counter', () => {
    const p = richProject();
    const first = p.story.scenes[0]?.steps[0];
    const next = p.story.scenes[0]?.steps[1];
    if (!first || !next) throw new Error('Expected two steps');
    next.map = { ...first.map, show: true, opacity: 1 };
    next.overlays = structuredClone(first.overlays);
    next.label = 'The next point';
    next.cue = 'Tell the next part of the story';
    const repeated = () => checkStory(p).filter((x) => x.code === 'unchangedStep');
    expect(repeated()[0]?.message).toContain('S1.2 repeats the map and overlays of S1.1');
    next.overlays.push({ type: 'cards', diagram: { kind: 'counter' }, items: [{ title: '5' }] });
    expect(repeated()).toEqual([]);
  });
  it('rejects dangling node references and self-links', () => {
    for (const edges of [[[0, 2, '+']], [[0, 0, '-']]]) {
      expect(CardDiagramSchema.safeParse({ kind: 'radial', nodes: ['A', 'B'], edges }).success).toBe(false);
    }
  });
  it('regenerates the public diagrams from the map, public content and cited relationships', () => {
    const text = repoFile('examples/polycrisis.loopweft');
    const read = readProject(text);
    if (!read.ok) throw new Error('Example did not parse');
    const example = read.project;
    for (const s of example.story.scenes)
      for (const t of s.steps) t.overlays = t.overlays.filter((o) => o.type !== 'cards' || !o.diagram);
    expect(checkStory(example).filter((x) => x.code === 'unchangedStep')).toHaveLength(4);
    restoreStoryVisuals(example);
    expect(serializeProject(example)).toBe(text);
    const visuals = example.story.scenes.flatMap((s) =>
      s.steps.flatMap((t) => t.overlays.filter((o) => o.type === 'cards' && o.diagram)),
    );
    expect(visuals).toHaveLength(23);
    const card = (s: string, t: string) =>
      example.story.scenes
        .find((x) => x.id === s)
        ?.steps.find((x) => x.id === t)
        ?.overlays.find((o) => o.type === 'cards');
    expect(card('S02', '2')?.items).toHaveLength(6);
    expect(card('S05', '6a')?.items[0]?.title).toBe('342');
    const ring = card('S06', '2')?.diagram;
    if (ring?.kind !== 'radial') throw new Error('Missing trap relationships');
    expect(ring.nodes).toHaveLength(14);
    expect(ring.edges).toHaveLength(87);
    expect(ring.edges.filter((e) => e[2] === '-')).toHaveLength(6);
    expect(new Set(ring.edges.map(([a, b]) => `${a}-${b}`)).size).toBe(87);
  });
});
