// The cinematic map: the same steps as MapView (map-view.ts, whose choreography and label handling this
// follows), drawn in three dimensions. What a step shows, when each link traces in and when each pulse lands
// come from the same pure functions (resolveMap, schedule, ambientWalker), so both views tell the same story at
// the same moments; the rules in rules.ts stage it. The picture is a canvas; everything that is read (labels,
// ▲/▼ badges, loop badges, link flags) is HTML or SVG over it, crisp and placed from the projected positions.
//
// Everything moves by the project's Motion, never by wall time, so Pause holds it, Skip lands it and a manual
// clock steps it frame by frame.
import {
  BADGE_R,
  type Box,
  badgeOffsets,
  boxFor,
  type Camera,
  HEAD_LEN,
  homeCamera,
  type LabelGraph,
  type LabelRequest,
  type LabelSide,
  LOOP_BADGE_R,
  type LoopNameSide,
  loopNameBox,
  placeLabels,
  placeLoopNames,
  RING_R,
  STAGE,
  wholeMapCamera,
} from '@loopweft/layout';
import type { Level, MapState, Project } from '@loopweft/model';
import { land, type Motion, type Props, Timeline, type TweenOptions } from '@loopweft/motion';
import { type AmbientSpec, ambientWalker, seededRandom } from '../ambient.ts';
import { DRAW, type PulseBeat, type Schedule, schedule, type Tone, TRAVEL } from '../choreo.ts';
import { svg } from '../dom.ts';
import { FLAG_MARK, LOOP_ARROW, TREND_GLYPH } from '../glyphs.ts';
import { buildGraph, type Graph, type GraphGroup, positionsOf } from '../graph.ts';
import { type NamedLoop, namedLoops } from '../loops.ts';
import { MINIMAP_BOX, Minimap } from '../minimap.ts';
import { type ResolvedMap, rank, resolveMap } from '../resolve.ts';
import type { Transition } from '../step.ts';
import type { StoryMap } from '../story-map.ts';
import { themeTokens } from '../theme.ts';
import {
  depthOf,
  exposureFor,
  liftFor,
  namesStandingBack,
  type Pose,
  poseFor,
  type Spot,
  spot,
  strandsFor,
  UNIT,
  type Vec3,
  type View,
  viewOf,
  webFor,
  world,
} from './rules.ts';
import {
  CinematicScene,
  type Drawing,
  LINK_FLOATS,
  type Light,
  lightOf,
  MAX_STRANDS,
  type NodeLook,
  VEILS,
  type Veil,
} from './scene.ts';

const EDGE_LABEL_WEIGHT: Partial<Record<Level, number>> = { normal: 0.6, focus: 3, active: 5 };
/** How brightly each level shows: the flat map's order of strengths, as light. */
const NODE_LIGHT: Record<Level, number> = {
  hidden: 0,
  ghost: 0.11,
  dim: 0.23,
  normal: 0.8,
  focus: 1.05,
  active: 1.25,
};
const NODE_HALO: Record<Level, number> = {
  hidden: 0,
  ghost: 0,
  dim: 0,
  normal: 0,
  focus: 0.14,
  active: 0.4,
};
const LINK_LIGHT: Record<Level, number> = {
  hidden: 0,
  ghost: 0.07,
  dim: 0.15,
  normal: 0.72,
  focus: 0.5,
  active: 1.05,
};
/** 1 for a woven thread, 0 for a single one. */
const LINK_LIT: Record<Level, number> = { hidden: 0, ghost: 0, dim: 0, normal: 0, focus: 0.62, active: 1 };
/** A thread's half width, in map units at the film's distance. */
const LINK_WIDTH: Record<Level, number> = {
  hidden: 0.4,
  ghost: 0.4,
  dim: 0.45,
  normal: 0.6,
  focus: 0.44,
  active: 0.5,
};
const CLUSTER_LIGHT = { show: 1, dim: 0.4, hide: 0 } as const;

const DURATIONS: Record<Transition, { fade: number; camera: number }> = {
  instant: { fade: 0, camera: 0 },
  quick: { fade: 0.4, camera: 0.8 },
  smooth: { fade: 0.8, camera: 1.9 },
};
const WORDS_FADE = 0.3;
/** Seconds of drift before it starts over (its phase carries on). */
const DRIFT = 600;

interface NodeState {
  light: number;
  halo: number;
  flare: number;
  z: number;
  /** 0–1: how much the variable is the subject (a little larger). */
  lit: number;
  trend: number;
  trendScale: number;
}

interface LinkState {
  light: number;
  width: number;
  lit: number;
  dash: number;
  /** How much of the link has traced itself in. */
  head: number;
  /** The light of the untraced part. */
  before: number;
  tip: number;
  flag: number;
  /** The pulse the thread itself carries. */
  pulse: number;
  wave: number;
  tone: Vec3;
}

interface PulseState {
  edge: string;
  t: number;
  alpha: number;
  tone: Vec3;
  /** The size of a stage pixel, in map units, when it left. */
  k: number;
  soft: boolean;
}

interface RingState {
  node: string;
  grow: number;
  alpha: number;
  tone: Vec3;
  k: number;
}

interface LoopState {
  alpha: number;
  scale: number;
  g: SVGGElement;
  arc: SVGPathElement;
  at: { x: number; y: number };
}

type Shot = Pose & { lift: number; way: number };

export interface CinematicMapOptions {
  project: Project;
  motion: Motion;
  calm?: boolean;
  lost?: () => void;
  graph?: Graph;
  /** What draws it (tests stand in for the graphics chip). */
  drawing?: Drawing;
}

export class CinematicMap implements StoryMap {
  graph: Graph;
  readonly loops: ReadonlyMap<string, NamedLoop>;
  readonly root: HTMLElement;
  current: ResolvedMap | null = null;
  reserve: () => Box[] = () => [];

  readonly #project: Project;
  readonly #motion: Motion;
  readonly #drawing: Drawing;
  readonly #tones: Record<Tone, Vec3>;
  readonly #colours = new Map<string, Vec3>();
  readonly #nodes = new Map<string, NodeState>();
  readonly #links = new Map<string, LinkState>();
  readonly #linkIndex = new Map<string, number>();
  /** How many links each variable has. */
  readonly #degrees = new Map<string, number>();
  readonly #linkData: Float32Array;
  readonly #clusters: Array<{ at: { x: number; y: number }; r: number; colour: Vec3 }>;
  readonly #clusterState = { light: 0 };
  /** The whole map's light: a step's opacity, 0 for a step without a map. */
  readonly #stage = { light: 0, strands: MAX_STRANDS, exposure: 1, web: 1 };
  /** Where text lies over the map: the picture is darker there (see #veil). */
  readonly #veils: Veil[] = Array.from({ length: VEILS }, () => ({ x: 0, y: 0, w: 0, h: 0, a: 0 }));
  #pulses = new Set<PulseState>();
  #rings = new Set<RingState>();
  readonly #loopStates = new Map<string, LoopState>();

