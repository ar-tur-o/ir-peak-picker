// Shared set-up for the end-to-end tests.
//
// Every test gets a fresh browser context (so empty storage), fails on any page error,
// and blocks every request that leaves the app's own origin: the app must work offline.
// `app` wraps the page with helpers that know the app's layout and its test hook,
// window.irPeakPicker (see src/main.ts).

import { test as base, expect, type Page } from '@playwright/test';

export interface XY { x: number; y: number }

export class App {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto('./');
    await this.page.waitForFunction(() => (window as any).irPeakPicker?.ui.restored === true);
  }

  /** Read part of the app's state (a JSON copy). */
  state<T>(read: string): Promise<T> {
    return this.page.evaluate(`JSON.parse(JSON.stringify(window.irPeakPicker.${read}))`) as Promise<T>;
  }

  /** Change the state directly, for set-up the UI would take many steps to reach. */
  async mutate(body: string) {
    await this.page.evaluate(`(() => { const { session, settings, ui } = window.irPeakPicker; ${body} })()`);
    await this.page.waitForTimeout(50);
  }

  tab(label: string) {
    return this.page.locator('.steps .step', { hasText: label });
  }

  async goTo(label: string) {
    await this.tab(label).click();
    await expect(this.tab(label)).toHaveAttribute('aria-current', 'step');
  }

  async loadSample() {
    await this.page.getByRole('button', { name: 'Try it with a sample spectrum' }).click();
    await expect(this.tab('Frame')).toHaveAttribute('aria-current', 'step');
  }

  /** The sample spectrum, framed and calibrated exactly (the sample is drawn rotated by 1.8°). */
  async loadCalibratedSample() {
    await this.loadSample();
    await this.mutate(`
      const a = 1.8 * Math.PI / 180, cx = 750, cy = 500;
      const map = (x, y) => { const dx = x - 700, dy = y - 430;
        return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) }; };
      session.corners = { tl: map(130, 60), tr: map(1330, 60), br: map(1330, 740), bl: map(130, 740) };
      session.axes.x.scale = 'piecewise'; session.axes.y.scale = 'linear';
      [[0, 4000], [2000 / 5200, 2000], [1, 400]].forEach(([pos, value], i) => Object.assign(session.axes.x.ticks[i], { pos, value }));
      [[0, 0], [0.6, 60], [1, 100]].forEach(([pos, value], i) => Object.assign(session.axes.y.ticks[i], { pos, value }));
    `);
  }

  /** Canvas zoom: screen pixels per image (or straightened-plot) pixel. */
  zoom() {
    return this.state<number>('ui.zoom');
  }

  /** Image (Frame) or straightened-plot pixels -> client pixels. */
  toClient(point: XY): Promise<XY> {
    return this.page.evaluate((p) => {
      const hook = (window as any).irPeakPicker;
      if (hook.toClient) return hook.toClient(p);
      const stage = (window as any).Konva.stages[0]; // the version before the test hook had toClient
      const onStage = stage.getLayers()[1].getAbsoluteTransform().point(p);
      const box = stage.container().getBoundingClientRect();
      return { x: box.left + onStage.x, y: box.top + onStage.y };
    }, point);
  }

  /** Plot coordinates (u, v; v up) -> client pixels, on a straightened-plot step. */
  async plotToClient(u: number, v: number): Promise<XY> {
    const view = await this.page.evaluate(([u, v]) => {
      const hook = (window as any).irPeakPicker;
      return hook.plotToView ? hook.plotToView(u, v) : null;
    }, [u, v]);
    if (view) return this.toClient(view);
    // Older builds: work it out from the layout of the straightened image.
    const layout = await this.layout();
    return this.toClient({ x: layout.plot.x + u * layout.plot.w, y: layout.plot.y + (1 - v) * layout.plot.h });
  }

  private async layout(): Promise<{ plot: { x: number; y: number; w: number; h: number } }> {
    const margin = (await this.state<number>('settings.marginPercent')) / 100;
    // Same rule as rectifiedLayout(): plot size from the frame's edges, margin around it, capped at 2400.
    const corners = await this.state<Record<string, XY>>('session.corners');
    const d = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
    let w = (d(corners.tl, corners.tr) + d(corners.bl, corners.br)) / 2;
    let h = (d(corners.tl, corners.bl) + d(corners.tr, corners.br)) / 2;
    const shrink = Math.min(1, 2400 / Math.max(w * (1 + 2 * margin), h * (1 + 2 * margin)));
    w *= shrink; h *= shrink;
    return { plot: { x: w * margin, y: h * margin, w, h } };
  }

  async dblclickPlot(u: number, v: number) {
    const at = await this.plotToClient(u, v);
    await this.page.mouse.dblclick(at.x, at.y);
    await this.page.waitForTimeout(50);
  }

  async drag(from: XY, to: XY, steps = 8) {
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down();
    await this.page.mouse.move(to.x, to.y, { steps });
    await this.page.mouse.up();
    await this.page.waitForTimeout(50);
  }

  /** Text of the export preview (Export step, a text format). */
  exportText() {
    return this.page.locator('.export-preview').innerText();
  }
}

export const test = base.extend<{ app: App; pageErrors: string[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await use(errors);
    expect(errors, 'errors on the page').toEqual([]);
  },
  app: async ({ page, pageErrors, baseURL }, use) => {
    void pageErrors;
    const origin = new URL(baseURL!).origin;
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
      return route.abort('blockedbyclient'); // the app must not depend on anything off its own origin
    });
    const app = new App(page);
    await app.open();
    await use(app);
  },
});

export { expect };
