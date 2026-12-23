// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrivingMarks, BADGE_R, badgeOffset, distanceToPolygon } from '@loopweft/layout';
import { ManualClock, Motion } from '@loopweft/motion';
import { describe, expect, it } from 'vitest';
import { citationLine, MapView, StoryView, schedule, storyPositions } from '../src/index.ts';
import { example, stepAt } from './helpers.ts';

const project = example();

// A path, not a URL: under jsdom the global URL is jsdom's, which Node's file functions refuse.
const STYLESHEET = join(dirname(fileURLToPath(import.meta.url)), '../src/render.css');

/**
 * The stage's stylesheet in the document, each theme colour written out so that jsdom can resolve
 * `currentColor` through the cascade. Returns a function that takes it out again.
 */
function addStylesheet(colours: Record<string, string>): () => void {
  const style = document.createElement('style');
  style.textContent = readFileSync(STYLESHEET, 'utf8').replace(
    /var\(--lw-([a-z-]+)\)/g,
    (token, name: string) => colours[name] ?? token,
  );
  document.head.append(style);
  return () => style.remove();
}

function mapView() {
  const clock = new ManualClock();
  const motion = new Motion(clock);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const view = new MapView(host, { project, motion });
  return { clock, motion, host, view };
}

/** An element's inline opacity; unset reads as 1. */
const opacity = (el: Element | null | undefined) => {
  const value = (el as HTMLElement | null)?.style.opacity;
  if (value === undefined) return Number.NaN;
  return value === '' ? 1 : Number(value);
};
const q = (root: ParentNode, selector: string) => root.querySelector(selector);

