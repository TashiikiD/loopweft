// The rules that stage any map in three dimensions, in place of the hand direction the landing page's film had.
// Pure and deterministic (Node-safe): where the camera stands, how far back each variable sits, and where a
// point of the map lands on the stage.
//
// Depth is staging, never data: it says only what a step's levels already say (what the step is about stands
// at the map's own plane; the rest sits behind it), plus a small fixed scatter so the web has some thickness.
import { type Camera, STAGE } from '@loopweft/layout';
import type { Level } from '@loopweft/model';

/** Map units (stage pixels at zoom 1) to one unit of the 3D world. */
export const UNIT = 100;
/** The lens: a long one, as in the film, so the map is never distorted much. */
export const FOV = 32;
const TAN = Math.tan((FOV * Math.PI) / 360);

export type Vec3 = [number, number, number];

export interface Pt {
  x: number;
  y: number;
}

/** A map point in the 3D world, `z` in front of (+) or behind (−) the map's plane. */
export const world = (p: Pt, z = 0): Vec3 => [(p.x - STAGE.w / 2) / UNIT, (STAGE.h / 2 - p.y) / UNIT, z];

/** How far the camera stands for the map's plane to show at `zoom`, exactly as the flat map does. */
export const distanceFor = (zoom: number): number => STAGE.h / (2 * TAN * UNIT * zoom);

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

/** Two numbers in [0, 1) from an id: the same on every run and machine (FNV-1a, then two mixes). */
export function scatter(id: string): [number, number] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const mix = (n: number) => {
    let t = Math.imul(n ^ (n >>> 15), 2246822507);
    t = Math.imul(t ^ (t >>> 13), 3266489909);
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  };
  return [mix(h), mix(h ^ 0x9e3779b9)];
}

/**
 * How far behind (−) or in front of (+) the map's plane a variable sits. With a subject (something at focus
 * or active), the subject keeps to the plane and the rest falls back, the faintest furthest; without one, the
 * whole map lies nearly flat. In proportion to the camera's distance, so it looks alike at every zoom.
 */
export function depthOf(id: string, level: Level, hasSubject: boolean, distance: number): number {
  const [a, b] = scatter(id);
  const spread = (b - 0.5) * 2;
  if (!hasSubject) return spread * 0.02 * distance;
  switch (level) {
    case 'active':
    case 'focus':
      return spread * 0.018 * distance;
    case 'normal':
      return -(0.01 + 0.05 * a) * distance;
    case 'dim':
      return -(0.05 + 0.13 * a) * distance;
    default:
      return -(0.07 + 0.17 * a) * distance;
  }
}

/** Where the camera is: the flat map's camera, then turned about a pivot on the map (in map units). */
export interface Pose {
  cx: number;
  cy: number;
  /** The natural logarithm of the zoom, so zooming feels even. */
  lz: number;
  /** Turned to the right (+) or left (−), and raised (+), in radians. */
  yaw: number;
  pitch: number;
  px: number;
  py: number;
}

/**
 * The camera for a step. It frames what the flat map's camera frames, then steps to the side: outwards, away
 * from the middle of the map, so that the rest of the web runs off into the distance behind the subject. The
 * closer the step looks, the further it steps aside. The film's own angles follow this, near enough.
 */
export function poseFor(camera: Camera, subject: readonly Pt[], all: readonly Pt[]): Pose {
  const middle = (pts: readonly Pt[]) => {
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
      half: Math.max(1, (Math.max(...xs) - Math.min(...xs)) / 2),
    };
  };
  const base = { cx: camera.cx, cy: camera.cy, lz: Math.log(camera.zoom) };
  if (all.length === 0) return { ...base, yaw: 0, pitch: 0, px: camera.cx, py: camera.cy };
  const map = middle(all);
  // Nothing in particular to look at: the whole map, face on, just as the flat one lies.
  if (subject.length === 0) return { ...base, yaw: 0, pitch: 0, px: map.x, py: map.y };
  const at = middle(subject);
  const aside = clamp((at.x - map.x) / map.half, -1, 1);
  const near = clamp((camera.zoom - 0.9) / 0.9);
  const side = (aside < 0 ? -1 : 1) * Math.max(0.4, Math.abs(aside));
  return { ...base, yaw: side * (0.07 + 0.27 * near), pitch: 0.04 + 0.05 * near, px: at.x, py: at.y };
}

