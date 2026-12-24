// A Vite plugin for the Studio: `import template from 'virtual:loopweft-player-template'` gives the player's
// one-file page (template.ts), so the Studio's Export makes the same file as `loopweft export --html`. The
// Studio imports it only when it exports, so the page (about 1.2 MB) loads only then.
import type { MapStyle } from '@loopweft/model';
import type { Plugin } from 'vite';
import { playerTemplate } from './template.ts';

/** The page, and the page that also holds the 3D map: apart, so the Studio loads only the one it needs. */
export const TEMPLATE_MODULE = 'virtual:loopweft-player-template';
export const TEMPLATE_3D_MODULE = 'virtual:loopweft-player-template-3d';
const STYLES: Readonly<Record<string, MapStyle>> = { [TEMPLATE_MODULE]: 'flat', [TEMPLATE_3D_MODULE]: '3d' };

export function playerTemplatePlugin(): Plugin {
  return {
    name: 'loopweft-player-template',
    resolveId(id) {
      return Object.hasOwn(STYLES, id) ? `\0${id}` : null;
    },
    async load(id) {
      const style = id.startsWith('\0') ? STYLES[id.slice(1)] : undefined;
      if (!style) return null;
      // Built once per process: a dev server loads the module once; the site build reuses it for demo/.
      return `export default ${JSON.stringify(await playerTemplate(style))};`;
    },
  };
}