describe('the map view', () => {
  it('draws every variable, link, loop badge and group halo, hidden until a step shows them', () => {
    const { host } = mapView();
    expect(host.querySelectorAll('.node')).toHaveLength(41);
    expect(host.querySelectorAll('.edge')).toHaveLength(132);
    expect(host.querySelectorAll('.loop-badge')).toHaveLength(18);
    expect(host.querySelectorAll('.map-cluster')).toHaveLength(7);
    expect(host.querySelectorAll('.map-label')).toHaveLength(41);
    expect(host.querySelectorAll('.edge.style-dotted.flagged .edge-flag')).toHaveLength(
      project.links.filter((l) => l.type === 'side_effect').length,
    );
    expect(host.querySelectorAll('.node.response .node-ring')).toHaveLength(5);
    for (const node of host.querySelectorAll('.node')) expect(opacity(node)).toBe(0);
  });

  it('gives each view its own SVG ids, so two maps can share a page', () => {
    const a = mapView().host;
    const b = mapView().host;
    const ids = (host: HTMLElement) => [...host.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids(a).length).toBeGreaterThan(3);
    expect(ids(a).filter((id) => ids(b).includes(id))).toEqual([]);
  });

  it('shows a step at once: levels, labels and camera', () => {
    const { host, view } = mapView();
    const r = view.apply(stepAt(project, 'S04.2').map, 'instant');
    const node = (id: string) => q(host, `.node[data-id="${id}"]`);
    const levels = { hidden: 0, ghost: 0.13, dim: 0.32, normal: 0.88, focus: 1, active: 1 };
    for (const [id, level] of r.nodeLevel) expect(opacity(node(id)), id).toBe(levels[level]);
    expect(r.nodeLevel.get('geopolitical_conflict')).toBe('focus');
    expect(opacity(q(host, '.edge[data-id="E022"]'))).toBeGreaterThan(0.8);
    for (const [id, el] of [...host.querySelectorAll<HTMLElement>('.map-label')].map(
      (el, i) => [[...view.graph.nodes.keys()][i], el] as const,
    )) {
      expect(opacity(el), id).toBe(r.labels.has(id as string) ? 1 : 0);
    }
    expect(q(host, '.map-camera')?.getAttribute('transform')).toMatch(/^translate\(.+\) scale\(.+\)$/);
  });

  it('names categories in words beneath the labels, and stops, without playing the step again', () => {
    const { clock, host, view } = mapView();
    view.apply(stepAt(project, 'S00.1').map, 'instant');
    const label = q(host, '.map-label:nth-child(1)') as HTMLElement;
    const lines = () =>
      [...label.children].map((c) => [c.className, (c as HTMLElement).hidden, c.textContent]);
    const first = [...view.graph.nodes.values()][0];
    const category = project.types.categories.find(
      (c) => c.id === project.variables.find((v) => v.id === first?.id)?.category,
    );
    expect(opacity(label)).toBe(0);
    view.setCategoryWords(true);
    expect(view.categoryWords).toBe(true);
    clock.advance(1);
    expect(opacity(label)).toBe(1);
    expect(lines()).toEqual([
      ['map-label-text', false, first?.label],
      ['map-label-category', false, category?.name],
    ]);
    // A new step keeps the mode.
    view.apply(stepAt(project, 'S01.1').map, 'instant');
    expect(host.querySelectorAll('.map-label-category:not([hidden])').length).toBeGreaterThan(0);
    view.setCategoryWords(false);
    clock.advance(1);
    expect(host.querySelectorAll('.map-label-category:not([hidden])')).toHaveLength(0);
    expect(label.querySelector('.map-label-category')?.textContent).toBe('');
  });

  it('names categories at once while the motion is paused', () => {
    const { motion, host, view } = mapView();
    view.apply(stepAt(project, 'S00.1').map, 'instant');
    motion.setPaused(true);
    // No frame passes: a paused fade would never end.
    view.setCategoryWords(true);
    const shown = [...host.querySelectorAll('.map-label-category:not([hidden])')];
    expect(shown.length).toBeGreaterThan(0);
    for (const line of shown) {
      expect(opacity(line)).toBe(1);
      expect(opacity(line.parentElement)).toBe(1);
    }
    view.setCategoryWords(false);
    expect(host.querySelectorAll('.map-label-category:not([hidden])')).toHaveLength(0);
  });

  it('fades the category line in and out under a label already on show', () => {
    const { clock, host, view } = mapView();
    view.apply(stepAt(project, 'S01.1').map, 'instant');
    view.setCategoryWords(true);
    // A label on show before the mode came on (one that appears with it is still at 0).
    const label = [...host.querySelectorAll<HTMLElement>('.map-label')].find(
      (l) => opacity(l) === 1 && !(l.querySelector('.map-label-category') as HTMLElement).hidden,
    );
    if (!label) throw new Error('S01.1 shows labels');
    const line = label.querySelector('.map-label-category') as HTMLElement;
    expect(opacity(line)).toBe(0);
    clock.advance(0.15);
    expect(opacity(line)).toBeGreaterThan(0);
    expect(opacity(line)).toBeLessThan(1);
    clock.advance(0.2);
    expect(opacity(line)).toBe(1);
    view.setCategoryWords(false);
    clock.advance(0.15);
    // Still there while it fades, then gone; the label stays.
    expect(line.hidden).toBe(false);
    expect(opacity(line)).toBeGreaterThan(0);
    expect(opacity(line)).toBeLessThan(1);
    clock.advance(0.2);
    expect(line.hidden).toBe(true);
    expect(opacity(label)).toBe(1);
  });

  it('plays a forward step: the new link traces, a pulse travels it, the trend lands with it', () => {
    const { clock, host, view } = mapView();
    view.apply(stepAt(project, 'S04.1').map, 'instant');
    view.apply(stepAt(project, 'S04.2').map, 'smooth');
    // E022 is conditional, so it is dashed where lit: it traces through a growing mask, keeping its dashes.
    const line = q(host, '.edge[data-id="E022"] .edge-line') as SVGPathElement;
    expect(line.classList.contains('dashed')).toBe(true);
    expect(line.getAttribute('mask')).toMatch(/^url\(#lw\d+-trace-\d+\)$/);
    const trend = q(host, '.node[data-id="energy_price_shocks"] .node-trend');
    expect(opacity(trend)).toBe(0);
    clock.advance(2);
    expect(view.pulseLayer.querySelectorAll('.pulse').length).toBe(1);
    expect(q(host, '.edge[data-id="E022"]')?.classList.contains('carrying')).toBe(true);
    clock.advance(4);
    expect(line.hasAttribute('mask')).toBe(false);
    expect(host.querySelectorAll('mask')).toHaveLength(0);
    expect(opacity(trend)).toBe(1);
    expect(trend?.getAttribute('class')).toBe('node-trend up');
    expect(view.pulseLayer.childElementCount).toBe(0);
    expect(q(host, '.edge[data-id="E022"]')?.classList.contains('carrying')).toBe(false);
  });

  it('lands a step that is still moving before the next one starts', () => {
    const { clock, host, view } = mapView();
    view.apply(stepAt(project, 'S05.7').map, 'instant');
    view.apply(stepAt(project, 'S05.8').map, 'smooth');
    clock.advance(1.2);
    const masks = [...host.querySelectorAll('mask')].map((m) => m.id);
    expect(masks.length).toBeGreaterThan(0);
    view.apply(stepAt(project, 'S05.9').map, 'smooth');
    // Nothing of the landed step is left in flight: its trace masks are gone, and no pulse or ring remains.
    expect(masks.filter((id) => host.querySelector(`#${id}`))).toEqual([]);
    expect(view.pulseLayer.childElementCount).toBe(0);
    clock.advance(12);
    expect(view.pulseLayer.childElementCount).toBe(0);
    expect(host.querySelectorAll('mask')).toHaveLength(0);
  });

  it('puts each ▲/▼ badge where its own links leave it clear, not always at the upper right', () => {
    const { host, view } = mapView();
    const corners = [...host.querySelectorAll('.node[data-id]')].map((node) => {
      const id = node.getAttribute('data-id') as string;
      const at = badgeOffset(view.graph, id);
      expect(node.querySelector('.node-trend')?.getAttribute('transform')).toBe(`translate(${at.x} ${at.y})`);
      return at.x > 0 && at.y < 0 ? 'upper right' : 'elsewhere';
    });
    // Some keep the upper right; some, whose links arrive there, do not.
    expect(corners).toContain('upper right');
    expect(corners).toContain('elsewhere');
    // No badge covers an arrowhead or bar arriving at its variable, unless every corner would (a hub such as
    // Climate heating), nor another badge.
    const centres = [...view.graph.nodes.values()].map((n) => {
      const at = badgeOffset(view.graph, n.id);
      return { x: n.x + at.x, y: n.y + at.y };
    });
    for (const n of view.graph.nodes.values()) {
      const marks = arrivingMarks(view.graph, n.id);
      const covers = (at: { x: number; y: number }) =>
        marks.some((m) => distanceToPolygon(m, { x: n.x + at.x, y: n.y + at.y }) < BADGE_R);
      if (covers(badgeOffset(view.graph, n.id))) {
        const d = n.r + 6;
        for (const at of [
          { x: d, y: -d },
          { x: -d, y: -d },
          { x: d, y: d },
          { x: -d, y: d },
        ])
          expect(covers(at), `${n.id} has a clear corner`).toBe(true);
      }
    }
    for (const [i, a] of centres.entries())
      for (const b of centres.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * BADGE_R);
  });

  it('pops new loop badges in once their loop has traced', () => {
    const { clock, host, view } = mapView();
    view.apply(stepAt(project, 'S05.1').map, 'instant');
    view.apply(stepAt(project, 'S05.2').map, 'smooth');
    const badge = q(host, '.loop-badge[data-id="R7"]');
    expect(opacity(badge)).toBe(0);
    clock.advance(5);
    expect(opacity(badge)).toBe(1);
  });

  it('names a loop by its own name beside its badge; its archetype is in the badge’s tooltip', () => {
    const { host } = mapView();
    // R10 and R14 follow one archetype; their names tell them apart.
    const names = [...host.querySelectorAll('.map-loop-name')].map((el) => el.textContent);
    expect(names).toContain('Deepening divides');
    expect(names).toContain('Divides erode cooperation');
    expect(names).not.toContain('Deepening Divides');
    expect(q(host, '.loop-badge[data-id="R10"] > title')?.textContent).toBe(
      'R10: Deepening divides (Deepening Divides (Success to the Successful))',
    );
    expect(q(host, '.loop-badge[data-id="R1"] > title')?.textContent).toBe(
      'R1: Food insecurity and livelihoods',
    );
  });

  it('lets the pointer, the keyboard and screen readers reach only the loop badges on show', () => {
    const { clock, host, view } = mapView();
    const badge = q(host, '.loop-badge[data-id="R7"]') as SVGGElement;
    const key = q(host, '.map-loop-key[data-detail^="R7:"]') as HTMLElement;
    // Hidden at first: no pointer, no keyboard stop, nothing said.
    expect(badge.style.pointerEvents).toBe('none');
    expect(key.hidden).toBe(true);
    view.apply(stepAt(project, 'S05.1').map, 'instant');
    expect(badge.style.pointerEvents).toBe('none');
    // The step that pops it in.
    view.apply(stepAt(project, 'S05.2').map, 'smooth');
    clock.advance(5);
    expect(badge.style.pointerEvents).toBe('auto');
    expect(key.hidden).toBe(false);
    expect(key.tabIndex).toBe(0);
    expect(key.getAttribute('role')).toBe('img');
    expect(key.getAttribute('aria-label')).toBe(q(host, '.loop-badge[data-id="R7"] > title')?.textContent);
    key.focus();
    expect(document.activeElement).toBe(key);
    // Back to a step without it.
    view.apply(stepAt(project, 'S05.1').map, 'smooth');
    expect(badge.style.pointerEvents).toBe('none');
    expect(key.hidden).toBe(true);
    // One stop per badge, each hidden while its badge is.
    expect(host.querySelectorAll('.map-loop-key')).toHaveLength(18);
  });

  it('says a loop’s archetype through its badge’s keyboard stop', () => {
    const { host } = mapView();
    expect(q(host, '.map-loop-key[data-detail^="R10:"]')?.getAttribute('aria-label')).toBe(
      'R10: Deepening divides (Deepening Divides (Success to the Successful))',
    );
  });

  it('keeps soft pulses wandering a held step, and stops them on the next step', () => {
    const { clock, view } = mapView();
    view.apply(stepAt(project, 'S00.1').map, 'instant');
    let seen = 0;
    for (let i = 0; i < 60; i++) {
      clock.advance(0.25);
      seen = Math.max(seen, view.pulseLayer.querySelectorAll('.pulse.soft').length);
    }
    expect(seen).toBeGreaterThan(0);
    view.apply(stepAt(project, 'S01.1').map, 'instant');
    expect(view.pulseLayer.childElementCount).toBe(0);
    clock.advance(10);
    expect(view.pulseLayer.childElementCount).toBe(0);
  });

  it('stops the walks of an unchecked step with no time between them, rather than calling itself forever', () => {
    const { clock, view } = mapView();
    const map = stepAt(project, 'S00.1').map;
    const ambient = map.ambient;
    if (!ambient) throw new Error('S00.1 has no ambient walks');
    view.apply({ ...map, ambient: { ...ambient, every: [0, 0] } }, 'instant');
    let seen = 0;
    expect(() => {
      for (let i = 0; i < 40; i++) {
        clock.advance(0.25);
        seen = Math.max(seen, view.pulseLayer.querySelectorAll('.pulse.soft').length);
      }
    }).not.toThrow();
    // The first walk goes; none follows it.
    expect(seen).toBeGreaterThan(0);
    expect(view.pulseLayer.childElementCount).toBe(0);
  });

  it('holds everything while paused, and lands it on skip', () => {
    const { clock, motion, host, view } = mapView();
    view.apply(stepAt(project, 'S04.1').map, 'instant');
    view.apply(stepAt(project, 'S04.2').map, 'smooth');
    motion.setPaused(true);
    const trend = q(host, '.node[data-id="energy_price_shocks"] .node-trend');
    clock.advance(10);
    expect(opacity(trend)).toBe(0);
    motion.landAll();
    expect(opacity(trend)).toBe(1);
  });

  it('agrees with the schedule on how long a step takes', () => {
    const { view } = mapView();
    const prev = view.apply(stepAt(project, 'S09.1').map, 'instant');
    const next = view.apply(stepAt(project, 'S09.2').map, 'smooth');
    const plan = schedule(view.graph, view.loops, prev, next, stepAt(project, 'S09.2').map);
    expect(plan.pulses.length).toBeGreaterThan(0);
    expect(plan.duration).toBeGreaterThan(2);
  });
});

describe('the story view', () => {
  it('plays the whole story forward and back without leaving anything behind', () => {
    const clock = new ManualClock();
    const motion = new Motion(clock);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const story = new StoryView(host, { project, motion });
    const positions = storyPositions(project);
    expect(positions).toHaveLength(70);
    expect(positions[3]?.key).toBe('S01.3');
    story.show(0, 0, 'instant');
    for (const p of positions.slice(1)) {
      story.show(p.scene, p.step, 'smooth');
      clock.advance(0.5);
    }
    for (const p of positions.slice(0, -1).reverse()) story.show(p.scene, p.step, 'quick');
    motion.landAll();
    expect(story.position).toEqual({ scene: 0, step: 0 });
    expect(host.querySelectorAll('.title-page')).toHaveLength(1);
    expect(host.querySelectorAll('.statement, .cards, .legend')).toHaveLength(0);
  });

  it('shows every step at once with nothing left moving, but the timer of a held step’s wandering pulses', () => {
    // A still (an export) is the stage at the moment a step is shown at once; anything still moving would be
    // drawn half way. Each step is shown after the one before it, as in a talk.
    const clock = new ManualClock();
    const motion = new Motion(clock);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const story = new StoryView(host, { project, motion });
    const moving: string[] = [];
    for (const p of storyPositions(project)) {
      story.show(p.scene, p.step, 'instant');
      const step = project.story.scenes[p.scene]?.steps[p.step];
      const allowed = step?.map.ambient && step.map.show !== false ? 1 : 0;
      if (motion.active > allowed || motion.busy > 0) moving.push(`${p.key}: ${motion.active}`);
    }
    expect(moving).toEqual([]);
    story.dispose();
    motion.dispose();
    host.remove();
  });

  it('settles every step played as the talk plays it, leaving only the wandering pulses (a video’s hold)', () => {
    const clock = new ManualClock();
    const motion = new Motion(clock);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const story = new StoryView(host, { project, motion });
    const settled: string[] = [];
    let wandering = 0;
    for (const p of storyPositions(project)) {
      story.show(p.scene, p.step, 'smooth');
      let frames = 0;
      while (motion.busy > 0 && frames < 30 * 60) {
        clock.tick(1 / 30);
        frames++;
      }
      settled.push(motion.busy === 0 ? 'settled' : `${p.key} still moving after a minute`);
      // Held on: nothing but idle timelines starts again.
      clock.advance(5, 30);
      expect(motion.busy, p.key).toBe(0);
      if (motion.active > 0) wandering++;
    }
    expect(new Set(settled)).toEqual(new Set(['settled']));
    expect(wandering).toBeGreaterThan(0);
    story.dispose();
    motion.dispose();
    host.remove();
  });

  it('numbers captions by the scenes that show one, from 1', () => {
    const motion = new Motion(new ManualClock());
    const host = document.createElement('div');
    document.body.appendChild(host);
    // Without the uncaptioned title scene, the first scene is still 01 (its place in the story would say 00).
    const story = new StoryView(host, {
      project: { ...project, story: { scenes: project.story.scenes.slice(1) } },
      motion,
    });
    story.show(0, 0, 'instant');
    expect(host.querySelector('.caption-kicker')?.textContent).toBe(`01 · ${project.story.scenes[1]?.title}`);
    // A scene without a number shows its title alone.
    const step = stepAt(project, 'S01.1');
    story.showStep({ title: 'Untitled draft' }, undefined, step, 'instant');
    expect(host.querySelector('.caption-kicker')?.textContent).toBe('Untitled draft');
    story.dispose();
    motion.dispose();
    host.remove();
  });

  it('shows the scene caption, statements, cards and the legend where a step lists them', () => {
    const motion = new Motion(new ManualClock());
    const host = document.createElement('div');
    document.body.appendChild(host);
    const story = new StoryView(host, { project, motion });
    const at = (key: string) => {
      const p = storyPositions(project);
      const scene = project.story.scenes.findIndex((s) => s.id === key.split('.')[0]);
      const step = Number(key.split('.')[1]) - 1;
      expect(p.some((x) => x.scene === scene && x.step === step)).toBe(true);
      story.show(scene, step, 'instant');
    };
    at('S01.1');
    const caption = host.querySelector('.caption');
    expect(caption?.textContent).toContain('01 · ');
    expect(caption?.hasAttribute('data-reserve')).toBe(true);

    const kinds = (key: string) => {
      at(key);
      return stepAt(project, key).overlays.map((o) => o.type);
    };
    // Find steps that list each overlay type, and check each shows.
    for (const type of ['statement', 'cards', 'legend'] as const) {
      const key = storyPositions(project)
        .map((p) => `${project.story.scenes[p.scene]?.id}.${p.step + 1}`)
        .find((k) => stepAt(project, k).overlays.some((o) => o.type === type));
      expect(key, type).toBeDefined();
      expect(kinds(key as string)).toContain(type);
      const el = host.querySelector(`.overlay-${type} .${type === 'cards' ? 'cards' : type}`);
      expect(el, `${type} on ${key}`).not.toBeNull();
      expect(opacity(el)).not.toBe(0);
    }
  });

  it('marks an unknown sign with its own ring on the map and in the legend, never the arrowhead of +', () => {
    const unsettled = structuredClone(project);
    const link = unsettled.links.find((l) => l.sign === '+');
    if (!link) throw new Error('no + link');
    const legendOf = (p: typeof project) => {
      const host = document.createElement('div');
      const story = new StoryView(host, { project: p, motion: new Motion(new ManualClock()) });
      story.overlays.apply([{ type: 'legend' }], { number: 1, title: 'Test' }, 'instant');
      const head = host.querySelector(`.edge[data-id="${link.id}"] .edge-head`);
      return {
        words: [...host.querySelectorAll('.legend .lg-item')].map((i) => i.textContent),
        kind: head?.getAttribute('class'),
        drawn: head?.getAttribute('d'),
      };
    };
    const settled = legendOf(unsettled);
    expect(settled.words).not.toContain('Not known');
    link.sign = '?';
    const shown = legendOf(unsettled);
    expect(shown.words).toContain('Not known');
    expect(shown.kind).toBe('edge-head unknown');
    expect(shown.drawn).not.toBe(settled.drawn);
    expect(shown.drawn).toContain('A9 9');
  });

  it('stacks overlays in list order, under the caption', () => {
    const motion = new Motion(new ManualClock());
    const host = document.createElement('div');
    const story = new StoryView(host, { project, motion });
    story.overlays.apply(
      [
        { type: 'caption' },
        { type: 'statement', lines: ['First'] },
        { type: 'statement', lines: ['Second'] },
      ],
      { number: 1, title: 'Test' },
      'instant',
    );
    const layers = [...host.querySelectorAll<HTMLElement>('.overlay-statement')];
    expect(layers.map((l) => l.textContent)).toEqual(['First', 'Second']);
    expect(layers.map((l) => Number(l.style.zIndex))).toEqual([2, 3]);
  });

  it('writes the pages cards cite: a range with pp., a section name without p.', () => {
    const label = project.sources.find((s) => s.id === 'L')?.label;
    const line = (...pages: string[]) =>
      citationLine(
        project,
        pages.map((p) => ({ source: 'L', pages: p })),
      );
    expect(line('8')).toBe(`${label}, p. 8`);
    expect(line('559–560', 'Abstract')).toBe(`${label}, pp. 559–560; ${label}, Abstract`);
    expect(citationLine(project, [{ source: 'L' }])).toBe(label);
  });

  it('sets cards beside the map as a column, and above or below it as a compact grid', () => {
    const motion = new Motion(new ManualClock());
    const host = document.createElement('div');
    const story = new StoryView(host, { project, motion });
    const items = [{ title: 'One' }, { title: 'Two' }];
    const show = (place?: 'left' | 'top-right' | 'bottom') =>
      story.overlays.apply(
        [{ type: 'cards', items, active: [1], ...(place ? { place } : {}) }],
        { number: 1, title: 'Test' },
        'instant',
      );
    show();
    expect(host.querySelector('.cards')?.className).toBe('cards place-left');
    show('top-right');
    expect(host.querySelector('.cards')?.className).toBe('cards place-top-right compact');
    // In a column the active card stands forward; in a grid it stays in line.
    const cards = [...host.querySelectorAll<HTMLElement>('.cd-card')];
    expect(cards.map((c) => c.style.transform)).toEqual(['', '']);
    expect(cards.map((c) => c.classList.contains('on'))).toEqual([false, true]);
    // The example keeps the four ways crises entangle at the top right (deck S03.7 is step S03.5).
    expect(
      stepAt(project, 'S03.7').overlays.find((o) => o.type === 'cards' && o.place === 'top-right'),
    ).toBeDefined();
  });

  it('shows a card’s icon in place of its number', () => {
    const motion = new Motion(new ManualClock());
    const host = document.createElement('div');
    const story = new StoryView(host, { project, motion });
    story.overlays.apply(
      [{ type: 'cards', items: [{ title: 'Break a link', icon: 'broken-link' }, { title: 'Numbered' }] }],
      { number: 1, title: 'Test' },
      'instant',
    );
    const [first, second] = [...host.querySelectorAll('.cd-card')];
    expect(first?.querySelector('svg.cd-icon.icon-broken-link path')).not.toBeNull();
    expect(first?.querySelector('.cd-index')).toBeNull();
    expect(second?.querySelector('.cd-index')?.textContent).toBe('02');

    // The example's panel of the ways crises become entangled carries the deck's four icons.
    const panel = stepAt(project, 'S03.7').overlays.find((o) => o.type === 'cards');
    expect(panel?.type === 'cards' && panel.items.map((i) => i.icon)).toEqual([
      'common-stress',
      'common-trigger',
      'domino',
      'feedback',
    ]);
  });

  it('mutes a compact card’s whole icon, its loop letter too, until the card is active', () => {
    const colours = { text: 'rgb(1, 1, 1)', muted: 'rgb(2, 2, 2)', glow: 'rgb(3, 3, 3)' };
    const removeStylesheet = addStylesheet(colours);
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const story = new StoryView(host, { project, motion: new Motion(new ManualClock()) });
      const items = [
        { title: 'Balancing', icon: 'balancing' as const },
        { title: 'Reinforcing', icon: 'reinforcing' as const },
      ];
      const show = (place: 'left' | 'top-right') =>
        story.overlays.apply(
          [{ type: 'cards', items, active: [1], place }],
          { number: 1, title: 'Test' },
          'instant',
        );
      /** Each icon's ring and letter colours, as the stylesheet resolves them. */
      const drawn = () =>
        [...host.querySelectorAll('.cd-icon')].map((icon) => [
          getComputedStyle(icon.querySelector('.ic-line') as Element).stroke,
          getComputedStyle(icon.querySelector('.ic-text') as Element).fill,
        ]);
      show('top-right');
      expect(drawn()).toEqual([
        [colours.muted, colours.muted],
        [colours.glow, colours.glow],
      ]);
      // A column keeps the deck's look: a glowing ring, and the letter in the text colour.
      show('left');
      expect(drawn()).toEqual([
        [colours.glow, colours.text],
        [colours.glow, colours.text],
      ]);
    } finally {
      host.remove();
      removeStylesheet();
    }
  });
});
