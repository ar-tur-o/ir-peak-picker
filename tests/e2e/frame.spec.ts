import { test, expect } from './fixtures';

test.describe('Import and Frame', () => {
  test('the sample loads and opens the Frame step', async ({ app, page }) => {
    await expect(page.getByText('Drop a scanned IR spectrum here')).toBeVisible();
    await expect(app.tab('Frame')).toBeDisabled();
    await app.loadSample();
    await expect(page.getByRole('heading', { name: 'Frame' })).toBeVisible();
    const corners = await app.state<Record<string, { x: number; y: number }>>('session.corners');
    expect(Object.keys(corners).sort()).toEqual(['bl', 'br', 'tl', 'tr']);
    expect(corners.tl.x).toBeCloseTo(1500 * 0.12);
    await expect(app.tab('X axis')).toBeEnabled();
  });

  test('a twisted frame is reported and blocks the next step', async ({ app, page }) => {
    await app.loadSample();
    await app.mutate('const { tl, br } = session.corners; session.corners.tl = { ...br }; session.corners.br = { ...tl };');
    await expect(page.getByRole('alert')).toContainText('twisted');
    await expect(app.tab('X axis')).toBeDisabled();
  });

  test('dragging a corner follows the pointer; Shift slows it to a quarter', async ({ app, page }) => {
    // Headless Chromium grants pointer lock but reports nonsense movement under it, so test the
    // fallback the app uses when the lock is refused: the cursor is only hidden.
    await page.evaluate(() => { Element.prototype.requestPointerLock = () => Promise.reject(new Error('refused')); });
    await app.loadSample();
    const zoom = await app.zoom();
    const before = await app.state<{ x: number; y: number }>('session.corners.tl');
    const handle = await app.toClient(before);

    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + 80, handle.y, { steps: 8 });
    const middle = await app.state<{ x: number; y: number }>('session.corners.tl');
    expect((middle.x - before.x) * zoom).toBeCloseTo(80, 0);
    // The magnifier shows while dragging, and the controls step aside for it.
    await expect(page.locator('.loupe')).toBeVisible();
    await expect(page.locator('.controls-dock')).toHaveCount(0);

    await page.keyboard.down('Shift');
    await page.mouse.move(handle.x + 160, handle.y, { steps: 8 });
    await page.keyboard.up('Shift');
    const slowed = await app.state<{ x: number; y: number }>('session.corners.tl');
    expect((slowed.x - middle.x) * zoom).toBeCloseTo(20, 0);
    await expect(page.locator('.canvas-host')).not.toHaveCSS('cursor', 'none'); // hidden only while Shift is held
    await page.mouse.up();

    await expect(page.locator('.loupe')).toBeHidden();
    await expect(page.locator('.controls-dock')).toBeVisible();
    expect(await app.state('ui.activeCorner')).toBe('tl');
  });

  test('arrow keys nudge the last corner pressed, and a run of nudges is one undo step', async ({ app, page }) => {
    await app.loadSample();
    const zoom = await app.zoom();
    const start = await app.state<{ x: number; y: number }>('session.corners.tr');
    const handle = await app.toClient(start);
    await page.mouse.click(handle.x, handle.y);

    await page.keyboard.press('ArrowRight');
    const one = await app.state<{ x: number; y: number }>('session.corners.tr');
    expect((one.x - start.x) * zoom).toBeCloseTo(4, 1);
    await page.keyboard.press('Shift+ArrowDown');
    const two = await app.state<{ x: number; y: number }>('session.corners.tr');
    expect((two.y - one.y) * zoom).toBeCloseTo(1, 1);

    await page.waitForTimeout(800); // the run settles
    await page.keyboard.press('Control+z');
    const undone = await app.state<{ x: number; y: number }>('session.corners.tr');
    expect(undone.x).toBeCloseTo(start.x, 5);
    expect(undone.y).toBeCloseTo(start.y, 5);
  });

  test('a held arrow speeds up', async ({ app, page }) => {
    await app.loadSample();
    const zoom = await app.zoom();
    const handle = await app.toClient(await app.state('session.corners.tl'));
    await page.mouse.click(handle.x, handle.y);
    const steps: number[] = [];
    let previous = await app.state<{ x: number }>('session.corners.tl');
    for (let i = 0; i < 13; i++) {
      await page.waitForTimeout(100);
      await page.keyboard.down('ArrowRight'); // a key repeat
      const now = await app.state<{ x: number }>('session.corners.tl');
      steps.push(Math.round((now.x - previous.x) * zoom));
      previous = now;
    }
    await page.keyboard.up('ArrowRight');
    expect(steps[0]).toBe(4);
    expect(steps).toContain(8);
    expect(steps.at(-1)).toBe(16);
  });
});
