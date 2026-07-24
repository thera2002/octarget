import type { LandmarkShape } from "@octarget/core";
import type { Homography, Point2D } from "@octarget/geometry";
import type { ImageFrame } from "@octarget/vision";

/** A semantic landmark found in source-image coordinates. */
export interface LandmarkObservation {
  readonly index: 0 | 1 | 2 | 3 | 4 | 5;
  readonly shape: LandmarkShape;
  readonly point: Point2D;
  readonly confidence: number;
  readonly scale: number;
}

/** A geometrically verified OCTarget constellation candidate. */
export interface ClassicalDetection {
  readonly landmarks: readonly LandmarkObservation[];
  readonly confidence: number;
  readonly sourceToCanonical: Homography;
  readonly meanReprojectionError: number;
  /** Independent visual checks performed after geometric fitting. */
  readonly verification: {
    readonly landmarkEvidence: number;
    /** Diagnostic only; omitted when the projected target is too small for inspection. */
    readonly payloadEvidence?: number;
  };
  readonly threshold: number;
  readonly analysisScale: number;
}

/** Tuning options for the deterministic detector. */
export interface ClassicalDetectorOptions {
  /** Longest side used for analysis. The original frame is never mutated. */
  readonly maximumAnalysisDimension?: number;
  /** Minimum connected-component area at analysis scale, in pixels. */
  readonly minimumComponentArea?: number;
  /** Minimum accepted constellation confidence in the [0, 1] interval. */
  readonly minimumConfidence?: number;
}

/** Detects target constellations in a frame without camera or DOM dependencies. */
export interface ClassicalDetector {
  detect(frame: ImageFrame): readonly ClassicalDetection[];
}