  readonly #svg: SVGSVGElement;
  readonly #trends = new Map<
    string,
    { g: SVGGElement; body: SVGGElement; path: SVGPathElement; corner: { x: number; y: number } }
  >();
  readonly #flags = new Map<string, SVGGElement>();
  readonly #labelLayer: HTMLElement;
  readonly #labels = new Map<string, HTMLElement>();
  readonly #labelLines = new Map<string, { text: HTMLElement; category: HTMLElement }>();
  readonly #loopNames = new Map<string, HTMLElement>();
  readonly #loopNamePlaces = new Map<string, { side: LoopNameSide; w: number; h: number }>();
  readonly #loopKeys = new Map<string, HTMLElement>();
  /** Each group's label, and how far it stands aside for the text on the stage (stage pixels, downwards). */
  readonly #groupLabels = new Map<string, { el: HTMLElement; group: GraphGroup; aside: { y: number } }>();
  readonly #minimap: Minimap;

  #state: MapState | undefined = undefined;
  #categoryWords = false;
  #shownLoops = new Set<string>();
  /** Background names that would land on another, for the current step. */
  #standingBack = new Set<string>();
  /** Where the camera is (before drift and lean), and where this step puts it. */
  #shot: Shot;
  #goal: Pose;
  #camTween: Timeline | null = null;
  #running: Timeline | null = null;
  readonly #ambientWalks = new Set<Timeline>();
  #ambientNext: Timeline | null = null;
  #ambientSeed = 1;
  /** The slow drift of a camera that is never quite still, and the camera's lean towards what is moving. */
  #drift: Timeline | null = null;
  #time = 0;
  readonly #lean = { x: 0, y: 0, w: 0 };
  #lowPower = false;
  /** Less motion was asked for: no drift or lean, and the camera cuts from shot to shot. */
  readonly #calm: boolean;
  #pictureWidth: number | null = null;
  /** Where the camera last drew from, and where it put each variable. */
  #view: View | null = null;
  #spots: ReadonlyMap<string, Spot> = new Map();
  #dirty = false;
  #disposed = false;
  readonly #onResize = () => {
    this.#fit();
    this.#changed();
  };

  constructor(host: HTMLElement, options: CinematicMapOptions) {
    const { project } = options;
    this.#project = project;
    this.#motion = options.motion;
    this.#calm = options.calm === true;
    this.graph = options.graph ?? buildGraph(project);
    this.loops = namedLoops(project, this.graph);
    const tokens = themeTokens(project);
    this.#tones = {
      harm: lightOf(tokens.harm),
      relief: lightOf(tokens.relief),
      mixed: lightOf(tokens.mixed),
    };
    const colour = (c: string): Vec3 => {
      const known = this.#colours.get(c) ?? lightOf(c);
      this.#colours.set(c, known);
      return known;
    };

    const nodes = [...this.graph.nodes.values()];
    const links = [...this.graph.edges.values()];
    this.#drawing =
      options.drawing ??
      new CinematicScene({
        links: links.length,
        nodes: nodes.map((n) => ({ shape: n.shape, colour: n.colour })),
        background: tokens.bg,
        dust: tokens.glow,
      });

    this.root = document.createElement('div');
    this.root.className = 'map map-cinematic';
    const canvas = this.#drawing.canvas;
    canvas.className = 'map-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('webglcontextlost', () => {
      if (!this.#disposed) options.lost?.();
    });
    this.#svg = svg('svg', {
      class: 'map-svg',
      viewBox: `0 0 ${STAGE.w} ${STAGE.h}`,
      'aria-hidden': 'true',
    });
    this.#labelLayer = document.createElement('div');
    this.#labelLayer.className = 'map-labels';
    this.root.append(canvas, this.#svg, this.#labelLayer);
    host.appendChild(this.root);

    this.#clusters = this.graph.groups.flatMap((g) =>
      g.halo ? [{ at: g.halo, r: g.halo.r, colour: colour(g.colour ?? tokens.glow) }] : [],
    );

    this.#linkData = new Float32Array(Math.max(1, links.length) * LINK_FLOATS);
    links.forEach((e, i) => {
      this.#linkIndex.set(e.id, i);
      colour(e.colour);
      for (const end of [e.source.id, e.target.id]) this.#degrees.set(end, (this.#degrees.get(end) ?? 0) + 1);
      this.#links.set(e.id, {
        light: 0,
        width: LINK_WIDTH.hidden,
        lit: 0,
        dash: e.style === 'solid' ? 0 : 1,
        head: 1,
        before: 0,
        tip: 1,
        flag: 1,
        pulse: -9,
        wave: 0,
        tone: this.#tones.harm,
      });
      if (!e.flag) return;
      const flag = svg('g', { class: 'edge-flag' });
      flag.style.setProperty('--c', e.colour);
      flag.append(svg('circle', { r: 9 }), svg('path', { d: FLAG_MARK }));
      this.#svg.appendChild(flag);
      this.#flags.set(e.id, flag);
    });

    const corners = badgeOffsets(this.graph);
    for (const n of nodes) {
      colour(n.colour);
      this.#nodes.set(n.id, { light: 0, halo: 0, flare: 0, z: 0, lit: 0, trend: 0, trendScale: 1 });
      const g = svg('g', { class: 'node-trend' });
      const body = svg('g');
      const path = svg('path', { d: '' });
      body.append(svg('circle', { r: 9 }), path);
      g.appendChild(body);
      this.#svg.appendChild(g);
      this.#trends.set(n.id, { g, body, path, corner: corners.get(n.id) ?? { x: 0, y: 0 } });

      const label = document.createElement('div');
      label.className = `map-label pos-${n.labelSide}`;
      label.dataset.id = n.id;
      label.style.opacity = '0';
      const text = document.createElement('span');
      text.className = 'map-label-text';
      text.textContent = n.label;
      const category = document.createElement('span');
      category.className = 'map-label-category';
      category.hidden = true;
      label.append(text, category);
      label.style.setProperty('--c', n.colour);
      this.#labelLayer.appendChild(label);
      this.#labels.set(n.id, label);
      this.#labelLines.set(n.id, { text, category });
    }

    for (const group of this.graph.groups) {
      if (!group.labelAt || !group.label) continue;
      const el = document.createElement('div');
      el.className = 'map-group-label';
      el.style.opacity = '0';
      el.textContent = group.label;
      el.style.setProperty('--c', group.colour ?? 'var(--lw-glow)');
      this.#labelLayer.appendChild(el);
      this.#groupLabels.set(group.id, { el, group, aside: { y: 0 } });
    }

    for (const loop of this.loops.values()) if (loop.at) this.#addLoop(loop, loop.at);

    this.#minimap = new Minimap(this.root, this.graph, this.#motion);
    const whole = wholeMapCamera(positionsOf(this.graph), homeCamera(project.layout));
    this.#goal = poseFor(whole, [], nodes);
    this.#shot = { ...this.#goal, lift: 0, way: 1 };
    this.#fit();
    if (typeof window !== 'undefined') window.addEventListener('resize', this.#onResize);
    this.#startDrift();
    this.#changed();
  }

  #addLoop(loop: NamedLoop, at: { x: number; y: number }): void {
    const type = loop.type === '?' ? 'unknown' : loop.type;
    const g = svg('g', { class: `loop-badge loop-${type}`, 'data-id': loop.id });
    const text = svg('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' });
    text.textContent = loop.type;
    const arc = svg('path', { d: LOOP_ARROW.arc, class: 'loop-arc' });
    const detail = `${loop.id}: ${loop.name}${loop.archetype ? ` (${loop.archetype})` : ''}`;
    const tip = svg('title');
    tip.textContent = detail;
    g.append(
      tip,
      svg('circle', { r: LOOP_BADGE_R, class: 'loop-disc' }),
      arc,
      svg('path', { d: LOOP_ARROW.head, class: 'loop-head' }),
      text,
    );
    g.style.pointerEvents = 'none';
    this.#svg.appendChild(g);
    this.#loopStates.set(loop.id, { alpha: 0, scale: 1, g, arc, at });

    const key = document.createElement('div');
    key.className = 'map-loop-key';
    key.hidden = true;
    key.tabIndex = 0;
    key.setAttribute('role', 'img');
    key.setAttribute('aria-label', detail);
    key.dataset.detail = detail;
    this.#labelLayer.appendChild(key);
    this.#loopKeys.set(loop.id, key);

    const name = document.createElement('div');
    name.className = `map-loop-name loop-${type}`;
    name.style.opacity = '0';
    name.textContent = loop.name;
    this.#labelLayer.appendChild(name);
    this.#loopNames.set(loop.id, name);
  }

  // ----- Steps -----

  apply(state: MapState | undefined, transition: Transition): ResolvedMap {
    const r = resolveMap(this.#project, this.graph, state, { categoryWords: this.#categoryWords });
    this.#state = state;
    const { fade, camera } = DURATIONS[transition];
    const prev = this.current;
    this.current = r;

    // Land the previous step's motion, so this one starts from a settled map.
    this.#running = land(this.#running);
    this.#stopAmbient();
    this.#pulses.clear();
    this.#rings.clear();
    for (const l of this.#links.values()) l.wave = 0;

    const plan = transition === 'smooth' && r.show ? schedule(this.graph, this.loops, prev, r, state) : null;
    const tl = plan ? new Timeline() : null;

    this.#tween(this.#stage, { light: r.show ? r.opacity : 0 }, fade);
    this.#tween(this.#svg, { opacity: r.show ? r.opacity : 0 }, fade);
    this.#tween(this.#labelLayer, { opacity: r.show ? r.opacity : 0 }, fade);
    this.root.classList.toggle('is-hidden', !r.show);
    this.#tween(this.#clusterState, { light: CLUSTER_LIGHT[r.clusters] }, fade);

    this.#applyLinks(r, prev, plan, tl, fade);
    this.#applyNodes(r, prev, plan, tl, fade);
    this.#aim(r, camera);
    this.#applyLoops(r, plan, tl, fade);

    this.#veil(fade);
    const hiddenGroups = this.#layoutLabels(r, fade);
    for (const [id, el] of this.#labels) {
      const at = plan?.nodeAt.get(id);
      const target = this.#names(r, id) ? 1 : 0;
      if (tl && at !== undefined && target) {
        this.#motion.set(el, { opacity: 0 });
        tl.to(el, { opacity: 1 }, { duration: 0.6, ease: 'power2.out', at: at + 0.1 });
      } else this.#tween(el, { opacity: target }, fade);
    }
    for (const [id, { el }] of this.#groupLabels) {
      this.#tween(el, { opacity: r.categoryLabels && !hiddenGroups.has(id) ? 1 : 0 }, fade);
    }
    this.#minimap.setVisible(r.show && r.minimap, fade);

    if (tl && plan) {
      for (const beat of plan.pulses) this.#firePulse(tl, beat, r.camera.zoom);
      this.#running = this.#motion.play(tl);
    }
    if (state?.ambient && r.show) {
      const after = Math.max(plan?.duration ?? 0, camera, fade) + 0.4 + (state.ambient.delay ?? 0);
      this.#startAmbient(state.ambient, r, after);
    }
    this.#fit();
    this.#changed();
    return r;
  }

  #applyLinks(
    r: ResolvedMap,
    prev: ResolvedMap | null,
    plan: Schedule | null,
    tl: Timeline | null,
    fade: number,
  ): void {
    const lit = [...r.edgeLevel].filter(([, level]) => LINK_LIT[level] > 0).map(([id]) => id);
    // Links leaving the light keep their strands while they fade.
    const woven = new Set([...lit, ...[...this.#links].filter(([, l]) => l.lit > 0).map(([id]) => id)]);
    this.#drawing.weave([...woven].map((id) => this.#linkIndex.get(id) as number));
    const meeting = new Map<string, number>();
    for (const id of lit) {
      const e = this.graph.edges.get(id);
      for (const end of e ? [e.source.id, e.target.id] : []) meeting.set(end, (meeting.get(end) ?? 0) + 1);
    }
    const shown = [...r.edgeLevel.values()].filter((level) => level !== 'hidden').length;
    const exposure = exposureFor(lit.length, Math.max(0, ...meeting.values()));
    this.#tween(
      this.#stage,
      { strands: strandsFor(lit.length), exposure, web: webFor(shown - lit.length) },
      fade,
    );

    for (const [id, level] of r.edgeLevel) {
      const l = this.#links.get(id);
      const e = this.graph.edges.get(id);
      if (!l || !e) continue;
      const changed = !prev || prev.edgeLevel.get(id) !== level;
      if (!changed && fade > 0) continue;
      // Dashed where the flat map dashes it: a conditional link while it is the subject, and by its type.
      const dash = e.style !== 'solid' || (e.conditional && rank(level) >= rank('focus')) ? 1 : 0;
      const look = { light: LINK_LIGHT[level], width: LINK_WIDTH[level], lit: LINK_LIT[level], dash };
      const drawAt = plan?.draws.get(id);
      const fadeAt = plan?.fades.get(id);
      if (tl && drawAt !== undefined) {
        const before = l.light * (1 - l.lit);
        this.#motion.set(l, { ...look, before, head: 0, tip: 0, flag: 0 });
        this.#along(tl, l, { head: 1 }, { duration: DRAW, ease: 'power2.inOut', at: drawAt });
        this.#along(tl, l, { tip: 1 }, { duration: 0.22, ease: 'none', at: drawAt + DRAW * 0.82 });
        this.#along(tl, l, { flag: 1 }, { duration: 0.35, at: drawAt + DRAW * 0.5 });
      } else if (tl && fadeAt !== undefined) {
        this.#motion.set(l, { ...look, light: 0, head: 1, tip: 1, flag: 1 });
        this.#along(tl, l, { light: look.light }, { duration: 0.6, ease: 'power1.out', at: fadeAt });
      } else {
        this.#motion.set(l, { head: 1, tip: 1, flag: 1 });
        this.#tween(l, look, fade);
      }
    }
  }

  #applyNodes(
    r: ResolvedMap,
    prev: ResolvedMap | null,
    plan: Schedule | null,
    tl: Timeline | null,
    fade: number,
  ): void {
    for (const [id, level] of r.nodeLevel) {
      const n = this.#nodes.get(id);
      if (!n) continue;
      const look = {
        light: NODE_LIGHT[level],
        halo: NODE_HALO[level],
        lit: rank(level) >= rank('focus') ? 1 : 0,
      };
      const at = plan?.nodeAt.get(id);
      this.#tween(n, { flare: 0 }, fade);
      if (tl && at !== undefined) this.#along(tl, n, look, { duration: 0.55, ease: 'power2.out', at });
      else this.#tween(n, look, fade);

      // Its ▲/▼/± badge pops in when its pulse lands.
      const trend = r.trends[id];
      const badge = this.#trends.get(id);
      const was = prev?.show ? prev.trends[id] : undefined;
      if (trend && badge) {
        badge.g.setAttribute('class', `node-trend ${trend}`);
        badge.path.setAttribute('d', TREND_GLYPH[trend]);
      }
      const pop = plan?.trendAt.get(id);
      if (tl && trend && pop !== undefined && was !== trend) {
        this.#motion.set(n, { trend: 0, trendScale: 0.2 });
        this.#along(tl, n, { trend: 1 }, { duration: 0.2, ease: 'none', at: pop });
        this.#along(tl, n, { trendScale: 1 }, { duration: 0.5, ease: 'back.out(2.4)', at: pop });
      } else {
        this.#motion.set(n, { trendScale: 1 });
        this.#tween(n, { trend: trend ? 1 : 0 }, fade);
      }
    }
  }

  #applyLoops(r: ResolvedMap, plan: Schedule | null, tl: Timeline | null, fade: number): void {
    const shownLoops = new Set(r.loops);
    this.#shownLoops = shownLoops;
    for (const [id, b] of this.#loopStates) {
      const at = plan?.loopAt.get(id);
      const shown = shownLoops.has(id);
      b.g.style.pointerEvents = shown ? 'auto' : 'none';
      if (tl && at !== undefined && shown) {
        const len = LOOP_ARROW.length;
        this.#motion.set(b, { alpha: 0, scale: 0.35 });
        b.arc.style.strokeDasharray = `${len} ${len}`;
        b.arc.style.strokeDashoffset = String(len);
        this.#along(tl, b, { alpha: 1 }, { duration: 0.25, ease: 'none', at });
        this.#along(tl, b, { scale: 1 }, { duration: 0.65, ease: 'back.out(1.9)', at });
        tl.to(
          b.arc,
          { strokeDashoffset: 0 },
          {
            duration: 0.8,
            ease: 'power2.out',
            at: at + 0.1,
            onComplete: () => {
              b.arc.style.strokeDasharray = '';
              b.arc.style.strokeDashoffset = '';
            },
          },
        );
      } else this.#tween(b, { alpha: shown ? 1 : 0, scale: 1 }, fade);
    }
    const named = new Set(r.loopNames);
    for (const [id, el] of this.#loopNames) {
      const show = named.has(id) && shownLoops.has(id);
      const at = plan?.loopAt.get(id);
      if (tl && show && at !== undefined) {
        this.#motion.set(el, { opacity: 0 });
        tl.to(el, { opacity: 1 }, { duration: 0.5, at: at + 0.3 });
      } else this.#tween(el, { opacity: show ? 1 : 0 }, fade);
    }
  }

  /** Points the camera at the step, and moves each variable to its depth in the same breath. */
  #aim(r: ResolvedMap, time: number): void {
    const duration = this.#calm ? 0 : time;
    const all = [...this.graph.nodes.values()];
    const subject = all.filter((n) => rank(r.nodeLevel.get(n.id)) >= rank('focus'));
    const goal = poseFor(r.camera, subject, all);
    this.#goal = goal;
    const distance = viewOf(goal).focus;
    for (const n of all) {
      const node = this.#nodes.get(n.id);
      if (!node) continue;
      const z = depthOf(n.id, r.nodeLevel.get(n.id) ?? 'hidden', subject.length > 0, distance);
      this.#tween(node, { z }, duration, 'power2.inOut');
    }
    this.#camTween?.kill();
    this.#camTween = null;
    if (duration <= 0) {
      Object.assign(this.#shot, goal, { lift: 0, way: 1 });
      Object.assign(this.#lean, { x: 0, y: 0, w: 0 });
      return;
    }
    // From exactly where the last move had got to, its rise included.
    this.#shot.lz -= this.#rise();
    this.#shot.lift = liftFor(this.#shot, goal);
    this.#shot.way = 0;
    this.#camTween = this.#motion.to(
      this.#shot,
      { ...goal, way: 1 },
      { duration, ease: 'power2.inOut', onUpdate: () => this.#changed() },
    );
  }

  /** How far the camera has drawn back in the middle of a long move. */
  #rise(): number {
    return this.#shot.lift * Math.sin(Math.PI * this.#shot.way) ** 2;
  }

  /** Darkens the picture under captions, cards and statements, so that no bright thread runs through their words. */
  #veil(fade: number): void {
    const free = new Set(this.#veils);
    const overlap = (a: Box, b: Box) =>
      Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
      Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    for (const box of this.reserve().slice(0, VEILS)) {
      // The veil already there, if there is one, else one not in use.
      const veil = [...free].sort((a, b) => overlap(b, box) * b.a - overlap(a, box) * a.a || a.a - b.a)[0];
      if (!veil) break;
      free.delete(veil);
      const { x, y, w, h } = box;
      if (veil.a > 0.01 && overlap(veil, box) > 0) this.#tween(veil, { x, y, w, h, a: 1 }, fade);
      else {
        this.#motion.set(veil, { x, y, w, h });
        this.#tween(veil, { a: 1 }, fade);
      }
    }
    for (const veil of free) this.#tween(veil, { a: 0 }, fade);
  }

  // ----- Pulses -----

  #stopAmbient(): void {
    this.#ambientNext?.kill();
    this.#ambientNext = null;
    for (const walk of this.#ambientWalks) walk.kill();
    this.#ambientWalks.clear();
  }

  #startAmbient(spec: AmbientSpec, r: ResolvedMap, after: number): void {
    this.#ambientSeed = (this.#ambientSeed * 48271) % 2147483647;
    const walker = ambientWalker(this.graph, r, spec, seededRandom(this.#ambientSeed));
    if (!walker.ready) return;
    const launch = () => {
      const path = walker.walk() ?? [];
      if (path.length > 0) {
        const tl = new Timeline({ idle: true, onComplete: () => this.#ambientWalks.delete(tl) });
        path.forEach((edge, i) => {
          this.#firePulse(tl, { edge, at: i * TRAVEL * 1.3, tone: spec.tone }, r.camera.zoom, true);
        });
        this.#ambientWalks.add(tl);
        this.#motion.play(tl);
      }
      // A gap of 0 or less would call this again at once, without end: the walks stop instead.
      const gap = walker.gap();
      this.#ambientNext = gap > 0 ? this.#motion.delayedCall(gap, launch, { idle: true }) : null;
    };
    this.#ambientNext = this.#motion.delayedCall(after, launch, { idle: true });
  }

  /** One pulse along one link, at the flat map's moments: it lights the thread as it goes and lands with a ring. */
  #firePulse(tl: Timeline, beat: PulseBeat, zoom: number, soft = false): void {
    const e = this.graph.edges.get(beat.edge);
    const link = this.#links.get(beat.edge);
    if (!e || !link) return;
    const k = (1 / Math.max(0.2, zoom)) * (soft ? 0.8 : 1);
    const travel = soft ? TRAVEL * 1.35 : TRAVEL;
    const tone = this.#tones[beat.tone];
    const pulse: PulseState = { edge: beat.edge, t: 0, alpha: 0, tone, k, soft };
    tl.call(() => {
      pulse.t = 0;
      this.#pulses.add(pulse);
      link.tone = tone;
      link.pulse = 0;
    }, beat.at);
    const strength = soft ? 0.3 : 1;
    this.#along(tl, pulse, { alpha: soft ? 0.6 : 1 }, { duration: 0.12, ease: 'none', at: beat.at });
    tl.to(
      pulse,
      { t: 1 },
      {
        duration: travel,
        ease: soft ? 'sine.inOut' : 'power1.inOut',
        at: beat.at,
        onUpdate: () => {
          link.pulse = pulse.t;
          link.wave = strength;
          this.#changed();
        },
      },
    );
    const gone = beat.at + travel - 0.06;
    this.#along(
      tl,
      pulse,
      { alpha: 0 },
      {
        duration: 0.2,
        ease: 'none',
        at: gone,
        onComplete: () => this.#pulses.delete(pulse),
      },
    );
    // The tail runs on into the variable rather than going out.
    const tail = { t: 1 };
    tl.to(
      tail,
      { t: 1.9 },
      {
        duration: 0.5,
        ease: 'power1.out',
        at: beat.at + travel,
        onUpdate: () => {
          // Another pulse may have left along this link meanwhile: the thread is that one's now.
          if (link.pulse < 0.999 && tail.t > 1) return;
          link.pulse = tail.t;
          link.wave = strength * (1 - (tail.t - 1) / 0.9);
          this.#changed();
        },
        onComplete: () => {
          if (link.pulse >= 1) link.wave = 0;
        },
      },
    );

    // The landing: a thin ring opens in the pulse's colour, and the variable flares.
    const land = beat.at + travel - 0.1;
    const ring: RingState = { node: e.target.id, grow: 0, alpha: 0.95, tone, k };
    tl.call(() => this.#rings.add(ring), land);
    this.#along(
      tl,
      ring,
      { grow: 1, alpha: 0 },
      {
        duration: 0.9,
        ease: 'power2.out',
        at: land,
        onComplete: () => this.#rings.delete(ring),
      },
    );
    const node = this.#nodes.get(e.target.id);
    if (!node) return;
    this.#along(tl, node, { flare: soft ? 0.4 : 1 }, { duration: 0.16, ease: 'power1.out', at: land });
    this.#along(tl, node, { flare: 0 }, { duration: 1.1, ease: 'power2.out', at: land + 0.16 });
  }

  // ----- The camera that is never quite still -----

  #startDrift(): void {
    if (this.#calm || this.#lowPower) return;
    const clock = { t: 0 };
    let last = 0;
    this.#drift = this.#motion.play(
      new Timeline({
        idle: true,
        onComplete: () => {
          // Skip lands every timeline, this one too: it starts over, its phase where it was.
          queueMicrotask(() => {
            if (!this.#disposed) this.#startDrift();
          });
        },
      }).to(
        clock,
        { t: DRIFT },
        {
          duration: DRIFT,
          ease: 'none',
          onUpdate: () => {
            const dt = Math.min(0.1, Math.max(0, clock.t - last));
            last = clock.t;
            this.#time += dt;
            this.#follow(dt);
            this.#changed();
          },
        },
      ),
    );
  }

  /** Leans the camera towards what is moving (pulses, links tracing in), and back when it has landed. */
  #follow(dt: number): void {
    let [x, y, n] = [0, 0, 0];
    const on = (id: string, t: number) => {
      const g = this.graph.edges.get(id)?.geom;
      if (!g) return;
      const u = 1 - t;
      x += u * u * g.p0.x + 2 * u * t * g.c.x + t * t * g.p1.x;
      y += u * u * g.p0.y + 2 * u * t * g.c.y + t * t * g.p1.y;
      n++;
    };
    for (const p of this.#pulses) if (!p.soft && p.alpha > 0) on(p.edge, p.t);
    for (const [id, l] of this.#links) if (l.head > 0 && l.head < 1) on(id, l.head);
    const ease = 1 - Math.exp(-dt * 2.4);
    if (n > 0) {
      // Taken up afresh where it had faded out, so it never swings in from an old place.
      if (this.#lean.w < 0.01) Object.assign(this.#lean, { x: x / n, y: y / n });
      this.#lean.x += (x / n - this.#lean.x) * ease;
      this.#lean.y += (y / n - this.#lean.y) * ease;
    }
    this.#lean.w += ((n > 0 ? 1 : 0) - this.#lean.w) * ease;
  }

  /** The camera now: the step's shot, with its rise, lean and drift. */
  #pose(): Pose {
    const s = this.#shot;
    const near = Math.min(1, Math.max(0, (Math.exp(s.lz) - 0.5) / 1.2));
    const lean = this.#lean;
    const a = this.#time * 0.21;
    return {
      cx: s.cx + (lean.x - s.px) * 0.1 * lean.w,
      cy: s.cy + (lean.y - s.py) * 0.1 * lean.w,
      lz: s.lz - this.#rise() + 0.05 * lean.w * near,
      yaw: s.yaw + (0.022 + 0.022 * near) * Math.sin(a),
      pitch: s.pitch + 0.014 * Math.sin(a * 0.73 + 1.1),
      px: s.px,
      py: s.py,
    };
  }

  // ----- Drawing -----

  /** Draws once before the next paint, however many things moved. */
  #changed(): void {
    if (this.#dirty || this.#disposed) return;
    this.#dirty = true;
    queueMicrotask(() => {
      if (this.#dirty) this.render();
    });
  }

  /** The picture is drawn at the size the stage shows on the screen, up to 2560 pixels wide. */
  #fit(): void {
    if (this.#pictureWidth !== null) {
      this.#drawing.resize(this.#pictureWidth, (this.#pictureWidth * STAGE.h) / STAGE.w);
      return;
    }
    const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const shown = this.root.getBoundingClientRect().width || STAGE.w;
    const width = Math.min(2560, Math.max(480, shown * ratio)) * (this.#lowPower ? 0.67 : 1);
    this.#drawing.resize(width, (width * STAGE.h) / STAGE.w);
  }

  /** Draws the map as it stands now. */
  render(): void {
    this.#dirty = false;
    if (this.#disposed) return;
    const pose = this.#pose();
    const view = viewOf(pose);
    const detail = Math.min(2.1, Math.max(1, (view.focus / 6) ** 0.62));
    const spots = this.#drawPicture(view, detail);
    this.#spots = spots;
    this.#view = view;
    this.#placeOverlays(view, spots);
    this.#minimap.update(this.camera);
  }

  /** How large a variable is drawn, against its size on the flat map: the subject a little larger. */
  #size(n: NodeState): number {
    return 1 + 0.12 * n.lit + 0.1 * Math.min(1, n.flare);
  }

  #drawPicture(view: View, detail: number): Map<string, Spot> {
    const { light, exposure, web } = this.#stage;
    const spots = new Map<string, Spot>();
    const nodes: NodeLook[] = [];
    const lights: Light[] = [];
    for (const c of this.#clusters) {
      const alpha = 0.03 * this.#clusterState.light * light;
      const at = world(c.at, -0.05 * view.focus);
      lights.push({ at, r: (c.r * 1.5) / UNIT, colour: c.colour, alpha, kind: 0 });
    }
    for (const g of this.graph.nodes.values()) {
      const n = this.#nodes.get(g.id) as NodeState;
      const at = world(g, n.z);
      spots.set(g.id, spot(view, at));
      const r = (g.r * this.#size(n)) / UNIT;
      nodes.push({ at, r, gain: n.light * light, glow: (n.halo * 0.55 + n.flare * 0.95) * light });
      const alpha = (n.halo * 0.5 + n.flare * 0.35) * light * exposure;
      if (alpha > 0) {
        lights.push({ at, r: r * 3.6, colour: this.#colours.get(g.colour) as Vec3, alpha, kind: 0 });
      }
    }

    for (const e of this.graph.edges.values()) {
      const i = this.#linkIndex.get(e.id) as number;
      const l = this.#links.get(e.id) as LinkState;
      const za = this.#nodes.get(e.source.id)?.z ?? 0;
      const zb = this.#nodes.get(e.target.id)?.z ?? 0;
      const [p0, c, p1] = this.#threadOf(e.id, za, zb);
      const colour = this.#colours.get(e.colour) as Vec3;
      const share = light * (web + (exposure - web) * l.lit);
      const big = 1 + 0.55 * l.lit * Math.min(1.35, detail);
      // The end its sign gives it: an arrowhead (0), a bar (1), or, when the sign is unknown, a ring (2). The ring
      // keeps its size: a larger one would cover the end of its own thread.
      const [end, size, offset] =
        e.sign === '+'
          ? [0, HEAD_LEN * big, HEAD_LEN]
          : e.sign === '-'
            ? [1, HEAD_LEN * big, 0]
            : [2, RING_R, RING_R];
      this.#linkData.set(
        [
          ...[...p0, e.geom.length / UNIT],
          ...[...c, l.light * share],
          ...[...p1, l.head],
          ...[...colour, l.before * light * web],
          ...[l.lit, 0.036 * detail, (l.width * detail) / UNIT, l.dash],
          ...[l.pulse, l.wave * light * 1.25, e.style === 'dotted' ? 1 : 0, l.tip],
          ...[...l.tone, end],
          ...[size / UNIT, offset / UNIT, 1 + 1.3 * l.lit, 0],
        ],
        i * LINK_FLOATS,
      );
    }

    for (const p of this.#pulses) {
      const e = this.graph.edges.get(p.edge);
      if (!e || p.alpha <= 0) continue;
      const [p0, c, p1] = this.#threadOf(
        e.id,
        this.#nodes.get(e.source.id)?.z ?? 0,
        this.#nodes.get(e.target.id)?.z ?? 0,
      );
      const u = 1 - p.t;
      const at = p0.map(
        (v, i) => u * u * v + 2 * u * p.t * (c[i] as number) + p.t * p.t * (p1[i] as number),
      ) as Vec3;
      const px = p.k / UNIT;
      const alpha = p.alpha * light;
      lights.push({ at, r: 34 * px, colour: p.tone, alpha: alpha * 0.8, kind: 0 });
      lights.push({ at, r: 8.5 * px, colour: p.tone, alpha: alpha * (p.soft ? 0.7 : 1.7), kind: 2 });
    }
    for (const ring of this.#rings) {
      const g = this.graph.nodes.get(ring.node);
      if (!g) continue;
      const r = g.r + 2 + ring.grow * 44 * ring.k;
      lights.push({
        at: world(g, (this.#nodes.get(ring.node)?.z ?? 0) + 0.02),
        r: r / 0.86 / UNIT,
        colour: ring.tone,
        alpha: ring.alpha * light,
        kind: 1,
        thin: Math.min(0.13, (1.8 * ring.k) / r),
      });
    }

    this.#drawing.draw({
      view,
      detail,
      time: this.#time,
      strands: this.#stage.strands,
      links: this.#linkData,
      nodes,
      lights,
      veils: this.#veils,
    });
    return spots;
  }

  /** A link's curve in the 3D world: the flat map's own, between its variables' depths, arched a little forward. */
  #threadOf(id: string, za: number, zb: number): [Vec3, Vec3, Vec3] {
    const { geom } = this.graph.edges.get(id) as { geom: { p0: Vec2; c: Vec2; p1: Vec2; length: number } };
    const arch = 0.09 * (this.#links.get(id)?.lit ?? 0) * (geom.length / UNIT);
    return [world(geom.p0, za), world(geom.c, (za + zb) / 2 + arch), world(geom.p1, zb)];
  }

  #placeOverlays(view: View, spots: ReadonlyMap<string, Spot>): void {
    const show = (el: ElementCSSInlineStyle, on: boolean) => {
      const value = on ? '' : 'none';
      if (el.style.display !== value) el.style.display = value;
    };
    for (const [id, t] of this.#trends) {
      const n = this.#nodes.get(id) as NodeState;
      const s = spots.get(id) as Spot;
      const on = n.trend > 0 && s.ahead;
      show(t.g, on);
      if (!on) continue;
      const k = s.scale * this.#size(n);
      t.g.style.opacity = n.trend.toFixed(3);
      const x = s.x + t.corner.x * k;
      const y = s.y + t.corner.y * k;
      t.g.setAttribute(
        'transform',
        `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.scale.toFixed(4)})`,
      );
      t.body.setAttribute('transform', `scale(${n.trendScale.toFixed(4)})`);
    }
    for (const [id, flag] of this.#flags) {
      const l = this.#links.get(id) as LinkState;
      const level = this.current?.edgeLevel.get(id) ?? 'hidden';
      const alpha = l.flag * Math.min(1, l.light / Math.max(0.01, LINK_LIGHT[level]));
      const e = this.graph.edges.get(id);
      const on = level !== 'hidden' && alpha > 0.003 && !!e;
      show(flag, on);
      if (!on || !e) continue;
      const [p0, c, p1] = this.#threadOf(
        id,
        this.#nodes.get(e.source.id)?.z ?? 0,
        this.#nodes.get(e.target.id)?.z ?? 0,
      );
      const s = spot(view, p0.map((v, i) => (v + 2 * (c[i] as number) + (p1[i] as number)) / 4) as Vec3);
      flag.style.opacity = (alpha * Math.max(0.05, Math.min(1, LINK_LIGHT[level]))).toFixed(3);
      flag.setAttribute(
        'transform',
        `translate(${s.x.toFixed(2)} ${s.y.toFixed(2)}) scale(${s.scale.toFixed(4)})`,
      );
    }

    const move = (el: HTMLElement, x: number, y: number) => {
      el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
    };
    for (const [id, el] of this.#labels) {
      const s = spots.get(id) as Spot;
      show(el, s.ahead && (el.style.opacity !== '0' || this.current?.labels.has(id) === true));
      const g = this.graph.nodes.get(id);
      if (el.style.display === 'none' || !g) continue;
      move(el, s.x, s.y);
      const gap = g.r * this.#size(this.#nodes.get(id) as NodeState) * s.scale + 12;
      el.style.setProperty('--gap', `${gap.toFixed(1)}px`);
    }
    for (const { el, group, aside } of this.#groupLabels.values()) {
      const s = spot(view, world(group.labelAt as Vec2));
      move(el, s.x, s.y + aside.y);
    }
    for (const [id, b] of this.#loopStates) {
      const s = spot(view, world(b.at));
      show(b.g, b.alpha > 0 && s.ahead);
      b.g.style.opacity = b.alpha.toFixed(3);
      b.g.setAttribute(
        'transform',
        `translate(${s.x.toFixed(2)} ${s.y.toFixed(2)}) scale(${(s.scale * b.scale).toFixed(4)})`,
      );
      const name = this.#loopNames.get(id);
      const place = this.#loopNamePlaces.get(id);
      if (name && name.style.opacity !== '0') {
        const w = place?.w ?? name.offsetWidth;
        const box = loopNameBox(place?.side ?? 'below', s.x, s.y, LOOP_BADGE_R * s.scale, w, place?.h ?? 0);
        move(name, box.x, box.y);
      }
      const key = this.#loopKeys.get(id);
      if (!key) continue;
      const d = 2 * LOOP_BADGE_R * s.scale;
      const off = s.x < 0 || s.y < 0 || s.x > STAGE.w || s.y > STAGE.h;
      key.hidden = !this.#shownLoops.has(id) || off;
      key.style.width = key.style.height = `${d.toFixed(1)}px`;
      move(key, s.x - d / 2, s.y - d / 2);
    }
  }

  // ----- Labels -----

  /** Whether a step shows a variable's name. */
  #names(r: ResolvedMap, id: string): boolean {
    return r.labels.has(id) && !this.#standingBack.has(id);
  }

  /**
   * Picks a side for each label as the flat map does, with the same placement, but from where the variables and
   * links land on the stage through the step's final 3D camera. Reports the group labels that do not fit.
   */
  #layoutLabels(r: ResolvedMap, fade = 0): Set<string> {
    const view = viewOf(this.#goal);
    const cam = r.camera;
    // A stage position as the map position the flat camera would show there: the placement's own terms.
    const flat = (s: Spot) => ({
      x: (s.x - STAGE.w / 2) / cam.zoom + cam.cx,
      y: (s.y - STAGE.h / 2) / cam.zoom + cam.cy,
    });
    const hasSubject = [...r.nodeLevel.values()].some((l) => rank(l) >= rank('focus'));
    const z = (id: string) => depthOf(id, r.nodeLevel.get(id) ?? 'hidden', hasSubject, view.focus);
    const place = (p: Vec2, depth = 0) => spot(view, world(p, depth));
    const seen: LabelGraph = {
      nodes: new Map(
        [...this.graph.nodes.values()].map((n) => {
          const s = place(n, z(n.id));
          return [n.id, { ...flat(s), r: (n.r * 1.12 * s.scale) / cam.zoom }];
        }),
      ),
      edges: new Map(
        [...this.graph.edges.values()].map((e) => {
          const [za, zb] = [z(e.source.id), z(e.target.id)];
          const { p0, c, p1 } = e.geom;
          const geom = {
            p0: flat(place(p0, za)),
            c: flat(place(c, (za + zb) / 2)),
            p1: flat(place(p1, zb)),
          };
          return [e.id, { source: e.source, target: e.target, sign: e.sign, geom }];
        }),
      ),
    };

    // A step with few names shows them larger, as the film does.
    this.root.classList.toggle('few-labels', r.labels.size <= 8);
    const requests: LabelRequest[] = [];
    for (const [id, el] of this.#labels) {
      const node = this.graph.nodes.get(id);
      const lines = this.#labelLines.get(id);
      if (!node || !lines) continue;
      const text = r.labelText[id] ?? node.label;
      if (lines.text.textContent !== text) lines.text.textContent = text;
      const category = r.categoryWords[id];
      lines.category.hidden = category === undefined;
      if (lines.category.textContent !== (category ?? '')) lines.category.textContent = category ?? '';
      el.classList.toggle('word', id in r.labelText);
      if (!r.labels.has(id)) continue;
      el.style.display = '';
      const priority = rank(r.nodeLevel.get(id));
      requests.push({ id, w: el.offsetWidth, h: el.offsetHeight, preferred: node.labelSide, priority });
    }
    const edges = [...r.edgeLevel].flatMap(([id, level]) => {
      const weight = EDGE_LABEL_WEIGHT[level];
      return weight ? [{ id, weight }] : [];
    });
    const nodes = [...r.nodeLevel].filter(([, l]) => rank(l) >= rank('dim')).map(([id]) => id);
    const reserved = [...this.reserve(), ...(r.show && r.minimap ? [MINIMAP_BOX] : [])];

    const hiddenGroups = new Set<string>();
    const groupBoxes: Box[] = [];
    for (const [id, { el, group, aside }] of this.#groupLabels) {
      const p = place(group.labelAt as Vec2);
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const at = (dy: number) => ({ x: p.x - w / 2, y: p.y - h / 2 + dy, w, h });
      const free = (box: Box) =>
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + w <= STAGE.w &&
        box.y + h <= STAGE.h &&
        !reserved.some((b) => box.x < b.x + b.w && box.x + w > b.x && box.y < b.y + b.h && box.y + h > b.y);
      // This camera frames the map a little tighter, which can push a label just under the text above it: it
      // stands aside by as little as it takes. Only one the flat map would hide too is hidden.
      const dy = ASIDE.find((d) => free(at(d)));
      if (dy === undefined) hiddenGroups.add(id);
      else {
        if (r.categoryLabels) groupBoxes.push(at(dy));
        this.#tween(aside, { y: dy }, fade);
      }
    }

    // The ▲/▼ badges as drawn: at their corners on the flat map, whichever this camera would have chosen.
    for (const id of Object.keys(r.trends)) {
      const node = this.graph.nodes.get(id);
      const corner = this.#trends.get(id)?.corner;
      if (!node || !corner) continue;
      const s = place(node, z(id));
      const d = (BADGE_R + 2) * s.scale;
      const k = 1.12 * s.scale;
      reserved.push({ x: s.x + corner.x * k - d, y: s.y + corner.y * k - d, w: 2 * d, h: 2 * d });
    }

    // And the loop badges, which the flat map's labels may cover.
    const discs = r.loops.flatMap((id) => {
      const b = this.#loopStates.get(id);
      if (!b) return [];
      const s = place(b.at);
      const d = LOOP_BADGE_R * s.scale;
      return [{ x: s.x - d, y: s.y - d, w: 2 * d, h: 2 * d }];
    });

    const sides = placeLabels(requests, {
      graph: seen,
      camera: cam,
      edges,
      nodes,
      badges: [],
      reserved: [...reserved, ...groupBoxes, ...discs],
    });
    for (const [id, side] of sides) this.#setSide(id, side, id in r.labelText);

    const boxes = requests.flatMap((req) => {
      const node = this.graph.nodes.get(req.id);
      const side = sides.get(req.id);
      if (!node || !side) return [];
      const s = place(node, z(req.id));
      const lit = req.priority >= rank('focus');
      const box = boxFor(side, s.x, s.y, node.r * (lit ? 1.12 : 1) * s.scale + 12, req.w, req.h);
      const weight = req.priority * 1e4 + node.r * 100 + (this.#degrees.get(req.id) ?? 0);
      return [{ id: req.id, lit, weight, box }];
    });
    // With category words on, every variable in view must show its name: colour alone would not do.
    this.#standingBack = this.#categoryWords ? new Set() : namesStandingBack(boxes);
    const labels = boxes.filter(({ id }) => !this.#standingBack.has(id)).map(({ box }) => box);
    const loops = r.loops.flatMap((id) => {
      const b = this.#loopStates.get(id);
      return b ? [{ id, at: flat(place(b.at)) }] : [];
    });
    const named = new Set(r.loopNames);
    const names = loops.flatMap(({ id, at }) => {
      const el = this.#loopNames.get(id);
      return el && named.has(id) ? [{ id, at, w: el.offsetWidth, h: el.offsetHeight }] : [];
    });
    const nameSides = placeLoopNames(names, {
      graph: seen,
      camera: cam,
      nodes,
      badges: [],
      labels,
      reserved: [...reserved, ...groupBoxes],
      loops,
    });
    for (const { id, w, h } of names)
      this.#loopNamePlaces.set(id, { side: nameSides.get(id) ?? 'below', w, h });
    return hiddenGroups;
  }

  #setSide(id: string, side: LabelSide, word: boolean): void {
    const el = this.#labels.get(id);
    if (el) el.className = `map-label pos-${side}${word ? ' word' : ''}`;
  }

  // ----- Motion -----

  #tween(target: object, props: Props, duration: number, ease: TweenOptions['ease'] = 'power2.out'): void {
    if (duration <= 0) this.#motion.set(target, props);
    else this.#motion.to(target, props, { duration, ease, onUpdate: () => this.#changed() });
  }

  /** A tween in a step's timeline that redraws the picture as it goes. */
  #along(tl: Timeline, target: object, props: Props, options: TweenOptions): void {
    // The step's own tweens win over a fade still running from the step before.
    this.#motion.killTweensOf(target, Object.keys(props));
    tl.to(target, props, { ...options, onUpdate: () => this.#changed() });
  }

  // ----- The rest of what a story's map offers -----

  /** The flat map's camera, now: what of the map is in view. */
  get camera(): Camera {
    return { cx: this.#shot.cx, cy: this.#shot.cy, zoom: Math.exp(this.#shot.lz) };
  }

  setGeometry(graph: Graph): void {
    this.graph = graph;
    const corners = badgeOffsets(graph);
    for (const [id, t] of this.#trends) t.corner = corners.get(id) ?? { x: 0, y: 0 };
    this.#changed();
  }

  setLowPower(on: boolean): void {
    if (this.#lowPower === on) return;
    this.#lowPower = on;
    // A camera that drifts draws every frame: held still, the map draws only while something moves.
    this.#drift?.kill();
    this.#drift = null;
    Object.assign(this.#lean, { x: 0, y: 0, w: 0 });
    this.#startDrift();
    this.#fit();
    this.#changed();
  }

  setPictureWidth(width: number | null): void {
    this.#pictureWidth = width;
    this.#fit();
    this.#changed();
  }

  picture(): HTMLCanvasElement {
    this.render();
    return this.#drawing.canvas;
  }

  bounds(): { x0: number; y0: number; x1: number; y1: number } | null {
    this.render();
    const view = this.#view;
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const take = (x: number, y: number, r: number) => {
      box.x0 = Math.min(box.x0, x - r);
      box.y0 = Math.min(box.y0, y - r);
      box.x1 = Math.max(box.x1, x + r);
      box.y1 = Math.max(box.y1, y + r);
    };
    if (!view || this.#stage.light <= 0) return null;
    for (const [id, s] of this.#spots) {
      const n = this.#nodes.get(id) as NodeState;
      const g = this.graph.nodes.get(id);
      if (g && n.light > 0 && s.ahead) take(s.x, s.y, g.r * this.#size(n) * s.scale);
    }
    for (const e of this.graph.edges.values()) {
      const l = this.#links.get(e.id) as LinkState;
      if (Math.max(l.light, l.before) <= 0) continue;
      const depth = (id: string) => this.#nodes.get(id)?.z ?? 0;
      const [p0, c, p1] = this.#threadOf(e.id, depth(e.source.id), depth(e.target.id));
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const at = p0.map(
          (v, k) => (1 - t) ** 2 * v + 2 * (1 - t) * t * (c[k] as number) + t * t * (p1[k] as number),
        ) as Vec3;
        const s = spot(view, at);
        if (s.ahead) take(s.x, s.y, 4 * s.scale);
      }
    }
    return Number.isFinite(box.x0) ? box : null;
  }

  setCategoryWords(on: boolean): void {
    if (this.#categoryWords === on) return;
    this.#categoryWords = on;
    if (!this.current) return;
    const r = resolveMap(this.#project, this.graph, this.#state, { categoryWords: on });
    this.current = r;
    // While the presenter has paused to explain, the change shows at once: a paused fade would never end.
    const duration = this.#motion.paused ? 0 : WORDS_FADE;
    const showLabels = (hiddenGroups: Set<string>, fade: number) => {
      for (const [id, el] of this.#labels) this.#tween(el, { opacity: this.#names(r, id) ? 1 : 0 }, fade);
      for (const [id, { el }] of this.#groupLabels)
        this.#tween(el, { opacity: r.categoryLabels && !hiddenGroups.has(id) ? 1 : 0 }, fade);
      this.#changed();
    };
    const lines = [...this.#labelLines.values()].map((l) => l.category);
    if (on) {
      const hiddenGroups = this.#layoutLabels(r, duration);
      for (const category of lines) {
        this.#motion.set(category, { opacity: category.hidden ? 1 : 0 });
        if (!category.hidden) this.#tween(category, { opacity: 1 }, duration);
      }
      showLabels(hiddenGroups, duration);
      return;
    }
    for (const category of lines) if (!category.hidden) this.#tween(category, { opacity: 0 }, duration);
    for (const [id, el] of this.#labels) if (!r.labels.has(id)) this.#tween(el, { opacity: 0 }, duration);
    const settle = () => {
      if (this.#categoryWords || this.current !== r) return;
      const hiddenGroups = this.#layoutLabels(r);
      for (const category of lines) this.#motion.set(category, { opacity: 1 });
      showLabels(hiddenGroups, 0);
    };
    if (duration === 0) settle();
    else this.#motion.delayedCall(duration, settle);
  }

  get categoryWords(): boolean {
    return this.#categoryWords;
  }

  relayout(): void {
    if (!this.current) return;
    const before = this.#standingBack;
    const hiddenGroups = this.#layoutLabels(this.current);
    for (const [id, el] of this.#labels) {
      if (before.has(id) !== this.#standingBack.has(id))
        this.#motion.set(el, { opacity: this.#names(this.current, id) ? 1 : 0 });
    }
    for (const [id, { el }] of this.#groupLabels) {
      this.#motion.set(el, { opacity: this.current.categoryLabels && !hiddenGroups.has(id) ? 1 : 0 });
    }
    this.#changed();
  }

  dispose(): void {
    this.#disposed = true;
    if (typeof window !== 'undefined') window.removeEventListener('resize', this.#onResize);
    this.#stopAmbient();
    this.#running?.kill();
    this.#camTween?.kill();
    this.#drift?.kill();
    this.#drawing.dispose();
    this.root.remove();
  }
}

/** How far a group's label may stand aside, nearest first (stage pixels). */
const ASIDE = [0, ...Array.from({ length: 10 }, (_, i) => [4 * (i + 1), -4 * (i + 1)]).flat()];

type Vec2 = { x: number; y: number };
