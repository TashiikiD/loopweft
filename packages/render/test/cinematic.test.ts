// @vitest-environment jsdom
import { STAGE } from '@loopweft/layout';
import { ManualClock, Motion } from '@loopweft/motion';
import { describe, expect, it } from 'vitest';
import { cinematicMap, depthOf, poseFor, spot, viewOf, world } from '../src/cinematic/index.ts';
import { type Drawing, LINK_FLOATS, type Moment } from '../src/cinematic/scene.ts';
import { CinematicMap } from '../src/cinematic/view.ts';
import { resolveMap, StoryView, storyPositions } from '../src/index.ts';
import { example } from './helpers.ts';

const project = example();
const steps = storyPositions(project);

/** Stands in for the graphics chip: keeps the last moment it was asked to draw. */
class Recorder implements Drawing {
  readonly canvas = document.createElement('canvas');
  last: Moment | null = null;
  weave(): void {}
  resize(): void {}
  draw(m: Moment): void {
    this.last = { ...m, links: m.links.slice(), nodes: m.nodes.map((n) => ({ ...n })) };
  }
  dispose(): void {}
}

function stage() {
  const clock = new ManualClock();
  const motion = new Motion(clock);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const drawing = new Recorder();
  let map: CinematicMap | null = null;
  const story = new StoryView(host, {
    project,
    motion,
    map: (el, o) => {
      map = new CinematicMap(el, { ...o, drawing });
      return map;
    },
  });
  const view = map as unknown as CinematicMap;
  const moment = () => {
    view.render();
    return drawing.last as Moment;
  };
  return { clock, motion, story, view, moment };
}

describe('the rules that stage a map in three dimensions', () => {
  const camera = { cx: 700, cy: 400, zoom: 1.6 };

  it('stand the map where the flat camera shows it when nothing is the subject', () => {
    const view = viewOf(
      poseFor(
        camera,
        [],
        [
          { x: 0, y: 0 },
          { x: 1900, y: 1000 },
        ],
      ),
    );
    for (const p of [
      { x: 700, y: 400 },
      { x: 420, y: 250 },
      { x: 1000, y: 610 },
    ]) {
      const flat = {
        x: (p.x - camera.cx) * camera.zoom + STAGE.w / 2,
        y: (p.y - camera.cy) * camera.zoom + STAGE.h / 2,
      };
      const s = spot(view, world(p));
      expect(s.x).toBeCloseTo(flat.x, 6);
      expect(s.y).toBeCloseTo(flat.y, 6);
      expect(s.scale).toBeCloseTo(camera.zoom, 6);
    }
  });

  it('keep the subject where the flat camera centres it, and set the rest behind it', () => {
    const subject = [{ x: 700, y: 400 }];
    const view = viewOf(poseFor(camera, subject, [...subject, { x: 0, y: 0 }, { x: 1900, y: 1000 }]));
    const s = spot(view, world({ x: 700, y: 400 }));
    expect(s.x).toBeCloseTo(STAGE.w / 2, 6);
    expect(s.y).toBeCloseTo(STAGE.h / 2, 6);
    for (const n of project.variables) {
      const [lit, normal, ghost] = (['active', 'normal', 'ghost'] as const).map((l) =>
        depthOf(n.id, l, true, 10),
      );
      expect(Math.abs(lit as number)).toBeLessThan(0.2);
      expect(normal as number).toBeLessThan(0);
      expect(ghost as number).toBeLessThan(-0.6);
    }
  });
});

describe('the cinematic map view', () => {
  it("draws each step's settled state exactly as the story resolves it, for the whole example", () => {
    const { story, view, moment } = stage();
    const nodes = [...view.graph.nodes.keys()];
    const links = [...view.graph.edges.values()];
    for (const { scene, step, key } of steps) {
      story.show(scene, step, 'instant');
      const r = resolveMap(project, view.graph, project.story.scenes[scene]?.steps[step]?.map);
      const m = moment();
      const seen = (level: string | undefined) => r.show && r.opacity > 0 && level !== 'hidden';
      nodes.forEach((id, i) => {
        expect((m.nodes[i]?.gain ?? 0) > 0, `${key} ${id}`).toBe(seen(r.nodeLevel.get(id)));
      });
      links.forEach((e, i) => {
        const l = m.links.subarray(i * LINK_FLOATS, (i + 1) * LINK_FLOATS);
        const shown = seen(r.edgeLevel.get(e.id));
        expect((l[7] as number) > 0, `${key} ${e.id}`).toBe(shown);
        if (!shown) return;
        // Drawn to its end, with the end its sign gives it: a bar for −, an arrowhead otherwise.
        expect([l[11], l[23]], `${key} ${e.id}`).toEqual([1, 1]);
        expect(l[27], `${key} ${e.id}`).toBe(e.sign === '-' ? 1 : 0);
      });
      expect(view.current?.labels, key).toEqual(r.labels);
      expect(view.current?.trends, key).toEqual(r.trends);
    }
    story.dispose();
  });

  it('plays a forward step into the state that a jump shows, the same way every time', () => {
    const play = () => {
      const { story, clock, moment } = stage();
      const at = steps.findIndex((s) => s.key === 'S04.3');
      const [from, to] = [steps[at - 1], steps[at]] as const;
      story.show(from?.scene ?? 0, from?.step ?? 0, 'instant');
      story.show(to?.scene ?? 0, to?.step ?? 0, 'smooth');
      const frames: number[][] = [];
      for (let i = 0; i < 12; i++) {
        clock.advance(0.75, 20);
        const m = moment();
        frames.push([...m.view.at, ...m.links, ...m.nodes.flatMap((n) => [...n.at, n.gain])]);
      }
      const settled = moment();
      story.show(to?.scene ?? 0, to?.step ?? 0, 'instant');
      const jumped = moment();
      story.dispose();
      return { frames, settled, jumped };
    };
    const [a, b] = [play(), play()];
    expect(a.frames).toEqual(b.frames);
    expect(a.frames[0]).not.toEqual(a.frames[1]);
    a.settled.nodes.forEach((n, i) => {
      expect(n.gain).toBeCloseTo(a.jumped.nodes[i]?.gain as number, 3);
    });
  });

  it('is made by the factory a story view takes', () => {
    expect(cinematicMap).toBeTypeOf('function');
  });
});
