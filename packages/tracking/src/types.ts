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
  readonly detectionConfidence?: number;
  readonly targetWidthPixels?: number;
  readonly samples?: readonly SampledSymbol[];
}

export interface ScanSessionOptions {
  /** Minimum target width before payload samples are admitted. Default: 500. */
  readonly minimumTargetWidthPixels?: number;
  /** Independent sample frames required before a result is emitted. Default: 3. */
  readonly minimumEvidenceFrames?: number;
  /** Missing detections before a session is considered lost. Default: 5. */
  readonly maximumMissedFrames?: number;
  /** Minimum detector confidence for an observation. Default: 0.42. */
  readonly minimumDetectionConfidence?: number;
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