/** The camera's place and axes in the 3D world. */
export interface View {
  at: Vec3;
  right: Vec3;
  up: Vec3;
  /** From the scene towards the camera. */
  back: Vec3;
  /** How far the pivot is in front of the camera: what is in focus. */
  focus: number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function viewOf(pose: Pose): View {
  const [sy, cy] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
  const [sp, cp] = [Math.sin(pose.pitch), Math.cos(pose.pitch)];
  const right: Vec3 = [cy, 0, -sy];
  const up: Vec3 = [-sp * sy, cp, -sp * cy];
  const back: Vec3 = [sy * cp, sp, cy * cp];
  const pivot = world({ x: pose.px, y: pose.py });
  const head = world({ x: pose.cx, y: pose.cy }, distanceFor(Math.exp(pose.lz)));
  // The head-on camera, carried round the pivot with its axes.
  const [x, y, z] = [head[0] - pivot[0], head[1] - pivot[1], head[2] - pivot[2]];
  const at = [0, 1, 2].map(
    (i) => (pivot[i] as number) + (right[i] as number) * x + (up[i] as number) * y + (back[i] as number) * z,
  ) as Vec3;
  return { at, right, up, back, focus: z };
}

export interface Spot {
  /** Stage pixels. */
  x: number;
  y: number;
  /** Stage pixels to one map unit there (the flat map's zoom). */
  scale: number;
  /** False behind the camera, where the point has no place on the stage. */
  ahead: boolean;
}

/** Where a point of the 3D world lands on the stage. */
export function spot(view: View, p: Vec3): Spot {
  const d: Vec3 = [p[0] - view.at[0], p[1] - view.at[1], p[2] - view.at[2]];
  const depth = -dot(d, view.back);
  const k = STAGE.h / (2 * TAN * Math.max(0.05, depth));
  return {
    x: STAGE.w / 2 + dot(d, view.right) * k,
    y: STAGE.h / 2 - dot(d, view.up) * k,
    scale: k / UNIT,
    ahead: depth > 0.05,
  };
}

/** Strands in a lit link's thread: rich when a few links are lit, lighter when many are. */
export const strandsFor = (lit: number): number =>
  lit <= 12 ? 22 : lit <= 24 ? 16 : lit <= 60 ? 11 : lit <= 150 ? 6 : 3;

/**
 * The light of each lit thread, by how many are lit and how many meet at one variable: threads add their light
 * up, so many of them would burn out to white, and their colours with it. The same for every lit thread of a
 * step, so that one looking brighter than another never seems to mean something.
 */
export const exposureFor = (lit: number, meeting: number): number =>
  Math.min(1, (36 / Math.max(1, lit)) ** 0.85, (12 / Math.max(1, meeting)) ** 0.6);

/** The light of each thread that is not lit, by how many show: a dense web stays a background. */
export const webFor = (shown: number): number => Math.min(1, (140 / Math.max(1, shown)) ** 0.8);

export interface NameBox {
  id: string;
  /** Part of what the step is about. */
  lit: boolean;
  /** The higher is kept first: how strongly it shows, how large it is, how much it is linked. */
  weight: number;
  box: { x: number; y: number; w: number; h: number };
}

/**
 * The names that stand back on a crowded map: those of the background that would land on another name, or be
 * cut off by the edge of the stage. A name the step is about always shows, wherever it lands. The variables themselves are still drawn.
 */
export function namesStandingBack(names: readonly NameBox[]): Set<string> {
  const back = new Set<string>();
  const kept: NameBox['box'][] = [];
  const order = [...names].sort(
    (a, b) =>
      Number(b.lit) - Number(a.lit) || b.weight - a.weight || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  for (const { id, lit, box } of order) {
    const lands = kept.some(
      (k) =>
        Math.min(box.x + box.w, k.x + k.w) - Math.max(box.x, k.x) > 3 &&
        Math.min(box.y + box.h, k.y + k.h) - Math.max(box.y, k.y) > 3,
    );
    const cut = box.x < 0 || box.y < 0 || box.x + box.w > STAGE.w || box.y + box.h > STAGE.h;
    if ((lands || cut) && !lit) back.add(id);
    else kept.push(box);
  }
  return back;
}

/** How much a move draws back on its way, by how far it pans (in screens): short moves do not. */
export const liftFor = (from: Pose, to: Pose): number => {
  const zoom = Math.exp(Math.min(from.lz, to.lz));
  const screens = Math.hypot(to.cx - from.cx, to.cy - from.cy) * (zoom / STAGE.w);
  return 0.55 * clamp(screens - 0.08, 0, 0.6);
};
