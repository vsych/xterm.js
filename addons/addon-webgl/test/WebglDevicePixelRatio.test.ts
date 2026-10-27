/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

import test, { expect } from '@playwright/test';
import { platform } from 'os';
import { ITestContext, TerminalProxy, openTerminal } from '../../../test/playwright/TestUtils';

test.describe('WebGL under an emulated device pixel ratio', () => {
  if (platform() === 'linux') {
    test.skip(({ browserName }) => browserName === 'firefox' || browserName === 'webkit');
  }
  // `deviceScaleFactor` is a Chromium emulation; the bug it reproduces is Chromium's.
  test.skip(({ browserName }) => browserName !== 'chromium');

  // Chromium reports `devicePixelContentBoxSize` at the physical ratio while the page sees the
  // emulated one. Adopting that size left the drawing buffer smaller than the viewport the glyphs
  // are drawn into, which cut off the top rows — a phone preset in DevTools showed a terminal with
  // its first lines missing.
  test('the drawing buffer matches the dimensions the renderer draws at', async ({ browser }) => {
    const context = await browser.newContext({ deviceScaleFactor: 2.625 });
    const page = await context.newPage();
    try {
      await page.goto('/test');
      const proxy = new TerminalProxy(page);
      proxy.initPage();
      const ctx: ITestContext = { browser, page, termHandle: await page.evaluateHandle('window.term'), proxy };
      await openTerminal(ctx);
      await page.evaluate(`
        window.addon = new window.WebglAddon(true);
        window.term.loadAddon(window.addon);
      `);
      await proxy.write('first line\r\n');
      // Give the ResizeObserver a frame to report.
      await page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');

      const sizes = await page.evaluate(`(() => {
        const canvas = document.querySelector('.xterm-screen canvas:not(.xterm-link-layer)');
        const device = window.addon._renderer.dimensions.device.canvas;
        return { dpr: window.devicePixelRatio, buffer: [canvas.width, canvas.height], device: [device.width, device.height] };
      })()`) as { dpr: number, buffer: number[], device: number[] };

      expect(sizes.dpr).toBe(2.625);
      expect(sizes.buffer).toEqual(sizes.device);
    } finally {
      await context.close();
    }
  });
});
