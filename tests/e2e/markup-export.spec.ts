import { test, expect } from './fixtures';

test.describe('Markup', () => {
  test('text: add, edit, and an emptied text removes itself', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Markup');
    await page.getByRole('button', { name: 'Add text' }).click();
    const field = page.locator('#markup-text');
    await expect(field).toBeFocused();
    await field.fill('Carbonyl');
    await expect(page.locator('.markup-list li .name')).toHaveText(['Carbonyl']);

    await field.fill('');
    const empty = await app.plotToClient(0.3, 0.15); // deselect by clicking empty plot
    await page.mouse.click(empty.x, empty.y);
    await expect(page.locator('.markup-list li')).toHaveCount(0);
  });

  test('a structure from SMILES, and a readable error for bad SMILES', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Markup');
    await page.locator('#smiles-new').fill('C)C');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.locator('.smiles-form .help.error')).toContainText('SMILES');

    await page.locator('#smiles-new').fill('CC(=O)O');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.locator('.markup-list li .name')).toHaveText(['Structure: CC(=O)O']);
    const item = await app.state<{ kind: string; src: string; aspect: number }>('session.markup[0]');
    expect(item.kind).toBe('structure');
    expect(item.src).toMatch(/^data:image\/svg\+xml/);
    expect(item.aspect).toBeGreaterThan(0);
  });

  test('T adds text at the pointer', async ({ app, page }) => {
    await app.loadCalibratedSample();
    await app.goTo('Markup');
    const at = await app.plotToClient(0.4, 0.6);
    await page.mouse.move(at.x, at.y);
    await page.keyboard.press('t');
    const item = await app.state<{ u: number; v: number }>('session.markup[0]');
    expect(item.u).toBeCloseTo(0.4, 2);
    expect(item.v).toBeCloseTo(0.6, 2);
  });
});

test.describe('Export', () => {
  test.beforeEach(async ({ app }) => {
    await app.loadCalibratedSample();
    await app.goTo('Baseline');
    await app.mutate(`session.points.push(
      { id: 401, u: 0.1, v: 0.3, intensity: null, width: 'broad', shoulder: false, split: false, assignments: [] },
      { id: 402, u: 0.6, v: 0.25, intensity: 'm', width: null, shoulder: true, split: false, assignments: [] });`);
    await app.goTo('Export');
  });

  test('CSV, Markdown and a report line', async ({ app, page }) => {
    // The sidebar floats as a rounded card, as on every step, and the preview sits beside it, uncovered.
    const side = (await page.locator('aside.side').boundingBox())!;
    const preview = (await page.locator('.export-preview').boundingBox())!;
    expect(preview.x + preview.width).toBeLessThanOrEqual(side.x);
    expect(await page.locator('aside.side').evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('8px');
    const csv = await app.exportText();
    expect(csv.split('\n')[0]).toBe('Wavenumber (cm^-1),Transmittance (%T),Baseline (%T),Intensity,Width,Notes,Assignment');
    expect(csv.trim().split('\n')).toHaveLength(3); // header + two rows

    await page.locator('#col-baseline').uncheck();
    expect((await app.exportText()).split('\n')[0]).not.toContain('Baseline');

    await page.getByRole('button', { name: 'Markdown' }).click();
    const md = (await app.exportText()).split('\n');
    expect(md[0]).toMatch(/^\| Wavenumber \(cm⁻¹\) \| Transmittance \(%T\) \|/);
    expect(md[1]).toMatch(/^\| -+: \| -+: \|/);

    await page.getByRole('button', { name: 'Report' }).click();
    expect((await app.exportText()).trim()).toMatch(/^IR \(cm⁻¹\): \d+ \(s, br\), \d+ \(m, sh\)$/);
  });

  test('sources and references for the assignments', async ({ app, page }) => {
    await expect(page.locator('.export-references')).toHaveCount(0); // no assignments yet
    await app.mutate(`session.points[0].assignments = ['c=o-stretching-cyclobutanone', 'c=o-stretching-aldehyde'];`);
    await expect(page.locator('#col-sources')).not.toBeChecked();
    await page.locator('#col-sources').check();
    expect((await app.exportText()).split('\n')[0]).toMatch(/,Assignment,Sources$/);
    const references = page.locator('.export-references');
    await expect(references.getByRole('heading', { name: 'References' })).toBeVisible();
    await expect(references.locator('pre')).toContainText('McMurry. Organic Chemistry. OpenStax, 2023.');
    await expect(references.locator('pre')).toContainText('LibreTexts Chemistry');
  });

  test('the image preview is a stack of layers the checkboxes show and hide', async ({ page }) => {
    await page.getByRole('button', { name: 'Image' }).click();
    const layers = page.locator('.export-image canvas.export-layer');
    await expect(layers).toHaveCount(5);
    expect(await layers.evaluateAll((all) => all.map((c) => (c as HTMLElement).dataset.layer)))
      .toEqual(['plot', 'baseline', 'markup', 'markers', 'labels']);
    await page.locator('#img-markers').uncheck();
    await expect(page.locator('.export-layer[data-layer="markers"]')).toBeHidden();
    await expect(page.locator('.export-layer[data-layer="labels"]')).toBeVisible();
  });

  test('download gives a file named after the image', async ({ page }) => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /^Download \.csv/ }).click();
    expect((await download).suggestedFilename()).toBe('Sample-spectrum-peaks.csv');
  });
});
