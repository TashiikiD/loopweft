/// <reference types="vite/client" />
// The player's page. One page, several views, chosen by the address: none (the start page), ?view=presenter
// (the presenter console), ?view=audience (the slides, kept in step with the console), ?view=audience&rehearse
// (the slides alone, with rehearsal notes on N), ?view=audience&capture (stills, at the step the address
// names). A copy made without the notes (for the audience) has no console and no rehearsal notes, whatever
// the address asks for. The project is embedded in the page (the one-file export); served on this machine,
// the page has none and plays the polycrisis example, or another one with ?map=<its file's name>; and there
// only, ?3d shows the map in 3D whatever the project asks for. The 3D map (@loopweft/render/cinematic) is only
// in a page built for a project that asks for one (build/template.ts).
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/fraunces/opsz-italic.css';
import '@loopweft/render/render.css';
import '../src/player.css';
import { issueLines, mapStyleOf, readProject, withMapStyle } from '@loopweft/model';
import { h, type StoryMapFactory } from '@loopweft/render';
import {
  deckOf,
  embeddedProject,
  parseKey,
  presentationId,
  startAudience,
  startConsole,
  startPage,
} from '../src/index.ts';

/** True on the page served on this machine (npm run player), false in a built page: see vite.config.ts. */
declare const __PLAYER_SERVED__: boolean;
/** True on a page that holds the 3D map: the one served on this machine, and one built for a 3D map. */
declare const __PLAYER_3D__: boolean;

const host = document.getElementById('player') as HTMLElement;
const params = new URLSearchParams(location.search);

/** "&3d" where the address asks for the cinematic map: kept by every view opened from this one. */
const cinematic = __PLAYER_SERVED__ && params.has('3d') ? '&3d' : '';
/** "&map=…" where the address names one of the examples: kept in the same way. */
const named = __PLAYER_SERVED__ ? params.get('map') : null;
const kept = `${named ? `&map=${encodeURIComponent(named)}` : ''}${cinematic}`;

/** An example of this repository by its file's name, or null when there is none by that name. */
async function exampleText(name: string): Promise<string | null> {
  if (!__PLAYER_SERVED__) return null;
  const files = import.meta.glob<string>('../../../examples/*.loopweft', {
    query: '?raw',
    import: 'default',
  });
  return (await files[`../../../examples/${name}.loopweft`]?.()) ?? null;
}

/**
 * Loads the 3D map, or null where this browser cannot draw it. Undefined in a page built without it (one made
 * for a flat map, which it would make half as large again).
 */
const loadMap: (() => Promise<StoryMapFactory | null>) | undefined = __PLAYER_3D__
  ? async () => (await import('@loopweft/render/cinematic')).liveCinematicMap()
  : undefined;

function problem(title: string, details: string): void {
  document.body.replaceChildren(
    h(
      'div',
      { class: 'lp-problem', role: 'alert' },
      h('p', null, title),
      details ? h('pre', null, details) : null,
    ),
  );
}

async function start(): Promise<void> {
  const own = embeddedProject(document);
  const text = own?.text ?? (await exampleText(named ?? 'polycrisis'));
  const notes = own ? own.notes : true;
  if (!text) {
    problem(named ? `There is no example named “${named}”.` : 'This page holds no project to present.', '');
    return;
  }
  const result = readProject(text);
  if (!result.ok) {
    problem(
      'The project in this page could not be opened.',
      issueLines(result.issues.filter((i) => i.severity === 'error').slice(0, 20)),
    );
    return;
  }
  const project = cinematic ? withMapStyle(result.project, '3d') : result.project;
  const show = presentationId(text);
  document.title = project.meta.title;
  const view = params.get('view');
  if (view === 'presenter' && !notes) {
    location.replace(`?view=audience${location.hash}`);
    return;
  }
  if (view === 'presenter') {
    document.title = `Presenter · ${project.meta.title}`;
    startConsole({
      host,
      project,
      show,
      // The same page, as the audience window: relative, so it works from a file opened from disk.
      audience: { url: `?view=audience${kept}`, name: `loopweft-audience-${show}` },
      ...(loadMap ? { loadMap } : {}),
    });
    return;
  }
  if (view === 'audience') {
    // Loaded before the slides start, so a 3D map never shows flat first.
    const map = mapStyleOf(project) === '3d' ? await loadMap?.() : null;
    host.className = 'lp-audience';
    startAudience({
      host,
      project,
      show,
      rehearse: notes && params.has('rehearse'),
      capture: params.has('capture'),
      ...(map ? { map } : {}),
      ...(loadMap ? { loadMap } : {}),
    });
    return;
  }
  // An address naming a step (a link to the old viewer, demo/#S04.2a) opens the slides at that step.
  if (location.hash && parseKey(deckOf(project), location.hash)) {
    location.replace(`?view=audience${kept}${location.hash}`);
    return;
  }
  document.body.classList.add('lp-start-body');
  startPage({ host, project, show, notes, query: kept, offer3d: loadMap !== undefined });
}

start().catch((err: unknown) => {
  console.error(err);
  problem(
    'This presentation could not start in this browser. Please open the file in Chrome or Edge.',
    String(err),
  );
});
