/// <reference types="vite/client" />
// The player's page. One page, several views, chosen by the address: none (the start page), ?view=presenter
// (the presenter console), ?view=audience (the slides, kept in step with the console), ?view=audience&rehearse
// (the slides alone, with rehearsal notes on N), ?view=audience&capture (stills, at the step the address
// names). A copy made without the notes (for the audience) has no console and no rehearsal notes, whatever
// the address asks for. The project is embedded in the page (the one-file export); served on this machine,
// the page has none and plays the polycrisis example, or another one with ?map=<its file's name>; and there
// only, ?3d shows the slides' map in three dimensions (a live test: @loopweft/render/cinematic, left out of
// every built page).
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/fraunces/opsz-italic.css';
import '@loopweft/render/render.css';
import '../src/player.css';
import { issueLines, readProject } from '@loopweft/model';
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

/** The cinematic map, or none: the flat map, where it was not asked for or this browser cannot draw it. */
async function mapFactory(): Promise<{ map?: StoryMapFactory }> {
  if (!__PLAYER_SERVED__ || !cinematic) return {};
  const { canDrawCinematic, cinematicMap } = await import('@loopweft/render/cinematic');
  if (canDrawCinematic()) {
    await import('@loopweft/render/cinematic.css');
    return { map: cinematicMap };
  }
  console.warn('This browser cannot draw the 3D map (it needs WebGL 2), so the flat map is shown.');
  return {};
}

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
  const project = result.project;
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
    });
    return;
  }
  if (view === 'audience') {
    host.className = 'lp-audience';
    startAudience({
      host,
      project,
      show,
      rehearse: notes && params.has('rehearse'),
      capture: params.has('capture'),
      ...(await mapFactory()),
    });
    return;
  }
  // An address naming a step (a link to the old viewer, demo/#S04.2a) opens the slides at that step.
  if (location.hash && parseKey(deckOf(project), location.hash)) {
    location.replace(`?view=audience${kept}${location.hash}`);
    return;
  }
  document.body.classList.add('lp-start-body');
  startPage({ host, project, show, notes, query: kept });
}

start().catch((err: unknown) => {
  console.error(err);
  problem(
    'This presentation could not start in this browser. Please open the file in Chrome or Edge.',
    String(err),
  );
});
