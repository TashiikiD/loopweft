// Source: the renderer of the landing page's film (MotionForge experiments/windows/showcase/film.mjs, private,
// commit ee4e494), adapted for Loopweft: it draws one moment of any map from plain numbers, in one pass instead of 32 or more.
// It knows nothing of steps or time; view.ts works out what each moment holds.

import { STAGE } from '@loopweft/layout';
import {
  AddEquation,
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CustomBlending,
  DataTexture,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Float32BufferAttribute,
  FloatType,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  NoBlending,
  NoToneMapping,
  OneFactor,
  OrthographicCamera,
  Shape as Outline,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  RGBAFormat,
  RGBFormat,
  Scene,
  ShaderMaterial,
  type ShaderMaterialParameters,
  SphereGeometry,
  TorusGeometry,
  UnsignedInt101111Type,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { seededRandom } from '../ambient.ts';
import type { Shape } from '../graph.ts';
import { FOV, type Vec3, type View } from './rules.ts';
import {
  DOWN_FS,
  DUST_FS,
  DUST_VS,
  GRADE_FS,
  LIGHT_FS,
  LIGHT_VS,
  NODE_FS,
  NODE_VS,
  RING_FS,
  RING_VS,
  SCREEN_VS,
  THREAD_FS,
  THREAD_VS,
  TIP_FS,
  TIP_VS,
  UP_FS,
} from './shaders.ts';

/**
 * A link's state, eight texels of four numbers, as the shaders read it:
 *   0 its start (x, y, z), its length       4 how lit (0–1), its thread's radius, a strand's half width, dashed (0–1)
 *   1 its bend (x, y, z), its light         5 its pulse's place (0–1), the pulse's light, dotted (0/1), its end's light
 *   2 its end (x, y, z), how far it drew    6 the pulse's colour, which end it has (0 arrowhead, 1 bar, 2 ring)
 *   3 its colour, its light before drawing  7 its end marker's size and offset, the marker's gain, unused
 */
export const LINK_TEXELS = 8;
export const LINK_FLOATS = LINK_TEXELS * 4;
/** The strands a lit link can have. */
export const MAX_STRANDS = 22;
const SEGMENTS = 72;
const GLOW_LEVELS = 6;

export interface NodeLook {
  at: Vec3;
  /** Its radius in the 3D world. */
  r: number;
  gain: number;
  glow: number;
}

export interface Light {
  at: Vec3;
  r: number;
  colour: Vec3;
  alpha: number;
  /** 0 a soft halo, 1 a ring, 2 a pulse's core. */
  kind: 0 | 1 | 2;
  /** A ring's thickness, as a share of its radius. */
  thin?: number;
}

/** A stretch of the stage (stage pixels) to keep darker, by `a` (0–1). */
export interface Veil {
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
}
/** The most veils at once. */
export const VEILS = 6;

export interface Moment {
  view: View;
  /** How much larger threads are woven than at the film's own distance, so they read from further away. */
  detail: number;
  /** Seconds, for the threads' slow turn. */
  time: number;
  strands: number;
  links: Float32Array;
  nodes: readonly NodeLook[];
  lights: readonly Light[];
  veils: readonly Veil[];
}

/** What draws the moments: the real scene, or a stand-in where there is no graphics chip (tests). */
export interface Drawing {
  readonly canvas: HTMLCanvasElement;
  /** Which links have strands to draw. */
  weave(links: readonly number[]): void;
  /** The picture's size in real pixels. */
  resize(width: number, height: number): void;
  draw(moment: Moment): void;
  dispose(): void;
}

/** A colour as the light the shaders add up. */
export function lightOf(colour: string): Vec3 {
  const c = new Color(colour);
  return [c.r, c.g, c.b];
}

function outline(points: Array<[number, number]>): Outline {
  const o = new Outline();
  points.forEach(([x, y], i) => {
    if (i) o.lineTo(x, y);
    else o.moveTo(x, y);
  });
  o.closePath();
  return o;
}

const BEVEL = 0.13;

/** A flat glyph with some thickness and rounded edges, as wide as the flat map draws it. */
function slab(shape: Outline): BufferGeometry {
  const g = new ExtrudeGeometry(shape, {
    depth: 0.7,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelOffset: -BEVEL,
    bevelSegments: 4,
    curveSegments: 10,
  });
  return g.translate(0, 0, -0.35);
}

/** A regular polygon, its first corner at `start` radians (the flat map's glyph, whose y runs down). */
const polygon = (sides: number, r: number, start: number) =>
  outline(
    Array.from({ length: sides }, (_, i) => {
      const a = start + (i * 2 * Math.PI) / sides;
      return [r * Math.cos(a), -r * Math.sin(a)];
    }),
  );

function square(s: number, r: number): Outline {
  const o = new Outline();
  o.moveTo(-s + r, -s);
  o.lineTo(s - r, -s);
  o.quadraticCurveTo(s, -s, s, -s + r);
  o.lineTo(s, s - r);
  o.quadraticCurveTo(s, s, s - r, s);
  o.lineTo(-s + r, s);
  o.quadraticCurveTo(-s, s, -s, s - r);
  o.lineTo(-s, -s + r);
  o.quadraticCurveTo(-s, -s, -s + r, -s);
  return o;
}

/** Each role shape as a solid of radius 1, its outline the flat map's glyph (glyphs.ts). */
function solids(shape: Shape): BufferGeometry[] {
  switch (shape) {
    case 'ring':
      return [new TorusGeometry(0.98, 0.16, 18, 56), new SphereGeometry(0.42, 32, 20)];
    case 'rounded-square':
      return [slab(square(0.9, 0.306))];
    case 'square':
      return [slab(square(0.9, 0.072))];
    case 'octagon':
      return [slab(polygon(8, 1.24, Math.PI / 8))];
    case 'diamond':
      return [slab(polygon(4, 1.3, -Math.PI / 2))];
    case 'triangle':
      return [slab(polygon(3, 1.42, -Math.PI / 2))];
    case 'hexagon':
      return [slab(polygon(6, 1.16, -Math.PI / 2))];
    default:
      return [new SphereGeometry(1, 48, 32)];
  }
}

const material = (p: ShaderMaterialParameters) => new ShaderMaterial({ glslVersion: GLSL3, ...p });
const additive = {
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  premultipliedAlpha: true,
} as const;

export interface SceneOptions {
  links: number;
  nodes: ReadonlyArray<{ shape: Shape; colour: string }>;
  /** The stage's colour, and the colour of the dust in the air. */
  background: string;
  dust: string;
  /** Edge smoothing samples (0 for none). */
  samples?: number;
  /** Colours in 32 bits a pixel rather than 64: half the memory traffic, which is what a small chip runs out of. */
  compact?: boolean;
}

export class CinematicScene implements Drawing {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(FOV, 16 / 9, 0.1, 200);
  readonly #texture: DataTexture;
  readonly #threads: InstancedBufferGeometry;
  readonly #aLink: InstancedBufferAttribute;
  readonly #aStrand: InstancedBufferAttribute;
  readonly #solids: Array<{ meshes: Mesh[]; material: ShaderMaterial }> = [];
  readonly #lights: InstancedBufferGeometry;
  readonly #shared: Record<string, { value: unknown }>;
  readonly #centre = new Vector3();
  readonly #samples: number;
  readonly #compact: boolean;
  readonly #links: number;
  #lightRoom = 256;
  #picture: WebGLRenderTarget | null = null;
  #glow: WebGLRenderTarget[] = [];
  readonly #flat = new Scene();
  readonly #flatCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly #screen: Mesh;
  readonly #down: ShaderMaterial;
  readonly #up: ShaderMaterial;
  readonly #grade: ShaderMaterial;

  constructor(o: SceneOptions) {
    this.canvas = document.createElement('canvas');
    this.#links = o.links;
    this.#samples = o.samples ?? 4;
    this.#compact = o.compact ?? true;
    this.gl = new WebGLRenderer({
      canvas: this.canvas,
      powerPreference: 'high-performance',
      antialias: false,
      depth: false,
      stencil: false,
      alpha: false,
    });
    this.gl.autoClear = false;
    this.gl.toneMapping = NoToneMapping;
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    this.#camera.matrixAutoUpdate = false;

    const rows = Math.max(1, o.links);
    this.#texture = new DataTexture(
      new Float32Array(rows * LINK_FLOATS),
      LINK_TEXELS,
      rows,
      RGBAFormat,
      FloatType,
    );
    const u = {
      uLinks: { value: this.#texture },
      uDetail: { value: 1 },
      uTime: { value: 0 },
      uFocus: { value: 10 },
      uPixels: { value: 1000 },
      uAperture: { value: 0 },
      uStrands: { value: MAX_STRANDS },
      uMinPx: { value: 0.62 },
    };
    this.#shared = u;

    // Every thread at once: a strip of ribbon, once for each strand of each link.
    const strip = new InstancedBufferGeometry();
    const at: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      at.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
      if (i < SEGMENTS) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    }
    strip.setAttribute('position', new Float32BufferAttribute(at, 3));
    strip.setIndex(index);
    const room = rows * (MAX_STRANDS + 1);
    this.#aLink = new InstancedBufferAttribute(new Float32Array(room), 1);
    this.#aStrand = new InstancedBufferAttribute(new Float32Array(room), 1);
    strip.setAttribute('aLink', this.#aLink);
    strip.setAttribute('aStrand', this.#aStrand);
    this.#threads = strip;
    const threads = new Mesh(
      strip,
      material({ ...additive, side: 2, uniforms: u, vertexShader: THREAD_VS, fragmentShader: THREAD_FS }),
    );
    this.#add(threads);
    this.weave([]);

    // Arrowheads, bars and rings, as large as the flat map's (geometry.ts), one of each for every link.
    const cone = new ConeGeometry(0.5, 1, 24).translate(0, -0.5, 0);
    const bar = new BoxGeometry(1.4, 0.3, 0.3);
    const ring = new PlaneGeometry(2.6, 2.6);
    for (const [shape, isBar, vertexShader, fragmentShader] of [
      [cone, 0, TIP_VS, TIP_FS],
      [bar, 1, TIP_VS, TIP_FS],
      [ring, 0, RING_VS, RING_FS],
    ] as const) {
      const g = new InstancedBufferGeometry();
      g.setIndex(shape.getIndex());
      g.setAttribute('position', shape.getAttribute('position'));
      g.setAttribute('normal', shape.getAttribute('normal'));
      g.setAttribute(
        'aLink',
        new InstancedBufferAttribute(
          Float32Array.from({ length: rows }, (_, i) => i),
          1,
        ),
      );
      g.instanceCount = o.links;
      const tips = new Mesh(
        g,
        material({
          ...additive,
          uniforms: { ...u, uIsBar: { value: isBar } },
          vertexShader,
          fragmentShader,
        }),
      );
      this.#add(tips);
    }

    const shapes = new Map<Shape, BufferGeometry[]>();
    for (const n of o.nodes) {
      const parts = shapes.get(n.shape) ?? solids(n.shape);
      shapes.set(n.shape, parts);
      const m = material({
        uniforms: {
          uColour: { value: new Color(n.colour) },
          uGain: { value: 0 },
          uGlow: { value: 0 },
          uFocus: u.uFocus,
        },
        vertexShader: NODE_VS,
        fragmentShader: NODE_FS,
      });
      const meshes = parts.map((g) => new Mesh(g, m));
      this.#scene.add(...meshes);
      this.#solids.push({ meshes, material: m });
    }

    const quad = new PlaneGeometry(2, 2);
    this.#lights = new InstancedBufferGeometry();
    this.#lights.setIndex(quad.getIndex());
    this.#lights.setAttribute('position', quad.getAttribute('position'));
    this.#lightAttributes();
    this.#add(
      new Mesh(
        this.#lights,
        material({ ...additive, uniforms: {}, vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS }),
      ),
    );

    // Dust: pure atmosphere, the same motes every time, far too small and faint to pass for variables.
    const random = seededRandom(41);
    const motes = Float32Array.from({ length: 420 * 3 }, random);
    const dust = new Points(
      new InstancedBufferGeometry().setAttribute('position', new Float32BufferAttribute(motes, 3)),
      material({
        ...additive,
        uniforms: {
          uPixels: u.uPixels,
          uFocus: u.uFocus,
          uSpan: { value: 20 },
          uCentre: { value: this.#centre },
          uColour: { value: new Color(o.dust) },
        },
        vertexShader: DUST_VS,
        fragmentShader: DUST_FS,
      }),
    );
    dust.frustumCulled = false;
    this.#scene.add(dust);

    const pass = (p: ShaderMaterialParameters) =>
      material({ vertexShader: SCREEN_VS, depthTest: false, depthWrite: false, blending: NoBlending, ...p });
    this.#down = pass({
      uniforms: { uMap: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } },
      fragmentShader: DOWN_FS,
    });
    this.#up = pass({
      uniforms: { uMap: { value: null }, uTexel: { value: new Vector2() }, uWeight: { value: 1 } },
      fragmentShader: UP_FS,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
    });
    const bg = new Color(o.background);
    this.#grade = pass({
      uniforms: {
        uMap: { value: null },
        uGlow: { value: null },
        uGlowGain: { value: 0.3 },
        uCentre: { value: bg.clone().multiplyScalar(1.25) },
        uEdge: { value: bg.clone().multiplyScalar(0.12) },
        uAspect: { value: 16 / 9 },
        uVeils: { value: Array.from({ length: VEILS }, () => new Vector4()) },
        uVeiled: { value: new Array(VEILS).fill(0) },
      },
      fragmentShader: GRADE_FS,
    });
    this.#screen = new Mesh(quad, this.#grade);
    this.#screen.frustumCulled = false;
    this.#flat.add(this.#screen);
  }

  #add(mesh: Mesh): void {
    // Placed by its shader, so its own bounds mean nothing.
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    this.#scene.add(mesh);
  }

  #lightAttributes(): void {
    for (const [name, size] of [
      ['aPlace', 4],
      ['aTint', 4],
      ['aKind', 2],
    ] as const) {
      const a = new InstancedBufferAttribute(new Float32Array(this.#lightRoom * size), size);
      a.setUsage(DynamicDrawUsage);
      this.#lights.setAttribute(name, a);
    }
  }

  weave(links: readonly number[]): void {
    let n = 0;
    const put = (link: number, strand: number) => {
      this.#aLink.array[n] = link;
      this.#aStrand.array[n] = strand;
      n++;
    };
    for (let i = 0; i < this.#links; i++) put(i, -1);
    for (const link of links) for (let s = 0; s < MAX_STRANDS; s++) put(link, s);
    this.#threads.instanceCount = n;
    this.#aLink.needsUpdate = true;
    this.#aStrand.needsUpdate = true;
  }

  resize(width: number, height: number): void {
    const [w, h] = [Math.max(16, Math.round(width)), Math.max(9, Math.round(height))];
    if (this.#picture?.width === w && this.#picture.height === h) return;
    this.gl.setSize(w, h, false);
    this.#picture?.dispose();
    for (const g of this.#glow) g.dispose();
    const options = {
      ...(this.#compact
        ? { format: RGBFormat, type: UnsignedInt101111Type }
        : { format: RGBAFormat, type: HalfFloatType }),
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
    };
    this.#picture = new WebGLRenderTarget(w, h, { ...options, samples: this.#samples });
    this.#glow = Array.from({ length: GLOW_LEVELS }, (_, i) => {
      const k = 2 ** (i + 1);
      return new WebGLRenderTarget(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)), {
        ...options,
        depthBuffer: false,
      });
    });
    this.#camera.aspect = w / h;
    this.#camera.updateProjectionMatrix();
  }

  draw(m: Moment): void {
    const picture = this.#picture;
    if (!picture) return;
    const { view } = m;
    const matrix = new Matrix4().makeBasis(
      new Vector3(...view.right),
      new Vector3(...view.up),
      new Vector3(...view.back),
    );
    this.#camera.matrix.copy(matrix.setPosition(...view.at));
    this.#camera.matrixWorldNeedsUpdate = true;

    const u = this.#shared as Record<string, { value: number }>;
    const set = (name: string, value: number) => {
      (u[name] as { value: number }).value = value;
    };
    set('uDetail', m.detail);
    set('uTime', m.time);
    set('uFocus', view.focus);
    set('uStrands', m.strands);
    set('uPixels', picture.height / (2 * Math.tan((FOV * Math.PI) / 360)));
    // The lens's opening: far things soften a little, more when the camera is close (as in the film).
    set('uAperture', 0.05 * (Math.min(view.focus, 14) / 6));
    this.#centre.set(...view.at).addScaledVector(new Vector3(...view.back), -view.focus);

    (this.#texture.image.data as Float32Array).set(m.links);
    this.#texture.needsUpdate = true;

    m.nodes.forEach((n, i) => {
      const solid = this.#solids[i];
      if (!solid) return;
      const shown = n.gain > 0.002;
      for (const mesh of solid.meshes) {
        mesh.visible = shown;
        mesh.position.set(...n.at);
        mesh.scale.setScalar(n.r);
      }
      (solid.material.uniforms.uGain as { value: number }).value = n.gain;
      (solid.material.uniforms.uGlow as { value: number }).value = n.glow;
    });

    if (m.lights.length > this.#lightRoom) {
      this.#lightRoom = Math.max(m.lights.length, this.#lightRoom * 2);
      this.#lights.dispose();
      this.#lightAttributes();
    }
    const [place, tint, kind] = ['aPlace', 'aTint', 'aKind'].map(
      (a) => this.#lights.getAttribute(a) as InstancedBufferAttribute,
    ) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    m.lights.forEach((l, i) => {
      place.setXYZW(i, ...l.at, l.r);
      tint.setXYZW(i, ...l.colour, l.alpha);
      kind.setXY(i, l.kind, l.thin ?? 0);
    });
    for (const a of [place, tint, kind]) a.needsUpdate = true;
    this.#lights.instanceCount = m.lights.length;

    this.gl.setRenderTarget(picture);
    this.gl.setClearColor(0x000000, 0);
    this.gl.clear();
    this.gl.render(this.#scene, this.#camera);
    this.#bloom(picture);
    const g = this.#grade.uniforms as Record<string, { value: unknown }>;
    (g.uMap as { value: unknown }).value = picture.texture;
    (g.uGlow as { value: unknown }).value = this.#glow[0]?.texture;
    (g.uAspect as { value: unknown }).value = picture.width / picture.height;
    m.veils.forEach((v, i) => {
      // Centre and half size, in shares of the stage, y up.
      ((g.uVeils as { value: Vector4[] }).value[i] as Vector4).set(
        (v.x + v.w / 2) / STAGE.w,
        1 - (v.y + v.h / 2) / STAGE.h,
        v.w / 2 / STAGE.w,
        v.h / 2 / STAGE.h,
      );
      (g.uVeiled as { value: number[] }).value[i] = v.a;
    });
    this.#pass(this.#grade, null);
  }

  #pass(m: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.#screen.material = m;
    this.gl.setRenderTarget(target);
    this.gl.render(this.#flat, this.#flatCamera);
  }

  /** The glow: the picture's bright parts, halved again and again, then added back up level by level. */
  #bloom(picture: WebGLRenderTarget): void {
    const step = (m: ShaderMaterial, from: WebGLRenderTarget) => {
      (m.uniforms.uMap as { value: unknown }).value = from.texture;
      (m.uniforms.uTexel as { value: Vector2 }).value.set(1 / from.width, 1 / from.height);
    };
    this.#glow.forEach((target, i) => {
      step(this.#down, i === 0 ? picture : (this.#glow[i - 1] as WebGLRenderTarget));
      (this.#down.uniforms.uFirst as { value: number }).value = i === 0 ? 1 : 0;
      this.#pass(this.#down, target);
    });
    for (let i = GLOW_LEVELS - 1; i > 0; i--) {
      step(this.#up, this.#glow[i] as WebGLRenderTarget);
      (this.#up.uniforms.uWeight as { value: number }).value = 0.95;
      this.#pass(this.#up, this.#glow[i - 1] as WebGLRenderTarget);
    }
  }

  dispose(): void {
    this.#picture?.dispose();
    for (const g of this.#glow) g.dispose();
    this.#texture.dispose();
    this.#scene.traverse((o) => {
      if (!(o instanceof Mesh || o instanceof Points)) return;
      o.geometry.dispose();
      (o.material as ShaderMaterial).dispose();
    });
    for (const m of [this.#down, this.#up, this.#grade]) m.dispose();
    this.gl.dispose();
    // Given back at once: a browser lets a page hold only a few, and the presenter may switch maps often.
    if (!this.gl.getContext().isContextLost()) this.gl.forceContextLoss();
  }
}
