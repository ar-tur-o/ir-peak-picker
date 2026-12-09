// Arrow keys: move the selection, the active tick (X axis: left and right; Y axis: up and
// down) or the last-pressed frame corner by a few screen pixels. Shift moves a quarter as
// far; holding an arrow speeds it up. A run of nudges ends after a short pause.

import { PRECISION } from './precision';

/** One arrow-key press, in screen pixels at the current zoom (Shift: a quarter of that). */
const NUDGE_PX = 4;
/** A held arrow (without Shift) moves 2x after 0.5 s and 4x after 1 s. */
const SPEED_UP: readonly [afterMs: number, factor: number][] = [[1000, 4], [500, 2]];
/** A pause this long ends a run of nudges: one undo step, and the magnifier hides. */
const SETTLE_MS = 600;

const DIRECTIONS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export const isArrow = (key: string) => key in DIRECTIONS;

export class Nudger {
  private heldSince: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly onSettled: () => void) {}

  /** How far this key press moves, in screen pixels, as [dx, dy]. */
  step(event: KeyboardEvent): [number, number] {
    const [ax, ay] = DIRECTIONS[event.key] ?? [0, 0];
    const now = performance.now();
    if (!event.repeat || this.heldSince === null) this.heldSince = now;
    const held = now - this.heldSince;
    const boost = event.shiftKey ? 1 : (SPEED_UP.find(([after]) => held > after)?.[1] ?? 1);
    const distance = NUDGE_PX * (event.shiftKey ? PRECISION : 1) * boost;
    return [ax * distance, ay * distance];
  }

  /** A nudge happened: the run continues until a pause. */
  moved() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), SETTLE_MS);
  }

  /** End the run now (e.g. when a drag starts). */
  settle() {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.heldSince = null;
    this.onSettled();
  }
}
