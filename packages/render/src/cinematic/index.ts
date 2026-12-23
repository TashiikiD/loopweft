// @loopweft/render/cinematic: the optional three-dimensional map (a live test; nothing published uses it yet).
// Apart from the package's main entry, because it brings Three.js with it.
import type { StoryMapFactory } from '../story-map.ts';
import { CinematicMap } from './view.ts';

export * from './rules.ts';
export type { Drawing, Light, Moment, NodeLook } from './scene.ts';
export { CinematicMap, type CinematicMapOptions } from './view.ts';

/** Gives a StoryView the cinematic map: `new StoryView(host, { project, motion, map: cinematicMap })`. */
export const cinematicMap: StoryMapFactory = (host, options) => new CinematicMap(host, options);

/** Whether this browser can draw it (WebGL 2, drawing to floating-point pictures). */
export function canDrawCinematic(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  const can = !!gl?.getExtension('EXT_color_buffer_float');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return can;
}
