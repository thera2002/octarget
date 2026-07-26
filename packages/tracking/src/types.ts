import type { DecodeResult, SampledSymbol, TargetPayload } from "@octarget/core";

export type ScanPhase = "searching" | "approach" | "confirming" | "identified" | "lost";

export type ScanEvent =
  | {
      readonly type: "approach";
      readonly targetWidthPixels: number;
      readonly reason: "undersampled" | "unconfirmed";
    }
  | {
      readonly type: "identified";
      readonly payload: TargetPayload;
      readonly evidenceFrames: number;
    };

/** One frame observed by a platform-specific camera adapter. */
export interface ScanObservation {
  /** Confidence assigned by the constellation detector, in the range [0, 1]. */
  readonly detectionConfidence?: number;
  /** Estimated smaller projected target dimension in source pixels. */
  readonly targetWidthPixels?: number;
  /** Soft payload-cell observations from the rectified frame. */
  readonly samples?: readonly SampledSymbol[];
  /** Mean confidence of the payload-cell classifier, in the range [0, 1]. */
  readonly meanSampleConfidence?: number;
  /** Contrast measured around the expected payload-cell outlines. */
  readonly outlineContrast?: number;
}

export interface ScanSessionOptions {
  /** Minimum target width before v3 large-cell samples are admitted. Default: 110. */
  readonly minimumTargetWidthPixels?: number;
  /** Maximum independent sample frames fused before a result is emitted. Default: 3. */
  readonly minimumEvidenceFrames?: number;
  /** Missing detections before a session is considered lost. Default: 5. */
  readonly maximumMissedFrames?: number;
  /** Minimum detector confidence for an observation. Default: 0.42. */
  readonly minimumDetectionConfidence?: number;
  /** Detector confidence required to accept a single high-quality frame. Default: 0.80. */
  readonly immediateDetectionConfidence?: number;
  /** Mean cell confidence required to accept a single high-quality frame. Default: 0.90. */
  readonly immediateMeanSampleConfidence?: number;
  /** Minimum payload outline contrast required to accept a single high-quality frame. Default: 0.35. */
  readonly immediateOutlineContrast?: number;
}

export interface ScanUpdate {
  readonly phase: ScanPhase;
  readonly event?: ScanEvent;
  readonly evidenceFrames: number;
  readonly missedFrames: number;
  readonly targetWidthPixels?: number;
  readonly decode?: DecodeResult;
}

export interface ScanSession {
  observe(observation: ScanObservation): ScanUpdate;
  reset(): ScanUpdate;
}

/** A detector observation used for low-latency camera guidance. */
export interface GuidanceObservation {
  /** Target centre as a fraction of the camera width, in [0, 1]. */
  readonly centerX: number;
  /** Target centre as a fraction of the camera height, in [0, 1]. */
  readonly centerY: number;
  /** Approximate target footprint in source pixels. */
  readonly targetWidthPixels: number;
  /** Target footprint as a fraction of the camera width, in (0, 1]. */
  readonly targetWidthFraction: number;
  /** Detector confidence in the range [0, 1]. */
  readonly detectionConfidence: number;
}

export type GuidanceDirection = "left" | "center" | "right";
export type GuidancePhase = "searching" | "guiding" | "lost";

export type GuidanceEvent =
  | { readonly type: "target-acquired"; readonly trackId: number }
  | { readonly type: "target-lost"; readonly trackId: number };

export interface GuidanceUpdate {
  readonly phase: GuidancePhase;
  readonly trackId: number;
  readonly direction?: GuidanceDirection;
  readonly targetWidthPixels?: number;
  readonly detectionConfidence?: number;
  readonly event?: GuidanceEvent;
}

export interface GuidanceSessionOptions {
  /** Consecutive missing detections before a track is lost. Default: 3. */
  readonly maximumMissedFrames?: number;
  /** Maximum centre displacement as a multiple of target width before a new track starts. Default: 1.5. */
  readonly associationDistanceScale?: number;
}

export interface GuidanceSession {
  observe(observation: GuidanceObservation | undefined): GuidanceUpdate;
  reset(): GuidanceUpdate;
}
