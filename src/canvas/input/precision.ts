// Precision dragging. While a drag or grab is under way, what moves things is a "virtual pointer":
// each pointer move adds the cursor's own movement to it, times a speed: 1, or PRECISION while
// Shift is held. The cursor stays an ordinary cursor and moves as usual; the point lags behind it.
//
// The movement is measured from the cursor's positions (clientX/Y) and nothing else, which every
// browser reports the same way. (Pointer lock was tried, to keep the cursor next to the point, but
// it only reports raw movement, which browsers scale differently, so Shift wasn't slow everywhere.)

import type { XY } from '../../domain/types';

/** Holding Shift moves whatever is dragged, grabbed or nudged at this fraction of the speed. */
export const PRECISION = 0.25;

export class PrecisionPointer {
  /** In client pixels; null when no drag or grab is under way. */
  private virtual: XY | null = null;
  /** The cursor at the last move, to measure how far it went; null until the first move is seen. */
  private lastClient: XY | null = null;

  get active() { return this.virtual !== null; }
  get position(): XY | null { return this.virtual && { ...this.virtual }; }

  /** Start following the mouse from `client`. `measureFromNextMove`: the cursor may be elsewhere (G). */
  start(client: XY, measureFromNextMove = false) {
    this.virtual = { ...client };
    this.lastClient = measureFromNextMove ? null : { ...client };
  }

  stop() {
    this.virtual = null;
    this.lastClient = null;
  }

  /** Advance by this move's cursor movement times the speed, and return the new position, in client pixels. */
  follow(event: PointerEvent): XY {
    const at = { x: event.clientX, y: event.clientY };
    const speed = event.shiftKey ? PRECISION : 1;
    const from = this.virtual ?? at;
    const last = this.lastClient ?? at;
    this.virtual = { x: from.x + (at.x - last.x) * speed, y: from.y + (at.y - last.y) * speed };
    this.lastClient = at;
    return { ...this.virtual };
  }
}
