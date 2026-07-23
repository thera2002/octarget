import type { DecodeResult, Polarity, SampledSymbol } from "@octarget/core";

export type RasterFormat = "gray8" | "rgb8" | "rgba8";

/** Platform-neutral image buffer for an already rectified target. */
export interface RectifiedImage {
  readonly width: number;
  readonly height: number;
  readonly format: RasterFormat;
  readonly data: Uint8Array | Uint8ClampedArray;
  /** Bytes between adjacent rows; tightly packed when omitted. */
  readonly rowStride?: number;
}

/** Owned, tightly packed grayscale image. */
export interface GrayImage {
  readonly width: number;
  readonly height: number;
  readonly format: "gray8";
  readonly data: Uint8Array;
}

export interface NormalizationOptions {
  /** Local illumination window in canonical target units. Default: 64. */
  readonly localWindow?: number;
  /** Percentile used for black-point stretching. Default: 0.02. */
  readonly blackPercentile?: number;
  /** Percentile used for white-point stretching. Default: 0.98. */
  readonly whitePercentile?: number;
  readonly polarity?: Polarity;
}

export interface SamplingOptions extends NormalizationOptions {
  /** Number of canonical cells to sample. Default: v0 maximum capacity. */
  readonly symbolCount?: number;
  /** Disable illumination normalization for already normalized input. */
  readonly normalize?: boolean;
  /** Radius of the center sample relative to each cell size. Default: 0.42. */
  readonly centerRadiusScale?: number;
  /** Inner background radius relative to each cell size. Default: 1.45. */
  readonly backgroundInnerScale?: number;
  /** Outer background radius relative to each cell size. Default: 2.15. */
  readonly backgroundOuterScale?: number;
  /**
   * Largest translation, in output pixels, considered when aligning the known
   * cell outlines after perspective rectification. Default: 8.
   */
  readonly alignmentSearchRadius?: number;
}

export interface SamplingDiagnostics {
  readonly globalBlackPoint: number;
  readonly globalWhitePoint: number;
  readonly globalContrast: number;
  readonly meanConfidence: number;
  readonly lowConfidenceSymbols: number;
  /** Similarity correction applied to canonical cells after rectification. */
  readonly payloadAlignment: {
    readonly x: number;
    readonly y: number;
    readonly scale: number;
  };
  /** Mean normalized darkness observed on expected cell outlines. */
  readonly outlineContrast: number;
}

export interface SamplingResult {
  readonly samples: readonly SampledSymbol[];
  readonly normalizedImage: GrayImage;
  readonly diagnostics: SamplingDiagnostics;
}

export interface RectifiedDecodeResult {
  readonly decode: DecodeResult;
  readonly sampling: SamplingResult;
}
