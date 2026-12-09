import { describe, expect, it } from 'vitest';
import { PRECISION, PrecisionPointer } from '../../src/canvas/input/precision';

const move = (x: number, y: number, shiftKey = false) => ({ clientX: x, clientY: y, shiftKey }) as PointerEvent;

describe('PrecisionPointer', () => {
  it('moves with the cursor, and at a quarter of its speed while Shift is held', () => {
    const pointer = new PrecisionPointer();
    pointer.start({ x: 100, y: 100 });
    expect(pointer.follow(move(140, 120))).toEqual({ x: 140, y: 120 });
    expect(pointer.follow(move(180, 120, true))).toEqual({ x: 140 + 40 * PRECISION, y: 120 });
  });

  it('is never tied to where the cursor is: after Shift, the point keeps its distance', () => {
    const pointer = new PrecisionPointer();
    pointer.start({ x: 0, y: 0 });
    pointer.follow(move(100, 0, true)); // the point lags 75 px behind
    expect(pointer.follow(move(110, 0))).toEqual({ x: 25 + 10, y: 0 });
  });

  it('ignores browser movementX/Y entirely, so every browser moves the same', () => {
    const pointer = new PrecisionPointer();
    pointer.start({ x: 0, y: 0 });
    const event = { clientX: 40, clientY: 0, movementX: 999, movementY: 999, shiftKey: true } as PointerEvent;
    expect(pointer.follow(event)).toEqual({ x: 10, y: 0 });
  });

  it('for G, measures from the next move, wherever the cursor really is', () => {
    const pointer = new PrecisionPointer();
    pointer.start({ x: 50, y: 50 }, true);
    expect(pointer.follow(move(500, 500))).toEqual({ x: 50, y: 50 });
    expect(pointer.follow(move(520, 500))).toEqual({ x: 70, y: 50 });
  });
});
