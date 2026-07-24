import { LANDMARKS, type EncodedTarget, type LandmarkDefinition } from "@octarget/core";
import { decodeRectifiedTarget } from "@octarget/decoder";
import { detectClassicalTargets } from "@octarget/detector";
import { rectifyFromCorrespondences } from "@octarget/vision";
import type { CanonicalTargetRaster } from "./canonical-raster.js";
import { composeScene, projectCanonicalPoint, type SceneOptions } from "./scene.js";

export interface PipelineResult {
  readonly detected: boolean;
  readonly landmarksFound: number;
  readonly meanLandmarkErrorPx: number | undefined;
  readonly decoded: boolean;
}

/**
 * Composes a synthetic scene for the given pose and runs it through the real
 * detect -> rectify -> decode pipeline, exactly as `apps/webcam-lab` does
 * with a live camera frame. Shared by every sweep dimension (distance,
 * shear, roll, off-center) so they all measure against the same pipeline.
 */
export function evaluateScene(
  target: EncodedTarget,
  canonical: CanonicalTargetRaster,
  sceneOptions: SceneOptions
): PipelineResult {
  const frame = composeScene(canonical, sceneOptions);
  const [detection] = detectClassicalTargets(frame, { minimumConfidence: 0.2 });
  if (detection === undefined) {
    return { detected: false, landmarksFound: 0, meanLandmarkErrorPx: undefined, decoded: false };
  }

  const errors = detection.landmarks.map((landmark) => {
    const expected = projectCanonicalPoint(
      canonical,
      sceneOptions,
      requiredLandmark(landmark.index).center
    );
    return Math.hypot(landmark.point.x - expected.x, landmark.point.y - expected.y);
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
    detected: true,
    landmarksFound: detection.landmarks.length,
    meanLandmarkErrorPx,
    decoded
  };
}

export function requiredLandmark(index: 0 | 1 | 2 | 3 | 4 | 5): LandmarkDefinition {
  const landmark = LANDMARKS[index];
  if (landmark === undefined) throw new RangeError(`Unknown landmark index ${index}`);
  return landmark;
}
