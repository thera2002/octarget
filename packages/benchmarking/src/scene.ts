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

export interface SceneOcclusion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly value?: number;
}

/**
 * Post-capture effects applied to the projected camera frame. All values use
 * camera-frame pixels or gray levels and are deterministic for a given seed.
 */
export interface SceneDegradationOptions {
  /** Length of a linear motion-blur kernel in pixels. */
  readonly motionBlurPx?: number;
  /** Counter-clockwise angle of the motion-blur kernel in degrees. */
  readonly motionBlurAngleDegrees?: number;
  /** Radius of an isotropic defocus box blur in pixels. */
  readonly defocusRadius?: number;
  /** Standard deviation of additive Gaussian sensor noise in gray levels. */
  readonly noiseSigma?: number;
  /** Peak-to-peak horizontal illumination change in gray levels. */
  readonly illuminationGradientX?: number;
  /** Peak-to-peak vertical illumination change in gray levels. */
  readonly illuminationGradientY?: number;
  /** Radius of a dark-ink expansion filter in pixels, approximating print dot gain. */
  readonly dotGainRadius?: number;
  /** Opaque foreground regions in camera-frame coordinates. */
  readonly occlusions?: readonly SceneOcclusion[];
  /** Seed for deterministic sensor noise. Defaults to 1 when effects are active. */
  readonly seed?: number;
}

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
  /** Optical and capture effects applied after perspective projection. */
  readonly degradation?: SceneDegradationOptions;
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
  const projected = warpPerspective(
    { width: canonical.width, height: canonical.height, format: "gray8", data: canonical.data },
    homography,
    {
      width: options.frameWidth,
      height: options.frameHeight,
      background: options.background ?? 245
    }
  );
  return options.degradation === undefined
    ? projected
    : applySceneDegradations(projected, options.degradation);
}

/** Applies deterministic optical and capture effects to a projected grayscale camera frame. */
export function applySceneDegradations(
  frame: ImageFrame,
  options: SceneDegradationOptions
): ImageFrame {
  if (frame.format !== "gray8") throw new RangeError("Scene degradations require a gray8 frame");
  validateDegradationOptions(options);
  let data = new Uint8Array(frame.data);
  const dotGainRadius = options.dotGainRadius ?? 0;
  if (dotGainRadius > 0) data = minimumFilter(data, frame.width, frame.height, dotGainRadius);
  const defocusRadius = options.defocusRadius ?? 0;
  if (defocusRadius > 0) data = boxBlur(data, frame.width, frame.height, defocusRadius);
  const motionBlurPx = options.motionBlurPx ?? 0;
  if (motionBlurPx > 0) {
    data = motionBlur(
      data,
      frame.width,
      frame.height,
      motionBlurPx,
      options.motionBlurAngleDegrees ?? 0
    );
  }
  applyIlluminationAndNoise(data, frame.width, frame.height, options);
  for (const occlusion of options.occlusions ?? []) applyOcclusion(data, frame.width, frame.height, occlusion);
  const output = new Uint8Array(data.length);
  output.set(data);
  return { ...frame, data: output };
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
  if (options.degradation !== undefined) validateDegradationOptions(options.degradation);
}

function validateDegradationOptions(options: SceneDegradationOptions): void {
  for (const [name, value] of [
    ["motionBlurPx", options.motionBlurPx],
    ["defocusRadius", options.defocusRadius],
    ["noiseSigma", options.noiseSigma],
    ["dotGainRadius", options.dotGainRadius]
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new RangeError(`${name} must be a finite non-negative number`);
    }
  }
  for (const [name, value] of [
    ["illuminationGradientX", options.illuminationGradientX],
    ["illuminationGradientY", options.illuminationGradientY],
    ["motionBlurAngleDegrees", options.motionBlurAngleDegrees]
  ] as const) {
    if (value !== undefined && !Number.isFinite(value)) {
      throw new RangeError(`${name} must be finite`);
    }
  }
  if (options.seed !== undefined && (!Number.isInteger(options.seed) || options.seed < 0)) {
    throw new RangeError("seed must be a non-negative integer");
  }
  for (const occlusion of options.occlusions ?? []) {
    if (
      !Number.isFinite(occlusion.x) ||
      !Number.isFinite(occlusion.y) ||
      !Number.isFinite(occlusion.width) ||
      !Number.isFinite(occlusion.height) ||
      occlusion.width < 0 ||
      occlusion.height < 0 ||
      (occlusion.value !== undefined &&
        (!Number.isInteger(occlusion.value) || occlusion.value < 0 || occlusion.value > 255))
    ) {
      throw new RangeError("Invalid scene occlusion");
    }
  }
}

