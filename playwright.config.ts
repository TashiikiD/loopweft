// End-to-end tests of the Studio in a real browser: the computer's own Chrome or Edge (tools/chrome.ts finds
// it), so no browser is downloaded. The Studio runs from its dev server; locally a running one is reused.
// With LOOPWEFT_REVIEW set to a folder, the tests also save screens there for a checkpoint review.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { findBrowser } from './tools/chrome.ts';

// Chrome on Windows asks for a random port for each connection, and now and then Windows answers that it has none
// (error 10055): one file of the page never arrives, and the Studio stays empty. Chrome's source has a retry for
// it (crbug.com/572515601) that Chrome 159 lacks, so here ports are taken in order: the smallest Windows version
// that gets random ones is set out of reach. The first feature is Playwright's own, which a second
// --enable-features would otherwise replace.
const ORDERED_PORTS =
  '--enable-features=CDPScreenshotNewSurface,TcpPortRandomizationWin:TcpPortRandomizationWinVersionMinimum/9999';

export default defineConfig({
  testDir: 'apps/studio/e2e',
  // Results stay out of the repository; CI names a folder, and keeps what a failed test left there.
  outputDir: process.env.LOOPWEFT_E2E_RESULTS ?? join(tmpdir(), 'loopweft-e2e'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5181',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    launchOptions: {
      executablePath: findBrowser(),
      args: process.platform === 'win32' ? [ORDERED_PORTS] : [],
    },
    // The Studio's own colours: dark, as the system's might be either.
    colorScheme: 'dark',
    // On CI, a failed test leaves its trace: every request, console message and page error, and the page as it
    // was at each step (`npx playwright show-trace <trace.zip>`). A test that passes leaves nothing.
    trace: process.env.CI ? { mode: 'retain-on-failure', screenshots: false, sources: false } : 'off',
  },
  webServer: {
    command: 'npx vite apps/studio',
    url: 'http://localhost:5181',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
