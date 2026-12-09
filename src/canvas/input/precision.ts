// Precision dragging: while a drag or grab is under way, the point that moves things is a
// "virtual pointer" that follows the mouse, at a quarter of the speed while Shift is held.
//
// With Shift held the real cursor is hidden and, where the browser allows it, locked in
// place, so it comes back next to the slowed-down point instead of far away from it.

import type { XY } from '../../domain/types';

/** Holding Shift moves whatever is dragged, grabbed or nudged at this fraction of the speed. */
export const PRECISION = 0.25;
/** A single move this large while the cursor is locked is a browser glitch, not a hand movement. */
const LOCKED_SPIKE_PX = 300;
/**
 * While the cursor is locked only the browser's movementX/Y are known, and some browsers report them
 * in device pixels rather than CSS pixels (twice as far on a 2x screen), which would make Shift only
 * half as slow. Unlocked moves carry both, so they calibrate the locked ones. Limits on the factor:
 */
const MOVEMENT_SCALE_RANGE = [0.2, 1.5] as const;

export class PrecisionPointer {
  /** In client pixels; null when no drag or grab is under way. */
  private virtual: XY | null = null;
  /** The real pointer at the last move, to measure how far it went. */
  private lastClient: XY | null = null;
  private skipMoves = 0;
  private lockAsked = false;
  private shiftHeld = false;
  private locked = false;
  private releasing = false;
  /** CSS pixels per unit of movementX/Y, measured from unlocked moves. */
  private movementScale = 1;
  private calibration = { client: 0, movement: 0, last: null as XY | null };

  /**
   * `onChange`: the cursor should be hidden or shown. `onLockLost`: the browser ended the lock itself,
   * which it does when Esc is pressed, and it keeps that Esc from the page.
   */
  constructor(private readonly element: HTMLElement, private readonly onChange: () => void, private readonly onLockLost: () => void) {
    // Entering or leaving the lock (also by Esc): browsers may send one stray move with a bogus position or
    // movement right after, so skip it, then measure moves afresh from wherever the cursor really is.
    document.addEventListener('pointerlockchange', this.onLockChange);
  }

  get active() { return this.virtual !== null; }
  /** The cursor is hidden: the user watches the point and the magnifier instead. */
  get hidesCursor() { return this.active && this.shiftHeld; }
  get position(): XY | null { return this.virtual && { ...this.virtual }; }

  /** Start following the mouse from `client`. `measureFromNextMove`: the real pointer may be elsewhere (G). */
  start(client: XY, measureFromNextMove = false) {
    this.virtual = { ...client };
    this.lastClient = measureFromNextMove ? null : { ...client };
    this.updateLock();
  }

  stop() {
    this.virtual = null;
    this.lastClient = null;
    this.updateLock();
  }

  /** Every pointer move, dragging or not: measures movementX/Y against the cursor's real travel. */
  observe(event: PointerEvent) {
    const c = this.calibration;
    if (document.pointerLockElement) { c.last = null; return; }
    const at = { x: event.clientX, y: event.clientY };
    const moved = Math.abs(event.movementX) + Math.abs(event.movementY);
    if (c.last && moved > 0 && moved < LOCKED_SPIKE_PX) {
      // A running sum that slowly forgets, so one odd event can't swing it.
      c.client = c.client * 0.98 + Math.abs(at.x - c.last.x) + Math.abs(at.y - c.last.y);
      c.movement = c.movement * 0.98 + moved;
      if (c.movement > 20) {
        const [min, max] = MOVEMENT_SCALE_RANGE;
        this.movementScale = Math.min(max, Math.max(min, c.client / c.movement));
      }
    }
    c.last = at;
  }

  /** Advance by this move (a quarter of it with Shift) and return the new position, in client pixels. */
  follow(event: PointerEvent): XY {
    const locked = document.pointerLockElement === this.element;
    let dx = 0;
    let dy = 0;
    if (this.skipMoves > 0) {
      this.skipMoves -= 1;
    } else if (locked) {
      dx = event.movementX * this.movementScale;
      dy = event.movementY * this.movementScale;
      if (Math.hypot(dx, dy) > LOCKED_SPIKE_PX) dx = dy = 0;
    } else {
      if (this.lastClient) { dx = event.clientX - this.lastClient.x; dy = event.clientY - this.lastClient.y; }
      this.lastClient = { x: event.clientX, y: event.clientY };
    }
    const factor = event.shiftKey ? PRECISION : 1;
    const from = this.virtual ?? { x: event.clientX, y: event.clientY };
    this.virtual = { x: from.x + dx * factor, y: from.y + dy * factor };
    return { ...this.virtual };
  }

  /** Shift held or let go. */
  setShift(held: boolean) {
    if (this.shiftHeld === held) return;
    this.shiftHeld = held;
    this.updateLock();
    this.onChange();
  }

  destroy() {
    document.removeEventListener('pointerlockchange', this.onLockChange);
    if (document.pointerLockElement === this.element) {
      this.releasing = true;
      document.exitPointerLock();
    }
  }

  private onLockChange = () => {
    const wasLocked = this.locked;
    this.locked = document.pointerLockElement === this.element;
    this.lastClient = null;
    this.skipMoves = 1;
    const lost = wasLocked && !this.locked && !this.releasing;
    this.releasing = false;
    this.onChange();
    if (lost) this.onLockLost();
  };

  /** Locked while Shift is held during a drag or grab; asked for once each time, as the browser may refuse. */
  private updateLock() {
    const want = this.shiftHeld && this.active;
    const locked = document.pointerLockElement === this.element;
    if (want && !locked && !this.lockAsked) {
      this.lockAsked = true;
      try {
        // Refused (not allowed here, or too soon after the last lock): the cursor is still hidden, which is enough.
        const request = this.element.requestPointerLock?.() as Promise<void> | undefined;
        request?.catch?.(() => {});
      } catch { /* older browsers throw instead */ }
    }
    if (!want) {
      this.lockAsked = false;
      if (locked) {
        this.releasing = true;
        document.exitPointerLock();
      }
    }
  }
}
