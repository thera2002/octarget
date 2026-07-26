import type { EncodedTarget } from "@octarget/core";
import { rasterizeCanonicalTarget } from "./canonical-raster.js";
import {
  DEFAULT_FRAME_HEIGHT,
  DEFAULT_FRAME_WIDTH,
  DEFAULT_REFERENCE_WIDTH_PX,
  defaultTarget
} from "./defaults.js";
import {
  evaluateScene,
  type PipelineResult,
  type RectificationStrategy
} from "./pipeline.js";
import type { SceneDegradationOptions } from "./scene.js";

export interface DegradationSweepPoint extends PipelineResult {
  readonly name: string;
  readonly degradation: SceneDegradationOptions;
}

export interface DegradationSweepOptions {
  readonly frameWidth?: number;
  readonly frameHeight?: number;
  readonly targetWidthPx?: number;
  readonly rectificationStrategy?: RectificationStrategy;
  readonly target?: EncodedTarget;
  readonly cases?: readonly DegradationSweepCase[];
}

export interface DegradationSweepCase {
  readonly name: string;
  readonly degradation: SceneDegradationOptions;
}

const DEFAULT_CASES: readonly DegradationSweepCase[] = [
  { name: "baseline", degradation: {} },
  { name: "mild-defocus-noise", degradation: { defocusRadius: 1, noiseSigma: 6, seed: 11 } },
  {
    name: "handheld-combined",
    degradation: {
      motionBlurPx: 3,
      motionBlurAngleDegrees: 18,
      defocusRadius: 1,
      noiseSigma: 6,
      illuminationGradientX: 30,
      illuminationGradientY: -20,
      dotGainRadius: 1,
      seed: 12
    }
  },
  {
    name: "partial-occlusion",
    degradation: {
      motionBlurPx: 2,
      noiseSigma: 4,
      occlusions: [{ x: 560, y: 380, width: 80, height: 120, value: 128 }],
      seed: 13
    }
  }
];

/** Runs named combined optical/capture degradation scenarios through the full pipeline. */
export function runDegradationSweep(
  options: DegradationSweepOptions = {}
): readonly DegradationSweepPoint[] {
  const frameWidth = options.frameWidth ?? DEFAULT_FRAME_WIDTH;
  const frameHeight = options.frameHeight ?? DEFAULT_FRAME_HEIGHT;
  const targetWidthPx = options.targetWidthPx ?? DEFAULT_REFERENCE_WIDTH_PX;
  const target = options.target ?? defaultTarget();
  const canonical = rasterizeCanonicalTarget(target);
  const cases = options.cases ?? DEFAULT_CASES;
  return cases.map(({ name, degradation }) => ({
    name,
    degradation,
    ...evaluateScene(
      target,
      canonical,
      { frameWidth, frameHeight, targetWidthPx, degradation },
      { rectificationStrategy: options.rectificationStrategy ?? "adaptive" }
    )
  }));
}