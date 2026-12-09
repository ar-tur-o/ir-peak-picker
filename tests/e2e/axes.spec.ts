import { test, expect } from './fixtures';

test.describe('Axis calibration', () => {
  test('a piecewise X axis and a linear Y axis, typed in the sidebar', async ({ app, page }) => {
    await app.loadCalibratedSample();
    // Clear the values the set-up typed, then type them as a user would.
    await app.mutate('session.axes.x.ticks.forEach((t) => { t.value = null; }); session.axes.y.ticks.forEach((t) => { t.value = null; });');
    await app.goTo('X axis');
    await expect(page.locator('.callout')).toContainText('Enter a value');
    await expect(app.tab('Y axis')).toBeDisabled();

    await page.locator('#tick-x-0').fill('4000');
    await page.locator('#tick-x-1').fill('2000');
    await page.locator('#tick-x-2').fill('400');
    await expect(page.locator('.callout.success')).toContainText('Piecewise linear, break at 2000');
    await page.getByRole('button', { name: 'Y axis →' }).click();
    await expect(app.tab('Y axis')).toHaveAttribute('aria-current', 'step');

    await page.locator('#tick-y-0').fill('0');
    await page.locator('#tick-y-1').fill('60');
    await page.locator('#tick-y-2').fill('100');
    await expect(page.locator('.callout.success')).toContainText('Linear. The check tick is 0.00% of the axis off.');
    await expect(app.tab('Baseline')).toBeEnabled();
  });

  test('a check tick far from the chosen scale warns of a poor fit', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('X axis');
    await page.locator('#scale-x').selectOption('linear');
    await expect(page.getByRole('alert')).toContainText('Poor fit');
    await expect(page.locator('#tick-x-1')).toBeEnabled();
  });

  test('the middle tick is unused on a linear axis when check ticks are off', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.mutate("settings.checkTick = false; session.axes.y.scale = 'linear';");
    await app.goTo('Y axis');
    await expect(page.locator('#tick-y-1')).toBeDisabled();
    await expect(page.locator('.callout.success')).toContainText('set by the two outer ticks');
  });

  test('dragging a tick line moves its position, and the magnifier centres on its handle', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('X axis');
    const pos = await app.state<number>('session.axes.x.ticks[2].pos');
    const at = await app.plotToClient(pos, 0.5);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 30, at.y + 40, { steps: 6 });
    await expect(page.locator('.loupe')).toBeVisible();
    await page.mouse.up();
    const moved = await app.state<number>('session.axes.x.ticks[2].pos');
    expect(moved).toBeLessThan(pos);
    expect(await app.state('ui.activeTick')).toEqual({ axis: 'x', index: 2 });
    await expect(page.locator('.tick.active input')).toHaveId('tick-x-2');
  });
});
