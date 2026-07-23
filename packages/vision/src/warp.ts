import {
  estimateHomography,
  invertHomography,
  isConvexQuadrilateral,
  projectPoint,
  type Homography,
  type Point2D
} from "@octarget/geometry";
import type {
  ImageFrame,
  ImageFormat,
  CorrespondenceRectificationResult,
  RectificationOptions,
  RectificationResult,
  WarpOptions
} from "./types.js";

const CHANNELS: Readonly<Record<ImageFormat, number>> = {
  gray8: 1,
  rgb8: 3,
  rgba8: 4
};

/**
 * Warps a source raster through a source-to-destination homography using inverse
 * mapping and bilinear interpolation.
 */
export function warpPerspective(
  source: ImageFrame,
  sourceToDestination: Homography,
  options: WarpOptions
): ImageFrame {
  validateFrame(source);
  validateOutput(options);
  const channels = CHANNELS[source.format];
  const background = options.background ?? 255;
  if (!Number.isInteger(background) || background < 0 || background > 255) {
    throw new RangeError("background must be an 8-bit integer");
  }
  const destinationToSource = invertHomography(sourceToDestination);
  const output = new Uint8Array(options.width * options.height * channels);
  if (background !== 0) output.fill(background);
  if (source.format === "rgba8") {
    for (let index = 3; index < output.length; index += 4) output[index] = 255;
  }
  const sourceStride = source.rowStride ?? source.width * channels;

  for (let y = 0; y < options.height; y += 1) {
    for (let x = 0; x < options.width; x += 1) {
      const point = projectPoint(destinationToSource, { x, y });
      if (point.x < 0 || point.y < 0 || point.x > source.width - 1 || point.y > source.height - 1) {
        continue;
      }
      const x0 = Math.floor(point.x);
      const y0 = Math.floor(point.y);
      const x1 = Math.min(source.width - 1, x0 + 1);
      const y1 = Math.min(source.height - 1, y0 + 1);
      const fractionX = point.x - x0;
      const fractionY = point.y - y0;
      const target = (y * options.width + x) * channels;
      for (let channel = 0; channel < channels; channel += 1) {
        const topLeft = source.data[y0 * sourceStride + x0 * channels + channel] ?? 0;
        const topRight = source.data[y0 * sourceStride + x1 * channels + channel] ?? 0;
        const bottomLeft = source.data[y1 * sourceStride + x0 * channels + channel] ?? 0;
        const bottomRight = source.data[y1 * sourceStride + x1 * channels + channel] ?? 0;
        const top = topLeft + (topRight - topLeft) * fractionX;
        const bottom = bottomLeft + (bottomRight - bottomLeft) * fractionX;
        output[target + channel] = Math.round(top + (bottom - top) * fractionY);
      }
    }
  }
  return {
    width: options.width,
    height: options.height,
    format: source.format,
    data: output,
    ...(source.timestamp === undefined ? {} : { timestamp: source.timestamp })
  };
}

/**
 * Rectifies four ordered source corners (top-left, top-right, bottom-right,
 * bottom-left) into a packed rectangular raster.
 */
export function rectifyPerspective(
  source: ImageFrame,
  sourceCorners: readonly [Point2D, Point2D, Point2D, Point2D],
  options: RectificationOptions = {}
): RectificationResult {
  if (!isConvexQuadrilateral(sourceCorners)) {
    throw new RangeError("Source corners must form an ordered convex quadrilateral");
  }
  const width = options.width ?? 800;
  const height = options.height ?? width;
  validateOutput({ width, height });
  const destinationCorners: readonly [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: width - 1, y: height - 1 },
    { x: 0, y: height - 1 }
  ];
  const sourceToRectified = estimateHomography(
    sourceCorners.map((sourcePoint, index) => ({
      source: sourcePoint,
      destination: requiredAt(destinationCorners, index)
    }))
  );
  return {
    image: warpPerspective(source, sourceToRectified, {
      width,
      height,
      ...(options.background === undefined ? {} : { background: options.background })
    }),
    sourceToRectified,
    rectifiedToSource: invertHomography(sourceToRectified),
    sourceCorners
  };
}

/**
 * Rectifies four or more observed semantic points using their canonical target
 * coordinates. This is suitable for manual or detector-produced landmarks.
 */
export function rectifyFromCorrespondences(
  source: ImageFrame,
  sourcePoints: readonly Point2D[],
  canonicalPoints: readonly Point2D[],
  options: RectificationOptions & { readonly canonicalSize?: number } = {}
): CorrespondenceRectificationResult {
  if (sourcePoints.length < 4 || sourcePoints.length !== canonicalPoints.length) {
    throw new RangeError("Rectification requires matching sets of at least four points");
  }
  const width = options.width ?? 800;
  const height = options.height ?? width;
  const canonicalSize = options.canonicalSize ?? 1000;
  validateOutput({ width, height });
  if (!Number.isFinite(canonicalSize) || canonicalSize <= 0) {
    throw new RangeError("canonicalSize must be greater than zero");
  }
  const destinationPoints = canonicalPoints.map((point) => ({
    x: (point.x / canonicalSize) * (width - 1),
    y: (point.y / canonicalSize) * (height - 1)
  }));
  const sourceToRectified = estimateHomography(
    sourcePoints.map((sourcePoint, index) => ({
      source: sourcePoint,
      destination: requiredAt(destinationPoints, index)
    }))
  );
  return {
    image: warpPerspective(source, sourceToRectified, {
      width,
      height,
      ...(options.background === undefined ? {} : { background: options.background })
    }),
    sourceToRectified,
    rectifiedToSource: invertHomography(sourceToRectified),
    sourcePoints: [...sourcePoints],
    canonicalPoints: [...canonicalPoints]
  };
}

function validateFrame(frame: ImageFrame): void {
  const channels = CHANNELS[frame.format];
  const packed = frame.width * channels;
  const stride = frame.rowStride ?? packed;
  if (
    !Number.isInteger(frame.width) ||
    !Number.isInteger(frame.height) ||
    frame.width < 2 ||
    frame.height < 2 ||
    !Number.isInteger(stride) ||
    stride < packed
  ) {
    throw new RangeError("Invalid image dimensions or row stride");
  }
  const required = (frame.height - 1) * stride + packed;
  if (frame.data.length < required) {
    throw new RangeError(`Image buffer needs ${required} bytes, received ${frame.data.length}`);
  }
}

function validateOutput(options: Pick<WarpOptions, "width" | "height">): void {
  if (
    !Number.isInteger(options.width) ||
    !Number.isInteger(options.height) ||
    options.width < 2 ||
    options.height < 2 ||
    options.width * options.height > 16_777_216
  ) {
    throw new RangeError("Output dimensions must contain 2–16,777,216 pixels");
  }
}

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing value at index ${index}`);
  return value;
}