function minimumFilter(
  data: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(data.length);
  const integerRadius = Math.ceil(radius);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let minimum = 255;
      for (let offsetY = -integerRadius; offsetY <= integerRadius; offsetY += 1) {
        const sampleY = clamp(Math.round(y + offsetY), 0, height - 1);
        for (let offsetX = -integerRadius; offsetX <= integerRadius; offsetX += 1) {
          const sampleX = clamp(Math.round(x + offsetX), 0, width - 1);
          minimum = Math.min(minimum, data[sampleY * width + sampleX] ?? 255);
        }
      }
      output[y * width + x] = minimum;
    }
  }
  return output;
}

function boxBlur(
  data: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(data.length);
  const integerRadius = Math.ceil(radius);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let total = 0;
      let count = 0;
      for (let offsetY = -integerRadius; offsetY <= integerRadius; offsetY += 1) {
        const sampleY = clamp(Math.round(y + offsetY), 0, height - 1);
        for (let offsetX = -integerRadius; offsetX <= integerRadius; offsetX += 1) {
          const sampleX = clamp(Math.round(x + offsetX), 0, width - 1);
          total += data[sampleY * width + sampleX] ?? 255;
          count += 1;
        }
      }
      output[y * width + x] = Math.round(total / count);
    }
  }
  return output;
}

function motionBlur(
  data: Uint8Array,
  width: number,
  height: number,
  length: number,
  angleDegrees: number
): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(data.length);
  const radians = toRadians(angleDegrees);
  const offsetX = Math.cos(radians) * length * 0.5;
  const offsetY = Math.sin(radians) * length * 0.5;
  const samples = Math.max(2, Math.ceil(length) + 1);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let total = 0;
      for (let index = 0; index < samples; index += 1) {
        const fraction = index / (samples - 1) - 0.5;
        total += sampleBilinear(data, width, height, x + fraction * 2 * offsetX, y + fraction * 2 * offsetY);
      }
      output[y * width + x] = Math.round(total / samples);
    }
  }
  return output;
}

function applyIlluminationAndNoise(
  data: Uint8Array,
  width: number,
  height: number,
  options: SceneDegradationOptions
): void {
  const gradientX = options.illuminationGradientX ?? 0;
  const gradientY = options.illuminationGradientY ?? 0;
  const noiseSigma = options.noiseSigma ?? 0;
  const random = createRandom(options.seed ?? 1);
  for (let y = 0; y < height; y += 1) {
    const normalizedY = height <= 1 ? 0 : y / (height - 1) - 0.5;
    for (let x = 0; x < width; x += 1) {
      const normalizedX = width <= 1 ? 0 : x / (width - 1) - 0.5;
      const noise = noiseSigma === 0 ? 0 : gaussian(random) * noiseSigma;
      const index = y * width + x;
      data[index] = Math.round(clamp((data[index] ?? 0) + normalizedX * gradientX + normalizedY * gradientY + noise, 0, 255));
    }
  }
}

function applyOcclusion(
  data: Uint8Array,
  width: number,
  height: number,
  occlusion: SceneOcclusion
): void {
  const x0 = clamp(Math.floor(occlusion.x), 0, width);
  const y0 = clamp(Math.floor(occlusion.y), 0, height);
  const x1 = clamp(Math.ceil(occlusion.x + occlusion.width), 0, width);
  const y1 = clamp(Math.ceil(occlusion.y + occlusion.height), 0, height);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) data[y * width + x] = occlusion.value ?? 128;
  }
}

function sampleBilinear(
  data: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number
): number {
  const x0 = clamp(Math.floor(x), 0, width - 1);
  const y0 = clamp(Math.floor(y), 0, height - 1);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fractionX = x - Math.floor(x);
  const fractionY = y - Math.floor(y);
  const topLeft = data[y0 * width + x0] ?? 255;
  const topRight = data[y0 * width + x1] ?? 255;
  const bottomLeft = data[y1 * width + x0] ?? 255;
  const bottomRight = data[y1 * width + x1] ?? 255;
  const top = topLeft + (topRight - topLeft) * fractionX;
  const bottom = bottomLeft + (bottomRight - bottomLeft) * fractionX;
  return top + (bottom - top) * fractionY;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}

function gaussian(random: () => number): number {
  const first = Math.max(random(), Number.MIN_VALUE);
  const second = random();
  return Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
