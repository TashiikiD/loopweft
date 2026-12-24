// The 3D map for presenting, loaded only when a presentation asks for it (it brings Three.js). Null where this
// computer cannot draw it live: the map then shows flat.
import type { StoryMapFactory } from '@loopweft/render';

export const loadMap = async (): Promise<StoryMapFactory | null> =>
  (await import('@loopweft/render/cinematic')).liveCinematicMap();
