// @loopweft/render/cinematic: the optional three-dimensional map (`theme.mapStyle`; docs/cinematic.md).
// Apart from the package's main entry, because it brings Three.js with it.
import type { StoryMapFactory } from '../story-map.ts';
import { CinematicMap } from './view.ts';

export * from './rules.ts';
export type { Drawing, Light, Moment, NodeLook } from './scene.ts';
export { CinematicMap, type CinematicMapOptions } from './view.ts';

/** Gives a StoryView the cinematic map: `new StoryView(host, { project, motion, map: cinematicMap })`. */
export const cinematicMap: StoryMapFactory = (host, options) => new CinematicMap(host, options);

/**
 * Whether this browser can draw it (WebGL 2, drawing to floating-point pictures). `live`: and fast enough for
 * a talk, i.e. with a graphics chip rather than in software (an export can wait for software).
 */
export function canDrawCinematic(options: { live?: boolean } = {}): boolean {
  const gl = document
    .createElement('canvas')
    .getContext('webgl2', { failIfMajorPerformanceCaveat: options.live === true });
  const can = !!gl?.getExtension('EXT_color_buffer_float');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return can;
}

/** The cinematic map for a talk, or null (said in the console) where this browser cannot draw it live. */
export function liveCinematicMap(): StoryMapFactory | null {
  if (canDrawCinematic({ live: true })) return cinematicMap;
  console.warn(
    'This browser cannot draw the 3D map live (it needs a graphics chip with WebGL 2): it shows flat.',
  );
  return null;
}

/** Whether a map's picture is drawn in software, which gives the same bytes every time (a chip does not). */
export function drawnInSoftware(canvas: HTMLCanvasElement): boolean {
  const gl = canvas.getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  return /swiftshader|llvmpipe|software/i.test(name);
}
