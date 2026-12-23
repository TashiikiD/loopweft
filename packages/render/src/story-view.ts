// The stage for a project's story: the map with its overlays, moved step by step. It follows the deck's
// audience view (PolycrisisPresentation src/audience/audience.ts @ 539bc8e, private): text first, so the map
// can place its labels around it, then the map.
import {
  type MapStyle,
  type Project,
  type Scene,
  type Step as StoryStep,
  sceneNumbers,
} from '@loopweft/model';
import type { Motion } from '@loopweft/motion';
import { MapView } from './map-view.ts';
import { OverlayStage } from './overlays/index.ts';
import { Stage } from './stage.ts';
import type { Transition } from './step.ts';
import type { StoryMap, StoryMapFactory } from './story-map.ts';
import { themeTokens } from './theme.ts';

/** A step's place in the story. */
export interface StoryPosition {
  scene: number;
  step: number;
  /** "<scene id>.<step id>", e.g. "S04.2a". */
  key: string;
}

/** Every step of the story, in order. */
export function storyPositions(project: Project): StoryPosition[] {
  return project.story.scenes.flatMap((scene, s) =>
    scene.steps.map((step, t) => ({ scene: s, step: t, key: `${scene.id}.${step.id}` })),
  );
}

export interface StoryViewOptions {
  project: Project;
  motion: Motion;
  /**
   * Draws the map another way than the flat one (`MapView`), e.g. `@loopweft/render/cinematic`'s. Should it
   * fail, at the start or later, the flat map takes its place at the same step.
   */
  map?: StoryMapFactory;
  /** For people who asked their computer for less motion (see `StoryMapOptions`). */
  calm?: boolean;
}

export class StoryView {
  readonly project: Project;
  readonly stage: Stage;
  readonly overlays: OverlayStage;
  readonly #motion: Motion;
  readonly #calm: boolean;
  #map: StoryMap;
  #style: MapStyle = 'flat';
  #at: { scene: number; step: number } | null = null;
  /** The step the map shows, as it was given: what a map that takes over shows. */
  #shown: StoryStep | null = null;
  #lowPower = false;

  constructor(host: HTMLElement, options: StoryViewOptions) {
    this.project = options.project;
    this.#motion = options.motion;
    this.stage = new Stage(host, { base: options.project.theme.base, tokens: themeTokens(options.project) });
    this.#calm = options.calm === true;
    this.#map = this.#make(options.map ?? null);
    this.overlays = new OverlayStage(this.stage.layers.overlay, options.motion, options.project);
  }

  /** The map on the stage. It may be replaced (see `setMap`), so ask for it each time. */
  get map(): StoryMap {
    return this.#map;
  }

  /** How the map on the stage is drawn: 3d only while a map in three dimensions really shows. */
  get mapStyle(): MapStyle {
    return this.#style;
  }

  #make(factory: StoryMapFactory | null): StoryMap {
    const host = this.stage.layers.map;
    const options = { project: this.project, motion: this.#motion };
    let map: StoryMap | null = null;
    if (factory) {
      try {
        const lost = () => {
          if (this.#map === map) this.setMap(null);
        };
        map = factory(host, { ...options, calm: this.#calm, lost });
      } catch (error) {
        console.warn('The 3D map could not be drawn, so the flat map is shown.', error);
        host.replaceChildren();
      }
    }
    this.#style = map ? '3d' : 'flat';
    const made = map ?? new MapView(host, options);
    // Text marked data-reserve (captions, cards, statements) keeps map labels out of its way.
    made.reserve = () =>
      [...this.stage.root.querySelectorAll('[data-reserve]')].map((el) => this.stage.boxOf(el));
    return made;
  }

  /**
   * Draws the map another way from now on (null: flat). The step on show stays, its motion over; the
   * overlays are not touched.
   */
  setMap(factory: StoryMapFactory | null): void {
    const words = this.#map.categoryWords;
    this.#map.dispose();
    this.#map = this.#make(factory);
    this.#map.setCategoryWords(words);
    this.#map.setLowPower?.(this.#lowPower);
    if (this.#shown) this.#map.apply(this.#shown.map, 'instant');
  }

  /** Where the story is, or null before the first step is shown. */
  get position(): { scene: number; step: number } | null {
    return this.#at;
  }

  /** Shows one step of the story. */
  show(sceneIndex: number, stepIndex: number, transition: Transition): void {
    const scene = this.project.story.scenes[sceneIndex];
    const step = scene?.steps[stepIndex];
    if (!scene || !step)
      throw new Error(`The story has no step ${stepIndex + 1} in scene ${sceneIndex + 1}.`);
    this.#at = { scene: sceneIndex, step: stepIndex };
    this.showStep(scene, sceneNumbers(this.project.story.scenes)[sceneIndex], step, transition);
  }

  /**
   * Shows a step given whole, e.g. one being edited in the Studio, whose story is newer than the project
   * the view was built from. Only the map (variables, links, layout, types, theme) must be the view's own.
   * `number` is the scene's number in that story (`sceneNumbers`), if it has one.
   */
  showStep(
    scene: Pick<Scene, 'title' | 'headline'>,
    number: number | undefined,
    step: StoryStep,
    transition: Transition,
  ): void {
    const caption = {
      number,
      title: scene.title,
      ...(scene.headline ? { headline: scene.headline } : {}),
    };
    this.#shown = step;
    this.overlays.apply(step.overlays, caption, transition);
    this.map.apply(step.map, transition);
  }

  /** Names each shown variable's category in words, or stops (decision 22 of the format). */
  setCategoryWords(on: boolean): void {
    this.stage.root.classList.toggle('category-words', on);
    this.map.setCategoryWords(on);
  }

  /** Low power: no blurred glows, at most 30 frames a second, and a 3D map that holds still between moves. */
  setLowPower(on: boolean): void {
    this.stage.root.classList.toggle('low-power', on);
    this.#motion.setMaxFps(on ? 30 : 0);
    this.#lowPower = on;
    this.map.setLowPower?.(on);
  }

  /** Re-places labels (once web fonts have loaded). */
  relayout(): void {
    this.map.relayout();
  }

  dispose(): void {
    this.map.dispose();
    this.stage.dispose();
  }
}
