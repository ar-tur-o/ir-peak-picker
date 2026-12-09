import { test, expect } from './fixtures';

// Layout rules from docs/DESIGN.md: the canvas fills the work area and cards float over it
// with an 8px gap; each card closes from its top-right corner, leaving its button there.

const box = async (page: import('@playwright/test').Page, selector: string) => (await page.locator(selector).boundingBox())!;

test.describe('Layout', () => {
  test('floating cards sit at the canvas corners, clear of the rulers', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    const stage = await box(page, '.stage');
    const tools = await box(page, '.canvas-tools');
    const dock = await box(page, '.controls-dock');
    const side = await box(page, 'aside.side');
    expect(tools.x - stage.x).toBe(48 + 8);
    expect(tools.y - stage.y).toBe(24 + 8);
    expect(dock.x - stage.x).toBe(48 + 8);
    expect(stage.y + stage.height - (dock.y + dock.height)).toBe(8);
    expect(stage.x + stage.width - (side.x + side.width)).toBe(8);
    expect(side.y - stage.y).toBe(24 + 8);
    expect(side.width).toBe(460);
  });

  test('floating cards are frosted, and the empty part of the controls dock lets clicks through', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    // A minifier once kept only -webkit-backdrop-filter, which Chromium ignores.
    expect(await page.locator('aside.side').evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur');
    expect(await page.locator('.controls-dock').evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  });

  test('closing the sidebar leaves the view where it was, and its button takes the corner', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    const before = await app.plotToClient(0.5, 0.5);
    await page.getByRole('button', { name: 'Hide the sidebar' }).click();
    await expect(page.locator('aside.side')).toHaveCount(0);
    expect(await app.plotToClient(0.5, 0.5)).toEqual(before);

    const stage = await box(page, '.stage');
    const show = await box(page, '.show-side');
    expect(stage.x + stage.width - (show.x + show.width)).toBe(8 + 4);
    expect(show.y - stage.y).toBe(24 + 8 + 4);
    await page.keyboard.press('Control+\\');
    await expect(page.locator('aside.side')).toBeVisible();
  });

  test('the controls card closes to a button, and ? toggles it', async ({ app, page }) => {
    await app.loadSample();
    const card = page.locator('.controls-card');
    await expect(card).toContainText('Move a corner');
    await expect(card).toContainText('Fine control');
    await card.getByRole('button', { name: 'Hide the controls' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Controls' })).toBeVisible();
    await page.keyboard.press('?');
    await expect(card).toBeVisible();
  });

  test('the sidebar resizes from its edge; a double-click resets it', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    const handle = await box(page, '.resizer');
    await app.drag({ x: handle.x + 3, y: handle.y + 100 }, { x: handle.x - 97, y: handle.y + 100 });
    expect(await app.state('settings.sidebarWidth')).toBe(560);
    await page.locator('.resizer').dblclick();
    expect(await app.state('settings.sidebarWidth')).toBe(460);
  });

  test('narrow windows show the sidebar as a frosted sheet over the bottom of the canvas', async ({ app, page }) => {
    await page.setViewportSize({ width: 700, height: 900 });
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    const stage = await box(page, '.stage');
    const side = await box(page, 'aside.side');
    // Flush with the sides and the bottom, over the canvas, which runs on underneath it.
    expect(side.x).toBe(stage.x);
    expect(side.width).toBe(stage.width);
    expect(side.y + side.height).toBe(stage.y + stage.height);
    expect(side.y).toBeGreaterThan(stage.y);
    const style = await page.locator('aside.side').evaluate((el) => {
      const s = getComputedStyle(el);
      return { blur: s.backdropFilter, topLeft: s.borderTopLeftRadius, bottomLeft: s.borderBottomLeftRadius };
    });
    expect(style).toEqual({ blur: expect.stringContaining('blur'), topLeft: '8px', bottomLeft: '0px' });
    await expect(page.locator('.controls-card')).toHaveCount(0); // closed by default on narrow screens
    // The Controls button and the fitted plot keep clear of the sheet.
    const dock = await box(page, '.controls-dock');
    expect(dock.y + dock.height).toBeLessThanOrEqual(side.y);
    const plotBottom = await app.plotToClient(0, 0);
    expect(plotBottom.y).toBeLessThan(side.y);

    // The sidebar button stays (the sheet's × is far from it) and toggles the sheet.
    const toggle = page.locator('.show-side');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(page.locator('aside.side')).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    const freed = await box(page, '.controls-dock');
    expect(stage.y + stage.height - (freed.y + freed.height)).toBe(8);
    await toggle.click();
    await expect(page.locator('aside.side')).toBeVisible();
  });

  test('the controls default follows the window width as it changes', async ({ app, page }) => {
    await app.loadSample();
    await expect(page.locator('.controls-card')).toBeVisible();
    await page.setViewportSize({ width: 700, height: 900 });
    await expect(page.locator('.controls-card')).toHaveCount(0);
  });
});

test.describe('Settings and saving', () => {
  test('theme applies at once and survives a reload, with the session', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    await app.dblclickPlot(0.5, 0.5);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.waitForTimeout(600); // the session saves after a short pause

    await page.reload();
    await page.waitForFunction(() => (window as any).irPeakPicker?.ui.restored === true);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(app.tab('Peaks')).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('.panel table.peaks tbody tr[data-peak]')).toHaveCount(1);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  });

  test('undo histories are per step and survive switching steps quickly', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    await app.dblclickPlot(0.3, 0.3);
    await app.mutate("session.points[0].width = 'sharp';");
    await app.goTo('Markup'); // straight away, before the edit has settled
    await app.goTo('Peaks');
    await page.keyboard.press('Control+z');
    expect(await app.state('session.points[0].width')).toBeNull();
    await page.keyboard.press('Control+z');
    expect(await app.state('session.points')).toEqual([]);
  });
});
