import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { readProject } from '../packages/model/src/index.ts';
import { playerTemplate } from '../packages/player/build/template.ts';
import { exportHtml } from '../packages/player/src/export.ts';
import { landingData } from '../scripts/landing/fill.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'loopweft-site-'));
afterAll(() => rmSync(out, { recursive: true, force: true }));

describe('the GitHub Pages site', () => {
  // A production build of the Studio and of the player's page (once, for the Studio's Export and for demo/):
  // about 15 s, but three minutes or more on a busy laptop on battery while the other tests run beside them.
  it('builds the landing page', { timeout: 300_000 }, () => {
    const run = spawnSync(process.execPath, ['scripts/build-site.mjs', out], { cwd: root, encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    const page = readFileSync(join(out, 'index.html'), 'utf8');
    expect(page).toContain('<title>Loopweft</title>');
    expect(existsSync(join(out, 'index.html'))).toBe(true);
  });

  it('fills the landing page from the example: its map, its references and the numbers it states', () => {
    const page = readFileSync(join(out, 'index.html'), 'utf8');
    const read = readProject(readFileSync(join(root, 'examples/polycrisis.loopweft'), 'utf8'));
    if (!read.ok) throw new Error('The example does not open.');
    const { variables, links, sources } = read.project;
    const drawn = /const DATA = (\{.*\});/.exec(page)?.[1];
    expect(JSON.parse(drawn ?? 'null')).toEqual(JSON.parse(JSON.stringify(landingData(read.project))));
    expect(page).not.toMatch(/\{\{|\/\*SCRIPT/);
    const cited = new Set(links.flatMap((l) => (l.citations ?? []).map((c) => c.source))).size;
    expect(page).toContain(
      `${variables.length} variables and ${links.length} links, which cite ${cited} sources`,
    );
    expect(page).toContain(`links cite ${cited} of these`);
    expect(page).toContain(`All ${sources.length} sources`);
    expect(page).toContain(`Map of ${variables.length} connected variables`);
  });

  it('publishes each picture, film and font the landing page names, and the fonts with their licences', () => {
    const page = readFileSync(join(out, 'index.html'), 'utf8');
    const media = new Set([...page.matchAll(/media\/[\w-]+\.\w+/g)].map((m) => m[0]));
    expect(media).toContain('media/film.mp4');
    for (const file of media) expect(existsSync(join(out, file)), file).toBe(true);
    for (const font of ['fraunces', 'inter']) {
      expect(readFileSync(join(out, `media/${font}-license.txt`), 'utf8')).toContain('SIL OPEN FONT LICENSE');
    }
  });

  it('publishes the JSON Schema where `$schema` points', () => {
    const schema = JSON.parse(readFileSync(join(out, 'schema/v1.json'), 'utf8')) as { $id: string };
    expect(schema.$id).toBe('https://tashiikid.github.io/loopweft/schema/v1.json');
  });

  it('loads nothing from other sites', () => {
    for (const file of ['site/index.html', 'site/agents/index.html']) {
      const page = readFileSync(join(root, file), 'utf8');
      // Links are fine; scripts, stylesheets, fonts and images from elsewhere are not (no tracking, works offline).
      expect(page, file).not.toMatch(
        /<script[^>]+src=|<link[^>]+href="https?:|url\(\s*["']?https?:|<img[^>]+src="https?:/i,
      );
    }
  });

  it('publishes the guide for AI agents at agents/, as `loopweft guide` prints it, beside a page about it', () => {
    expect(readFileSync(join(out, 'agents/SKILL.md'), 'utf8')).toBe(
      readFileSync(join(root, 'docs/agents/SKILL.md'), 'utf8'),
    );
    const page = readFileSync(join(out, 'agents/index.html'), 'utf8');
    expect(page).toContain('<title>Loopweft and AI agents</title>');
    expect(page).toContain('href="SKILL.md"');
    expect(page).toContain('href="../studio/"');
    expect(readFileSync(join(root, 'site/index.html'), 'utf8')).toContain('href="agents/"');
  });

  it('publishes the example at demo/ as one HTML file with a cover around the unchanged export', async () => {
    const page = readFileSync(join(out, 'demo/index.html'), 'utf8');
    // One file: nothing beside it, nothing from other sites.
    expect(readdirSync(join(out, 'demo'))).toEqual(['index.html']);
    expect(page).not.toMatch(/(?:src|href)=["']\.?\/?assets\//);
    expect(page).not.toMatch(/<script[^>]+src=|<link[^>]+href="https?:/i);
    const read = readProject(readFileSync(join(root, 'examples/polycrisis.loopweft'), 'utf8'));
    if (!read.ok) throw new Error('The example does not open.');
    expect(page).toContain('<template id="demo-cover">');
    expect(page).toContain('Trace the ripple');
    expect(page.match(/data:image\/webp;base64,/g)?.length).toBeGreaterThanOrEqual(7);
    const native = exportHtml(read.project, await playerTemplate(), { notes: true }).html;
    expect(page.replace(/<template id="demo-cover">[\s\S]*?<\/script>\n<\/body>/, '</body>')).toBe(native);
  });

  it('offers the example from the landing page, to open and to download', () => {
    const landing = readFileSync(join(root, 'site/index.html'), 'utf8');
    expect(landing).toContain('href="demo/"');
    expect(landing).toMatch(/href="demo\/index\.html" download="[^"]+\.html"/);
  });
});

describe('the Studio on the site', () => {
  it('is published at studio/, with relative paths, its fonts, and nothing from other sites', () => {
    const page = readFileSync(join(out, 'studio/index.html'), 'utf8');
    expect(page).toContain('<title>Loopweft Studio</title>');
    const assets = [...page.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1] as string);
    expect(assets.some((a) => a.endsWith('.js'))).toBe(true);
    expect(assets.some((a) => a.endsWith('.css'))).toBe(true);
    for (const asset of assets) expect(existsSync(join(out, 'studio', asset)), asset).toBe(true);
    expect(page).not.toMatch(/<script[^>]+src="https?:|<link[^>]+href="https?:/i);
    const files = readdirSync(join(out, 'studio/assets'));
    expect(files.some((f) => /^inter-latin-opsz-normal-.*\.woff2$/.test(f))).toBe(true);
    const css = files
      .filter((f) => f.endsWith('.css'))
      .map((f) => readFileSync(join(out, 'studio/assets', f), 'utf8'));
    expect(css.join('')).not.toMatch(/url\(\s*["']?https?:/);
  });

  it('has the audience window its presenter console opens, at studio/audience.html', () => {
    const page = readFileSync(join(out, 'studio/audience.html'), 'utf8');
    const assets = [...page.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1] as string);
    expect(assets.some((a) => a.endsWith('.js'))).toBe(true);
    for (const asset of assets) expect(existsSync(join(out, 'studio', asset)), asset).toBe(true);
  });

  it('is linked from the landing page', () => {
    expect(readFileSync(join(root, 'site/index.html'), 'utf8')).toContain('href="studio/"');
  });
});
