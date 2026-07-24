import type { EncodedTarget } from "@octarget/core";
import { rasterizeCanonicalTarget } from "./canonical-raster.js";
import { DEFAULT_FRAME_HEIGHT, DEFAULT_FRAME_WIDTH, defaultTarget } from "./defaults.js";
import { evaluateScene, type PipelineResult } from "./pipeline.js";

export interface DistanceSweepPoint extends PipelineResult {
  readonly targetWidthPx: number;
}

export interface DistanceSweepOptions {
  readonly frameWidth?: number;
  readonly frameHeight?: number;
  /** Apparent target widths to test, in descending order of proximity. */
  readonly widths?: readonly number[];
  readonly target?: EncodedTarget;
}

const DEFAULT_WIDTHS: readonly number[] = [
  900, 700, 500, 350, 250, 180, 140, 110, 90, 70, 55, 45, 35
];

/**
 * Sweeps apparent target width (a proxy for camera distance) through the full
 * detect -> rectify -> decode pipeline on a synthetic, fronto-parallel,
 * centered scene, and reports where detection and decoding break down.
 */
export function runDistanceSweep(
  options: DistanceSweepOptions = {}
): readonly DistanceSweepPoint[] {
  const frameWidth = options.frameWidth ?? DEFAULT_FRAME_WIDTH;
  const frameHeight = options.frameHeight ?? DEFAULT_FRAME_HEIGHT;
  const target = options.target ?? defaultTarget();
  const canonical = rasterizeCanonicalTarget(target);
  const widths = options.widths ?? DEFAULT_WIDTHS;
  return widths.map((targetWidthPx) => ({
    targetWidthPx,
    ...evaluateScene(target, canonical, { frameWidth, frameHeight, targetWidthPx })
  }));
}
