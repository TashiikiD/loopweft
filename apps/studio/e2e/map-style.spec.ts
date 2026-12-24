// The 3D map: asked for in the Look panel, presented from the console, switched with M, put in a picture and in
// the one-file HTML; and drawn by the command line in software, the same bytes every time. A computer without a
// graphics chip (CI's servers) cannot draw it live: there the flat map must show, and the Studio must say so.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '../../..');
const REVIEW = process.env.LOOPWEFT_REVIEW ? resolve(process.env.LOOPWEFT_REVIEW) : null;

async function shot(page: Page, name: string) {
  if (!REVIEW) return;
  mkdirSync(REVIEW, { recursive: true });
  await page.screenshot({ path: join(REVIEW, `${name}.png`) });
}

const canvas = (page: Page) => page.locator('.lw-stage .map-canvas');
const flat = (page: Page) => page.locator('.lw-stage .map-svg .edge-line');

// Saving goes through a download: the browser's own save dialog (File System Access) cannot be driven.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.showSaveFilePicker;
    delete w.showOpenFilePicker;
  });
});

test('present the map in 3D, switch it with M, and export it', async ({ page, context }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  context.on('weberror', (e) => errors.push(String(e.error())));
  await page.goto('/?example');
  await page.getByRole('tab', { name: 'Look' }).click();
  await page.getByRole('radiogroup', { name: 'Map when presented' }).getByText('3D').click();
  await shot(page, 'map-style-1-look');

  await page.getByRole('tab', { name: 'Present' }).click();
  await page.getByRole('button', { name: 'Open the console' }).click();
  const console_ = page.getByRole('dialog', { name: 'Presenter console' });
  const chip = console_.locator('.lp-status .lp-chip', { hasText: '3D' });
  await expect(chip).toHaveText(/^3D map$|^3D can’t run here: flat map$/);
  const [audience] = await Promise.all([
    context.waitForEvent('page'),
    console_.getByRole('button', { name: 'Open audience window' }).click(),
  ]);
  await expect(audience.locator('.lw-stage')).toHaveCount(1, { timeout: 30_000 });
  const live = (await chip.textContent()) === '3D map';
  await expect(canvas(audience)).toHaveCount(live ? 1 : 0);
  // The console's own preview is always flat.
  await expect(canvas(page)).toHaveCount(0);
  for (let i = 0; i < 6; i++) await page.keyboard.press('PageDown');
  await audience.waitForTimeout(REVIEW ? 6000 : 500);
  await shot(audience, 'map-style-2-audience');
  await shot(page, 'map-style-3-console');

  const step = () => audience.evaluate(() => location.hash);
  const at = await step();
  await page.keyboard.press('m');
  await expect(canvas(audience)).toHaveCount(0);
  await expect(flat(audience).first()).toBeAttached();
  await expect(chip).toHaveCount(1);
  await expect(chip).toBeHidden();
  await audience.keyboard.press('m');
  await expect(canvas(audience)).toHaveCount(live ? 1 : 0);
  expect(await step()).toBe(at);
  await audience.close();
  await page
    .getByRole('button', { name: /Studio/ })
    .last()
    .click();

  // A picture starts as the project asks: in 3D, or flat with the reason given.
  await page.getByRole('tab', { name: 'Export' }).click();
  const card = page.locator('.mantine-Card-root', { hasText: 'Pictures (PNG or SVG)' });
  await expect(card.getByLabel('3D (the map’s own look)')).toBeChecked();
  await shot(page, 'map-style-4-export');
  const [picture] = await Promise.all([
    page.waitForEvent('download', { timeout: 90_000 }),
    card.getByRole('button', { name: 'Export PNG…' }).click(),
  ]);
  expect(readFileSync(await picture.path()).length).toBeGreaterThan(50_000);
  await expect(
    card.getByText(/graphics chip: exported again|cannot draw the 3D map|^Last export/).first(),
  ).toBeVisible();
  await shot(page, 'map-style-5-exported');
  if (REVIEW) await picture.saveAs(join(REVIEW, 'studio-picture.png'));

  // The one-file HTML holds what draws the map in 3D only when it is exported so.
  const html = page.locator('.mantine-Card-root', { hasText: 'One-file HTML' });
  const save = async () => {
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout: 90_000 }),
      html.getByRole('button', { name: /^Export HTML/ }).click(),
    ]);
    return readFileSync(await file.path(), 'utf8');
  };
  expect(await save()).toContain('WebGLRenderer');
  await html.getByLabel('Flat').check();
  expect(await save()).not.toContain('WebGLRenderer');
  expect(errors).toEqual([]);
});

test('the command line draws a 3D map the same, byte for byte, every time', () => {
  test.setTimeout(180_000);
  const dir = mkdtempSync(join(tmpdir(), 'loopweft-3d-'));
  const draw = (name: string, style: string) => {
    const out = join(dir, name);
    const args = ['--png', '--step', 'S3.6', '--map-style', style, '--out', out];
    execFileSync(
      process.execPath,
      ['packages/cli/bin/loopweft.mjs', 'export', 'examples/kelp-forest.loopweft', ...args],
      { cwd: ROOT, stdio: 'pipe' },
    );
    return readFileSync(out);
  };
  try {
    const [one, two, plain] = [draw('1.png', '3d'), draw('2.png', '3d'), draw('flat.png', 'flat')];
    expect(one.equals(two)).toBe(true);
    expect(one.equals(plain)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
