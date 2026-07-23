import type { Homography, Point2D } from "@octarget/geometry";

export type ImageFormat = "gray8" | "rgb8" | "rgba8";

export interface ImageFrame {
  readonly width: number;
  readonly height: number;
  readonly format: ImageFormat;
  readonly data: Uint8Array | Uint8ClampedArray;
  readonly rowStride?: number;
  readonly timestamp?: number;
}

export interface WarpOptions {
  readonly width: number;
  readonly height: number;
  readonly background?: number;
}

export interface RectificationOptions {
  readonly width?: number;
  readonly height?: number;
  readonly background?: number;
}

export interface RectificationResult {
  readonly image: ImageFrame;
  readonly sourceToRectified: Homography;
  readonly rectifiedToSource: Homography;
  readonly sourceCorners: readonly [Point2D, Point2D, Point2D, Point2D];
}

export interface CorrespondenceRectificationResult {
  readonly image: ImageFrame;
  readonly sourceToRectified: Homography;
  readonly rectifiedToSource: Homography;
  readonly sourcePoints: readonly Point2D[];
  readonly canonicalPoints: readonly Point2D[];
}
