import { estimateHomography, type Point2D } from "@octarget/geometry";
import { warpPerspective, type ImageFrame } from "@octarget/vision";
import type { CanonicalTargetRaster } from "./canonical-raster.js";

export interface SceneOptions {
  readonly frameWidth: number;
  readonly frameHeight: number;
  /** Apparent width, in frame pixels, of the whole printed target — smaller simulates greater distance. */
  readonly targetWidthPx: number;
  readonly centerX?: number;
  readonly centerY?: number;
  readonly background?: number;
}

/**
 * Composites a canonical target raster into a larger synthetic camera frame,
 * fronto-parallel and axis-aligned, at a given apparent size and position.
 *
 * This only varies scale (distance) and translation (framing). It is
 * deliberately factored through a general four-point homography so later
 * robustness dimensions (shear, roll, off-axis tilt) can reuse it by
 * supplying different destination corners.
 */
export function composeDistanceScene(
  canonical: CanonicalTargetRaster,
  options: SceneOptions
): ImageFrame {
  const { frameWidth, frameHeight, targetWidthPx } = options;
  if (!Number.isFinite(targetWidthPx) || targetWidthPx <= 0) {
    throw new RangeError("targetWidthPx must be greater than zero");
  }
  const centerX = options.centerX ?? frameWidth / 2;
  const centerY = options.centerY ?? frameHeight / 2;
  const half = targetWidthPx / 2;
  const topLeft: Point2D = { x: 0, y: 0 };
  const topRight: Point2D = { x: canonical.width - 1, y: 0 };
  const bottomRight: Point2D = { x: canonical.width - 1, y: canonical.height - 1 };
  const bottomLeft: Point2D = { x: 0, y: canonical.height - 1 };
  const homography = estimateHomography([
    { source: topLeft, destination: { x: centerX - half, y: centerY - half } },
    { source: topRight, destination: { x: centerX + half, y: centerY - half } },
    { source: bottomRight, destination: { x: centerX + half, y: centerY + half } },
    { source: bottomLeft, destination: { x: centerX - half, y: centerY + half } }
  ]);
  return warpPerspective(
    { width: canonical.width, height: canonical.height, format: "gray8", data: canonical.data },
    homography,
    { width: frameWidth, height: frameHeight, background: options.background ?? 245 }
  );
}
