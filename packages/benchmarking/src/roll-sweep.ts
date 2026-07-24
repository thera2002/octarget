import type { EncodedTarget } from "@octarget/core";
import { rasterizeCanonicalTarget } from "./canonical-raster.js";
import {
  DEFAULT_FRAME_HEIGHT,
  DEFAULT_FRAME_WIDTH,
  DEFAULT_REFERENCE_WIDTH_PX,
  defaultTarget
} from "./defaults.js";
import { evaluateScene, type PipelineResult } from "./pipeline.js";

export interface RollSweepPoint extends PipelineResult {
  readonly rollDegrees: number;
}

export interface RollSweepOptions {
  readonly frameWidth?: number;
  readonly frameHeight?: number;
  readonly targetWidthPx?: number;
  /** In-plane rotation angles to test, in degrees ("camera rotated about its own axis"). */
  readonly degrees?: readonly number[];
  readonly target?: EncodedTarget;
}

const DEFAULT_DEGREES: readonly number[] = [0, 15, 30, 45, 60, 75, 90, 120, 150, 180];

/**
 * Sweeps in-plane camera roll through the full pipeline at a fixed
 * representative distance. Unlike shear/tilt, roll doesn't foreshorten the
 * target, so it mainly stresses landmark shape recognition and the
 * constellation search, not projective geometry.
 */
export function runRollSweep(options: RollSweepOptions = {}): readonly RollSweepPoint[] {
  const frameWidth = options.frameWidth ?? DEFAULT_FRAME_WIDTH;
  const frameHeight = options.frameHeight ?? DEFAULT_FRAME_HEIGHT;
  const targetWidthPx = options.targetWidthPx ?? DEFAULT_REFERENCE_WIDTH_PX;
  const target = options.target ?? defaultTarget();
  const canonical = rasterizeCanonicalTarget(target);
  const degrees = options.degrees ?? DEFAULT_DEGREES;
  return degrees.map((rollDegrees) => ({
    rollDegrees,
    ...evaluateScene(target, canonical, { frameWidth, frameHeight, targetWidthPx, rollDegrees })
  }));
}
