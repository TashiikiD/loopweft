// How a project's map is drawn when its story is shown: flat, or in three dimensions (docs/cinematic.md).
// Editing, SVG drawings and PDFs are always flat, whatever the project asks for.
import type { Project } from './schema.ts';

export const MAP_STYLES = ['flat', '3d'] as const;
export type MapStyle = (typeof MAP_STYLES)[number];

/** Whether a map in three dimensions is designed for the project's stage: only the dark one is. */
export const canBe3d = (project: Pick<Project, 'theme'>): boolean => project.theme.base === 'cinematic-dark';

/** The style the map is shown in: what the theme asks for, where its stage has it, else flat. */
export const mapStyleOf = (project: Pick<Project, 'theme'>): MapStyle =>
  project.theme.mapStyle === '3d' && canBe3d(project) ? '3d' : 'flat';

/** The project as it is when shown in `style`, e.g. for one export; the same project if it already asks for it. */
export function withMapStyle(project: Project, style: MapStyle): Project {
  if ((project.theme.mapStyle ?? 'flat') === style) return project;
  const { mapStyle: _was, ...theme } = project.theme;
  return { ...project, theme: style === 'flat' ? theme : { ...theme, mapStyle: style } };
}
