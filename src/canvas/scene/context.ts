// What every part of the scene draws with.

import type { DeepReadonly } from 'vue';
import type { PlotLayout } from '../../domain/types';
import type { Camera } from '../camera';
import type { Background, CanvasReads } from '../context';
import type { CanvasGesture } from '../input/gestures';

export interface Box { x: number; y: number; width: number; height: number }

/**
 * Handles found by position rather than by Konva's hit test: the resize corners of the
 * selected markup item and the frame of a crop. The markup part fills these in as it draws.
 */
export interface MarkupHandles {
  resizeCorners: { corner: 'tl' | 'tr' | 'bl' | 'br'; x: number; y: number }[];
  cropFrame: Box | null;
}

export interface SceneContext {
  read: CanvasReads;
  camera: Camera;
  /** The scan or straightened plot being shown (reactive). */
  background(): Background | null;
  /** The straightened plot's layout; only called by parts drawn on plot steps. */
  layout(): PlotLayout;
  /** The gesture in progress (reactive). */
  gesture(): DeepReadonly<CanvasGesture> | null;
  /** Whether a box (world pixels) is at least partly on screen, give or take `margin` screen pixels. */
  onScreen(x: number, y: number, width?: number, height?: number, margin?: number): boolean;
  /** Device pixels per world pixel: pictures are drawn from a copy with about this many pixels. */
  detail(): number;
  /** Ask for another draw, e.g. when a picture has loaded. */
  invalidate(): void;
  handles: MarkupHandles;
}
