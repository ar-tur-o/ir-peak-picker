// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { PRECISION, PrecisionPointer } from '../../src/canvas/input/precision';

const move = (x: number, y: number, movementX: number, movementY: number, shiftKey = false) =>
  ({ clientX: x, clientY: y, movementX, movementY, shiftKey }) as PointerEvent;

let lockElement: Element | null = null;
Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => lockElement });
afterEach(() => { lockElement = null; });

describe('PrecisionPointer', () => {
  it('moves a quarter as far with Shift, measured in CSS pixels', () => {
    const pointer = new PrecisionPointer(document.createElement('div'), () => {}, () => {});
    pointer.start({ x: 100, y: 100 });
    expect(pointer.follow(move(140, 100, 40, 0, true))).toEqual({ x: 100 + 40 * PRECISION, y: 100 });
  });

  it('scales locked movement to CSS pixels when the browser reports device pixels', () => {
    const element = document.createElement('div');
    const pointer = new PrecisionPointer(element, () => {}, () => {});
    // Hovering, unlocked: movementX is twice the cursor's real travel (a 2x screen).
    for (let i = 1; i <= 20; i++) pointer.observe(move(i * 5, 0, 10, 0));
    pointer.start({ x: 100, y: 100 });
    lockElement = element;
    document.dispatchEvent(new Event('pointerlockchange'));
    pointer.follow(move(0, 0, 999, 999, true)); // the stray move right after locking is skipped
    const at = pointer.follow(move(0, 0, 80, 0, true));
    // 80 device pixels = 40 CSS pixels; with Shift, a quarter of that.
    expect(at.x).toBeCloseTo(100 + 40 * PRECISION);
  });
});
