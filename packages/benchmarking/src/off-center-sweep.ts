import type { EncodedTarget } from "@octarget/core";
import { rasterizeCanonicalTarget } from "./canonical-raster.js";
import {
  DEFAULT_FRAME_HEIGHT,
  DEFAULT_FRAME_WIDTH,
  DEFAULT_REFERENCE_WIDTH_PX,
  defaultTarget
} from "./defaults.js";
import { evaluateScene, type PipelineResult } from "./pipeline.js";

export interface OffCenterSweepPoint extends PipelineResult {
  readonly offsetPx: number;
}

export interface OffCenterSweepOptions {
  readonly frameWidth?: number;
  readonly frameHeight?: number;
  readonly targetWidthPx?: number;
  /** Horizontal offsets from the frame center to test, in pixels. */
  readonly offsetsPx?: readonly number[];
  readonly target?: EncodedTarget;
}

const DEFAULT_OFFSETS_PX: readonly number[] = [0, 100, 200, 300, 400, 450, 500, 540, 560];

/**
 * Sweeps horizontal off-center framing (the target drifting toward the frame
 * edge, as when someone can't visually confirm they've aimed the camera)
 * through the full pipeline at a fixed representative distance.
 */
export function runOffCenterSweep(
  options: OffCenterSweepOptions = {}
): readonly OffCenterSweepPoint[] {
  const frameWidth = options.frameWidth ?? DEFAULT_FRAME_WIDTH;
  const frameHeight = options.frameHeight ?? DEFAULT_FRAME_HEIGHT;
  const targetWidthPx = options.targetWidthPx ?? DEFAULT_REFERENCE_WIDTH_PX;
  const target = options.target ?? defaultTarget();
  const canonical = rasterizeCanonicalTarget(target);
  const offsets = options.offsetsPx ?? DEFAULT_OFFSETS_PX;
  return offsets.map((offsetPx) => ({
    offsetPx,
    ...evaluateScene(target, canonical, {
      frameWidth,
      frameHeight,
      targetWidthPx,
      centerX: frameWidth / 2 + offsetPx
    })
  }));
}
