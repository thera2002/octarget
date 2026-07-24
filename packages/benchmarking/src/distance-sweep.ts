import {
  encodeTarget,
  LANDMARKS,
  type EncodedTarget,
  type LandmarkDefinition
} from "@octarget/core";
import { decodeRectifiedTarget } from "@octarget/decoder";
import { detectClassicalTargets } from "@octarget/detector";
import { rectifyFromCorrespondences } from "@octarget/vision";
import { rasterizeCanonicalTarget, type CanonicalTargetRaster } from "./canonical-raster.js";
import { composeDistanceScene } from "./scene.js";

export interface DistanceSweepPoint {
  readonly targetWidthPx: number;
  readonly detected: boolean;
  readonly landmarksFound: number;
  readonly meanLandmarkErrorPx: number | undefined;
  readonly decoded: boolean;
}

export interface DistanceSweepOptions {
  readonly frameWidth?: number;
  readonly frameHeight?: number;
  /** Apparent target widths to test, in descending order of proximity. */
  readonly widths?: readonly number[];
  readonly target?: EncodedTarget;
}

const DEFAULT_FRAME_WIDTH = 1280;
const DEFAULT_FRAME_HEIGHT = 960;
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
  const target =
    options.target ?? encodeTarget({ payload: { type: "id", namespace: 7, identifier: 42n } });
  const canonical = rasterizeCanonicalTarget(target);
  const widths = options.widths ?? DEFAULT_WIDTHS;
  return widths.map((targetWidthPx) =>
    evaluateWidth(target, canonical, targetWidthPx, frameWidth, frameHeight)
  );
}

function evaluateWidth(
  target: EncodedTarget,
  canonical: CanonicalTargetRaster,
  targetWidthPx: number,
  frameWidth: number,
  frameHeight: number
): DistanceSweepPoint {
  const frame = composeDistanceScene(canonical, { frameWidth, frameHeight, targetWidthPx });
  const [detection] = detectClassicalTargets(frame, { minimumConfidence: 0.2 });
  if (detection === undefined) {
    return {
      targetWidthPx,
      detected: false,
      landmarksFound: 0,
      meanLandmarkErrorPx: undefined,
      decoded: false
    };
  }

  const scale = targetWidthPx / canonical.width;
  const offsetX = frameWidth / 2 - targetWidthPx / 2;
  const offsetY = frameHeight / 2 - targetWidthPx / 2;
  const errors = detection.landmarks.map((landmark) => {
    const expected = requiredLandmark(landmark.index);
    const expectedX = offsetX + expected.center.x * scale;
    const expectedY = offsetY + expected.center.y * scale;
    return Math.hypot(landmark.point.x - expectedX, landmark.point.y - expectedY);
  });
  const meanLandmarkErrorPx =
    errors.length > 0 ? errors.reduce((sum, error) => sum + error, 0) / errors.length : undefined;

  const sourcePoints = detection.landmarks.map((landmark) => landmark.point);
  const canonicalPoints = detection.landmarks.map(
    (landmark) => requiredLandmark(landmark.index).center
  );
  const rectified = rectifyFromCorrespondences(frame, sourcePoints, canonicalPoints, {
    width: 800,
    height: 800
  });
  const result = decodeRectifiedTarget(rectified.image);
  const decoded =
    result.decode.ok && result.decode.payload.identifier === target.payload.identifier;

  return {
    targetWidthPx,
    detected: true,
    landmarksFound: detection.landmarks.length,
    meanLandmarkErrorPx,
    decoded
  };
}

function requiredLandmark(index: 0 | 1 | 2 | 3 | 4 | 5): LandmarkDefinition {
  const landmark = LANDMARKS[index];
  if (landmark === undefined) throw new RangeError(`Unknown landmark index ${index}`);
  return landmark;
}
