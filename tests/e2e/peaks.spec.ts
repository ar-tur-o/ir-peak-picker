import { test, expect } from './fixtures';

const rows = '.panel table.peaks tbody tr[data-peak]';

test.describe('Baseline and peaks', () => {
  test('the Baseline step starts with a flat two-anchor line', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Baseline');
    const anchors = await app.state<{ u: number; v: number }[]>('session.baseline');
    expect(anchors.map((a) => [a.u, a.v])).toEqual([[0.03, 0.9], [0.97, 0.9]]);
    await expect(page.locator('.anchors tbody tr')).toHaveCount(2);
  });

  test('double-click adds peaks; Delete, undo and redo', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    await app.dblclickPlot(0.2, 0.3);
    await app.dblclickPlot(0.6, 0.4);
    await expect(page.locator(rows)).toHaveCount(2);
    // Sorted by wavenumber, high to low; the newest peak is selected.
    await expect(page.locator(`${rows}.selected`)).toHaveCount(1);
    const values = await page.locator(`${rows} td.num:first-child`).allInnerTexts();
    expect(Number(values[0])).toBeGreaterThan(Number(values[1]));

    await page.keyboard.press('Delete');
    await expect(page.locator(rows)).toHaveCount(1);
    await page.keyboard.press('Control+z');
    await expect(page.locator(rows)).toHaveCount(2);
    await page.keyboard.press('Control+Shift+z');
    await expect(page.locator(rows)).toHaveCount(1);
  });

  test('intensity is rated from the baseline', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Baseline');
    await app.goTo('Peaks');
    await app.mutate(`session.points.push(
      { id: 101, u: 0.2, v: 0.2, intensity: null, width: null, shoulder: false, split: false, assignments: [] },
      { id: 102, u: 0.5, v: 0.55, intensity: null, width: null, shoulder: false, split: false, assignments: [] },
      { id: 103, u: 0.7, v: 0.85, intensity: null, width: null, shoulder: false, split: false, assignments: [] });`);
    const auto = await page.locator(`${rows} td.pick select[aria-label^="Intensity"] option[value=""]`).allInnerTexts();
    expect(auto.map((text) => text.trim())).toEqual(['s auto', 'm auto', 'w auto']);
  });

  test('a box selects, G moves the selection, Esc puts it back', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    await app.mutate(`session.points.push(
      { id: 201, u: 0.3, v: 0.5, intensity: null, width: null, shoulder: false, split: false, assignments: [] },
      { id: 202, u: 0.35, v: 0.55, intensity: null, width: null, shoulder: false, split: false, assignments: [] });`);
    await app.drag(await app.plotToClient(0.25, 0.6), await app.plotToClient(0.4, 0.45));
    expect((await app.state<number[]>('ui.selection')).sort()).toEqual([201, 202]);

    const start = await app.plotToClient(0.5, 0.5);
    await page.mouse.move(start.x, start.y);
    await page.keyboard.press('g');
    await expect(page.locator('.canvas-chip')).toContainText('Moving 2');
    await page.mouse.move(start.x + 50, start.y, { steps: 5 });
    const moved = await app.state<{ u: number }[]>('session.points');
    expect(moved[0].u).toBeGreaterThan(0.3);
    await page.keyboard.press('Escape');
    const back = await app.state<{ u: number }[]>('session.points');
    expect(back.map((p) => p.u)).toEqual([0.3, 0.35]);

    await page.keyboard.press('g');
    await page.mouse.move(start.x + 100, start.y, { steps: 5 });
    await page.keyboard.press('Enter');
    await expect(page.locator('.canvas-chip')).toHaveCount(0);
    const dropped = await app.state<{ u: number }[]>('session.points');
    expect(dropped[0].u).toBeGreaterThan(0.3);
    await page.keyboard.press('Control+z');
    expect((await app.state<{ u: number }[]>('session.points')).map((p) => p.u)).toEqual([0.3, 0.35]);
  });

  test('arrow keys move the selected peaks, not a focused sidebar button', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    await app.dblclickPlot(0.5, 0.5);
    const before = await app.state<number>('session.points[0].u');
    await page.keyboard.press('ArrowRight');
    expect(await app.state<number>('session.points[0].u')).toBeGreaterThan(before);

    const after = await app.state<number>('session.points[0].u');
    await page.locator('.side .flag[title="Shoulder"]').first().focus();
    await page.keyboard.press('ArrowRight');
    expect(await app.state<number>('session.points[0].u')).toBe(after);
  });

  test('double-clicking a peak suggests assignments', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    // About 1715 cm⁻¹: the sample's carbonyl band. 1715 sits 2285 cm⁻¹ past the break (2000 -> 400 over 3200 / 5200 of the axis).
    const u = 2000 / 5200 + (2000 - 1715) / 1600 * (3200 / 5200);
    await app.mutate(`session.points.push({ id: 301, u: ${u}, v: 0.3, intensity: null, width: null, shoulder: false, split: false, assignments: [] });`);
    await app.dblclickPlot(u, 0.3);
    const menu = page.getByRole('dialog', { name: 'Suggested assignments' });
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('1715');
    // Ketones are listed by both sources, so both are bold (they place 1715 in range).
    const ketone = menu.locator('tbody tr').filter({ hasText: 'aliphatic ketone' });
    await expect(ketone.locator('.source.supports')).toHaveText(['LibreTexts', 'OpenStax']);
    await ketone.click();
    await expect(page.locator(`${rows} .assign-label`)).toContainText('C=O stretch');

    // A second assignment: the first stays the main one until another is made main.
    const acid = menu.locator('tbody tr').filter({ hasText: 'carboxylic acid' }).filter({ hasText: 'dimer' });
    await acid.click();
    await expect(page.locator(`${rows} .assign-label`)).toContainText('+1 more');
    await expect(ketone.locator('.rank.main')).toBeVisible();
    await acid.getByRole('button', { name: 'make main' }).click();
    await expect(acid.locator('.rank.main')).toBeVisible();
    expect(await app.state<string[]>('session.points[0].assignments')).toEqual([
      'c=o-stretching-carboxylic-acid-dimer', 'c=o-stretching-aliphatic-ketone-or-cyclohexanone-or-cyclopentenone',
    ]);

    // Clicking a chosen one removes it.
    await acid.click();
    await expect(page.locator(`${rows} .assign-label`)).not.toContainText('more');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });
  test('an expected compound: its drawing, the check, and its groups marked and highlighted', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Peaks');
    // The sample's axis: 4000 -> 2000 over 2000 / 5200 of the width, then 2000 -> 400 over the rest.
    const uOf = (wavenumber: number) => (wavenumber >= 2000 ? (4000 - wavenumber) / 2000 * (2000 / 5200)
      : 2000 / 5200 + (2000 - wavenumber) / 1600 * (3200 / 5200));
    await app.mutate(`session.points.push(
      { id: 501, u: ${uOf(3400)}, v: 0.3, intensity: null, width: null, shoulder: false, split: false, assignments: [] },
      { id: 502, u: ${uOf(1700)}, v: 0.3, intensity: null, width: null, shoulder: false, split: false, assignments: [] });`);

    const box = page.getByRole('textbox', { name: /Expected compound/ });
    await box.fill('C1CC(');
    await expect(page.locator('.structure-card')).toContainText("isn't a structure RDKit can read");

    await box.fill('CN1C=NC2=C1C(=O)N(C(=O)N2C)C'); // caffeine
    const drawing = page.locator('.structure-drawing img');
    await expect(drawing).toBeVisible({ timeout: 20_000 }); // RDKit loads on first use
    expect(await app.state<string>('session.expectedSmiles')).toBe('CN1C=NC2=C1C(=O)N(C(=O)N2C)C');
    // Caffeine has no O–H or N–H: nothing in it explains 3400.
    const check = page.locator('.structure-check');
    await expect(check.getByRole('heading', { name: 'Not explained by the structure' })).toBeVisible();
    await expect(check.locator('.check-list').last()).toContainText('3400');

    // The suggestions for 1700 mark its carbonyl groups, and hovering one highlights its atoms.
    await app.dblclickPlot(uOf(1700), 0.3);
    const menu = page.getByRole('dialog', { name: 'Suggested assignments' });
    const marked = menu.locator('tbody tr').filter({ hasText: 'in expected compound' }).first();
    await expect(marked).toBeVisible();
    const order = await menu.locator('tbody tr td:nth-child(3)').allInnerTexts();
    const plain = await drawing.getAttribute('src');
    await marked.hover();
    expect((await app.state<number[]>('ui.highlightAtoms')).length).toBeGreaterThan(0);
    await expect(drawing).not.toHaveAttribute('src', plain!);
    await page.mouse.move(5, 5);
    expect(await app.state<number[]>('ui.highlightAtoms')).toEqual([]);

    // Cleared, nothing is marked, and the order is the same: the structure never reorders.
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Clear the expected compound' }).click();
    await expect(drawing).toHaveCount(0);
    await app.dblclickPlot(uOf(1700), 0.3);
    await expect(menu).not.toContainText('in expected compound');
    const unmarked = await menu.locator('tbody tr td:nth-child(3)').allInnerTexts();
    expect(unmarked).toEqual(order.map((text) => text.replace(/\s*in expected compound/, '')));
  });
});
