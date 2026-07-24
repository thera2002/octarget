import type { EncodedTarget } from "@octarget/core";
import { rasterizeCanonicalTarget } from "./canonical-raster.js";
import {
  DEFAULT_FRAME_HEIGHT,
  DEFAULT_FRAME_WIDTH,
  DEFAULT_REFERENCE_WIDTH_PX,
  defaultTarget
} from "./defaults.js";
import { evaluateScene, type PipelineResult } from "./pipeline.js";

export interface ShearSweepPoint extends PipelineResult {
  readonly shearDegrees: number;
}

export interface ShearSweepOptions {
  readonly frameWidth?: number;
  readonly frameHeight?: number;
  readonly targetWidthPx?: number;
  /** Out-of-plane tilt angles to test, in degrees ("camera panned to one side"). */
  readonly degrees?: readonly number[];
  readonly target?: EncodedTarget;
}

const DEFAULT_DEGREES: readonly number[] = [0, 10, 20, 30, 40, 50, 60, 70, 75, 80];

/**
 * Sweeps out-of-plane camera tilt ("shear"/keystone distortion — the target
 * plane isn't fronto-parallel to the camera) through the full pipeline at a
 * fixed representative distance.
 */
export function runShearSweep(options: ShearSweepOptions = {}): readonly ShearSweepPoint[] {
  const frameWidth = options.frameWidth ?? DEFAULT_FRAME_WIDTH;
  const frameHeight = options.frameHeight ?? DEFAULT_FRAME_HEIGHT;
  const targetWidthPx = options.targetWidthPx ?? DEFAULT_REFERENCE_WIDTH_PX;
  const target = options.target ?? defaultTarget();
  const canonical = rasterizeCanonicalTarget(target);
  const degrees = options.degrees ?? DEFAULT_DEGREES;
  return degrees.map((shearDegrees) => ({
    shearDegrees,
    ...evaluateScene(target, canonical, {
      frameWidth,
      frameHeight,
      targetWidthPx,
      tiltYDegrees: shearDegrees
    })
  }));
}
