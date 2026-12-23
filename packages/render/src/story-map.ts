// What a story's stage needs of its map, so that a stage can hold the flat map or another drawing of it.
import type { Project } from '@loopweft/model';
import type { Motion } from '@loopweft/motion';
import type { MapView } from './map-view.ts';

export interface StoryMap
  extends Pick<
    MapView,
    | 'graph'
    | 'loops'
    | 'root'
    | 'current'
    | 'reserve'
    | 'apply'
    | 'camera'
    | 'setGeometry'
    | 'setCategoryWords'
    | 'categoryWords'
    | 'relayout'
    | 'dispose'
  > {
  /** Low power: a lighter picture, where the map has one. */
  setLowPower?(on: boolean): void;
}

/** Makes a stage's map. */
export type StoryMapFactory = (host: HTMLElement, options: { project: Project; motion: Motion }) => StoryMap;
