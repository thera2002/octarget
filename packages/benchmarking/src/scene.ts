import { estimateHomography, type Point2D } from "@octarget/geometry";
import { warpPerspective, type ImageFrame } from "@octarget/vision";
import type { CanonicalTargetRaster } from "./canonical-raster.js";

/**
 * A fixed reference distance (arbitrary units) between the virtual camera and
 * the target plane at zero tilt. Only the ratio of focal length to distance
 * matters for a synthetic pinhole projection, so this constant just anchors
 * that ratio; it has no effect on the resulting image by itself.
 */
const POSE_REFERENCE_DISTANCE = 1000;
const MAX_TILT_DEGREES = 85;

export interface SceneOptions {
  readonly frameWidth: number;
  readonly frameHeight: number;
  /** Apparent width, in frame pixels, of the whole printed target at zero tilt — smaller simulates greater distance. */
  readonly targetWidthPx: number;
  /** Horizontal center of the target in the frame. Defaults to the frame center; move it to simulate off-center framing. */
  readonly centerX?: number;
  /** Vertical center of the target in the frame. Defaults to the frame center. */
  readonly centerY?: number;
  /** In-plane camera rotation, in degrees. */
  readonly rollDegrees?: number;
  /** Out-of-plane tilt around the target's horizontal axis, in degrees — camera pitched up or down. */
  readonly tiltXDegrees?: number;
  /** Out-of-plane tilt around the target's vertical axis, in degrees — camera panned to one side ("shear"/keystone). */
  readonly tiltYDegrees?: number;
  readonly background?: number;
}

/**
 * Composites a canonical target raster into a larger synthetic camera frame
 * under a simulated camera pose: distance (`targetWidthPx`), off-center
 * framing (`centerX`/`centerY`), in-plane rotation (`rollDegrees`), and
 * out-of-plane tilt (`tiltXDegrees`/`tiltYDegrees`, which produces the
 * trapezoidal "keystone" distortion of a camera that isn't held
 * fronto-parallel to the target).
 *
 * The target is modelled as a flat unit square viewed by a pinhole camera, so
 * every dimension is expressed through one perspective projection rather than
 * a handful of unrelated 2D transforms — combinations (e.g. distance + tilt +
 * off-center at once) fall out for free.
 */
export function composeScene(canonical: CanonicalTargetRaster, options: SceneOptions): ImageFrame {
  validateSceneOptions(options);
  const corners: readonly Point2D[] = [
    { x: 0, y: 0 },
    { x: canonical.width - 1, y: 0 },
    { x: canonical.width - 1, y: canonical.height - 1 },
    { x: 0, y: canonical.height - 1 }
  ];
  const homography = estimateHomography(
    corners.map((corner) => ({
      source: corner,
      destination: projectCanonicalPoint(canonical, options, corner)
    }))
  );
  return warpPerspective(
    { width: canonical.width, height: canonical.height, format: "gray8", data: canonical.data },
    homography,
    {
      width: options.frameWidth,
      height: options.frameHeight,
      background: options.background ?? 245
    }
  );
}

/**
 * Projects a point given in canonical raster pixel coordinates (as used by
 * `@octarget/core`'s `LANDMARKS`/`createPayloadCellLayout`) through the same
 * camera pose `composeScene` uses, returning where that point lands in frame
 * pixel coordinates. Used to compute ground-truth landmark positions when
 * scoring detector output against a known synthetic pose.
 */
export function projectCanonicalPoint(
  canonical: CanonicalTargetRaster,
  options: SceneOptions,
  point: Point2D
): Point2D {
  const local = toLocalUnitSquare(canonical, point);
  const centerX = options.centerX ?? options.frameWidth / 2;
  const centerY = options.centerY ?? options.frameHeight / 2;
  const focalLength = options.targetWidthPx * (POSE_REFERENCE_DISTANCE / 2);
  const projected = projectPose(
    local,
    toRadians(options.tiltXDegrees ?? 0),
    toRadians(options.tiltYDegrees ?? 0),
    toRadians(options.rollDegrees ?? 0),
    focalLength,
    POSE_REFERENCE_DISTANCE
  );
  return { x: centerX + projected.x, y: centerY + projected.y };
}

function toLocalUnitSquare(canonical: CanonicalTargetRaster, point: Point2D): Point2D {
  const halfWidth = (canonical.width - 1) / 2;
  const halfHeight = (canonical.height - 1) / 2;
  return { x: (point.x - halfWidth) / halfWidth, y: (point.y - halfHeight) / halfHeight };
}

/**
 * Rotates a point on the target plane (out-of-plane tilt around X then Y,
 * in-plane roll around Z) and perspective-projects it through a pinhole
 * camera placed `distance` units away along Z.
 */
function projectPose(
  local: Point2D,
  tiltX: number,
  tiltY: number,
  roll: number,
  focalLength: number,
  distance: number
): Point2D {
  let x = local.x;
  let y = local.y;
  let z = 0;

  const cosTiltX = Math.cos(tiltX);
  const sinTiltX = Math.sin(tiltX);
  [y, z] = [y * cosTiltX - z * sinTiltX, y * sinTiltX + z * cosTiltX];

  const cosTiltY = Math.cos(tiltY);
  const sinTiltY = Math.sin(tiltY);
  [x, z] = [x * cosTiltY + z * sinTiltY, -x * sinTiltY + z * cosTiltY];

  const cosRoll = Math.cos(roll);
  const sinRoll = Math.sin(roll);
  [x, y] = [x * cosRoll - y * sinRoll, x * sinRoll + y * cosRoll];

  const projectedZ = z + distance;
  return { x: (focalLength * x) / projectedZ, y: (focalLength * y) / projectedZ };
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function validateSceneOptions(options: SceneOptions): void {
  if (!Number.isFinite(options.targetWidthPx) || options.targetWidthPx <= 0) {
    throw new RangeError("targetWidthPx must be greater than zero");
  }
  for (const [name, value] of [
    ["tiltXDegrees", options.tiltXDegrees],
    ["tiltYDegrees", options.tiltYDegrees]
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || Math.abs(value) >= MAX_TILT_DEGREES)) {
      throw new RangeError(
        `${name} must be finite and within (-${MAX_TILT_DEGREES}, ${MAX_TILT_DEGREES})`
      );
    }
  }
  if (options.rollDegrees !== undefined && !Number.isFinite(options.rollDegrees)) {
    throw new RangeError("rollDegrees must be finite");
  }
}
