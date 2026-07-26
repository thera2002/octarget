import { estimateHomography, projectPoint, type Point2D } from "@octarget/geometry";

/** Selects either the historical fixed raster or one matched to the source footprint. */
export type RectificationSizeStrategy = "fixed800" | "adaptive";

/**
 * Selects the canonical raster size used to rectify a target.
 *
 * The adaptive policy avoids upsampling a small camera target to the historical
 * 800px raster, while retaining a bounded, decoder-friendly output size.
 */
export function selectRectificationSize(
  strategy: RectificationSizeStrategy,
  sourcePoints: readonly Point2D[],
  canonicalPoints: readonly Point2D[],
  canonicalSize = 1000
): number {
  if (strategy === "fixed800") return 800;
  const estimatedTargetWidth = estimateTargetWidthInSourcePixels(
    sourcePoints,
    canonicalPoints,
    canonicalSize
  );
  const raw = Math.round(estimatedTargetWidth * 1.2);
  const clamped = Math.max(128, Math.min(512, raw));
  return Math.round(clamped / 32) * 32;
}

function estimateTargetWidthInSourcePixels(
  sourcePoints: readonly Point2D[],
  canonicalPoints: readonly Point2D[],
  canonicalSize: number
): number {
  if (sourcePoints.length < 4 || sourcePoints.length !== canonicalPoints.length) {
    throw new RangeError(
      "Rectification size selection requires matching sets of at least four points"
    );
  }
  if (!Number.isFinite(canonicalSize) || canonicalSize <= 0) {
    throw new RangeError("canonicalSize must be greater than zero");
  }
  const canonicalToSource = estimateHomography(
    canonicalPoints.map((canonicalPoint, index) => ({
      source: canonicalPoint,
      destination: requiredAt(sourcePoints, index)
    }))
  );
  const maximum = canonicalSize - 1;
  const corners = [
    projectPoint(canonicalToSource, { x: 0, y: 0 }),
    projectPoint(canonicalToSource, { x: maximum, y: 0 }),
    projectPoint(canonicalToSource, { x: maximum, y: maximum }),
    projectPoint(canonicalToSource, { x: 0, y: maximum })
  ];
  const width =
    (distance(requiredAt(corners, 0), requiredAt(corners, 1)) +
      distance(requiredAt(corners, 3), requiredAt(corners, 2))) /
    2;
  const height =
    (distance(requiredAt(corners, 0), requiredAt(corners, 3)) +
      distance(requiredAt(corners, 1), requiredAt(corners, 2))) /
    2;
  const minimumDimension = Math.min(width, height);
  return Number.isFinite(minimumDimension) && minimumDimension > 0 ? minimumDimension : 256;
}

function distance(left: Point2D, right: Point2D): number {
  return Math.hypot(left.x - right.x, left.y - right.y);
}

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing value at index ${index}`);
  return value;
}
