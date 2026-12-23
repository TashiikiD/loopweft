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
  /** Where the map draws a picture (a canvas), how many pixels wide to draw it; null: as the screen shows it. */
  setPictureWidth?(width: number | null): void;
  /** The picture a map draws, up to date, for an export to put under the rest of the stage. */
  picture?(): HTMLCanvasElement;
  /** Where the picture's variables and links show, in stage pixels; null when none does. */
  bounds?(): { x0: number; y0: number; x1: number; y1: number } | null;
}

export interface StoryMapOptions {
  project: Project;
  motion: Motion;
  /** For people who asked their computer for less motion: no drift, and cuts instead of camera moves. */
  calm?: boolean;
  /** Called if the map can draw no longer (its graphics chip was taken away). */
  lost?: () => void;
}

/** Makes a stage's map. */
export type StoryMapFactory = (host: HTMLElement, options: StoryMapOptions) => StoryMap;
