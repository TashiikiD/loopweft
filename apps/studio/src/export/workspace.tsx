// The Export workspace: the one-file HTML (the story with its start page, slides, presenter console and
// sources, opening offline from any folder: the same file `loopweft export --html` writes, the player's page
// with the project in it, loaded only when exporting) and pictures (pictures.tsx), drawn by the export page in
// a hidden frame, which starts the first time a picture is made and stays while the workspace is open.

import type { FontReader } from '@loopweft/export';
import { type MapStyle, plural, withMapStyle } from '@loopweft/model';
import { exportHtml, type HtmlExport, hasNotes, presenterWords } from '@loopweft/player';
import { Alert, Button, Card, Checkbox, Group, List, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStudio, useStudioStore } from '../context.tsx';
import { chooseHtmlTarget, htmlNameFor } from '../state/files.ts';
import { DocumentsCard } from './documents.tsx';
import { type Engine, frameEngine, loadExportPage } from './engine.ts';
import { MapStyleChoice, useMapStyle } from './map-style.tsx';
import { studioFonts } from './pdf-fonts.ts';
import { PicturesCard } from './pictures.tsx';
import { VideoCard } from './video.tsx';

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

/** The player's one-file page, for a flat map or one in 3D (each a separate download, loaded the first time it is needed). */
export const loadTemplate = async (style: MapStyle): Promise<string> =>
  style === '3d'
    ? (await import('virtual:loopweft-player-template-3d')).default
    : (await import('virtual:loopweft-player-template')).default;

export interface ExportWorkspaceProps {
  template?: (style: MapStyle) => Promise<string>;
  /** Starts the export engine (default: the export page in a hidden frame). */
  startEngine?: () => Promise<Engine>;
  /** Reads the PDFs' font files (default: the Studio's copies). */
  fonts?: FontReader;
}

const startFrameEngine = async (): Promise<Engine> => frameEngine(await loadExportPage());

export function ExportWorkspace({
  template = loadTemplate,
  startEngine = startFrameEngine,
  fonts = studioFonts,
}: ExportWorkspaceProps) {
  const running = useRef<Promise<Engine> | null>(null);
  const engine = useCallback(() => {
    if (running.current) return running.current;
    const started = startEngine();
    running.current = started;
    // A start that failed is tried again next time.
    started.catch(() => {
      if (running.current === started) running.current = null;
    });
    return started;
  }, [startEngine]);
  useEffect(
    () => () => {
      void running.current?.then(
        (e) => e.dispose(),
        () => undefined,
      );
      running.current = null;
    },
    [],
  );
  const store = useStudioStore();
  const project = useStudio((s) => s.project);
  const [notes, setNotes] = useState(true);
  const map = useMapStyle(project);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<HtmlExport | null>(null);
  const scenes = project.story.scenes.length;
  const steps = project.story.scenes.reduce((n, s) => n + s.steps.length, 0);

  const run = async () => {
    // Where to save is asked first, in the click itself: the player's page may take a while to load the first
    // time, and the browser shows its save dialog only while the click still counts.
    const target = chooseHtmlTarget(htmlNameFor(project.meta.title));
    setBusy(true);
    try {
      const saved = await target;
      if (!saved) return;
      const shown = withMapStyle(store.getState().project, map.style);
      const result = exportHtml(shown, await template(map.style), { notes });
      await saved.write(result.html);
      setMade(result);
      notifications.show({
        title: saved.how === 'file' ? 'Exported' : 'Downloaded',
        message:
          saved.how === 'file'
            ? `Saved ${saved.name} (${megabytes(result.bytes)}).`
            : `${saved.name} (${megabytes(result.bytes)}) is in your downloads.`,
        autoClose: 4000,
      });
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'Not exported',
        message: String((error as Error).message ?? error),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lw-workspace">
      <div className="lw-library-detail">
        <Stack gap="lg">
          <Title order={2} size="h3">
            Export
          </Title>
          <Card withBorder padding="lg">
            <Stack gap="sm">
              <Title order={3} size="h4">
                One-file HTML
              </Title>
              <Text size="sm">
                The story as one web page that opens by double-click, from any folder, offline: a start page
                with every source, the slides, and the presenter console with its second window for a
                projector. Chrome or Edge works best.
              </Text>
              <Text size="sm" c="dimmed">
                {plural(scenes, 'scene')} · {plural(steps, 'step')} ·{' '}
                {plural(project.sources.length, 'source')} ·{' '}
                {plural(Object.keys(project.assets).length, 'image')}
              </Text>
              <Checkbox
                checked={notes}
                onChange={(e) => setNotes(e.currentTarget.checked)}
                label="Include the speaker notes, the script and the cues"
                description={
                  hasNotes(project)
                    ? `${presenterWords(project, true)} Untick for a copy for the audience: the slides and the sources only.`
                    : 'The story has no speaker notes, script or cues yet.'
                }
              />
              <MapStyleChoice
                project={project}
                name="html-map"
                value={map.style}
                onChange={map.choose}
                description="The file also holds what draws the 3D map, and M switches between the two. Where a computer cannot draw it, the map shows flat."
                disabled={busy}
              />
              <Group>
                <Button onClick={() => void run()} loading={busy} disabled={steps === 0}>
                  Export HTML…
                </Button>
                {steps === 0 && (
                  <Text size="sm" c="dimmed">
                    Add scenes and steps in the Story workspace first.
                  </Text>
                )}
              </Group>
              {made && (
                <Stack gap={4}>
                  <Text size="sm">
                    Last export: {megabytes(made.bytes)}, speaker notes {made.notes ? 'included' : 'left out'}
                    .
                    {made.images.length > 0 &&
                      ` Images: ${made.images.map((i) => `${i.id} (${megabytes(i.bytes)})`).join(', ')}.`}
                  </Text>
                  {made.warnings.length > 0 && (
                    <Alert color="yellow" title="To know about this file">
                      <List size="sm">
                        {made.warnings.map((w) => (
                          <List.Item key={w}>{w}</List.Item>
                        ))}
                      </List>
                    </Alert>
                  )}
                </Stack>
              )}
            </Stack>
          </Card>
          <PicturesCard engine={engine} />
          <DocumentsCard fonts={fonts} engine={engine} />
          <VideoCard engine={engine} />
        </Stack>
      </div>
    </div>
  );
}
