export const FORMAT_VERSION = 3 as const;
export const FORMAT_STATUS = "experimental" as const;

export type Polarity = "dark-on-light" | "light-on-dark";

/** A compact museum reference designed for long-range acquisition. */
export interface IdPayload {
  readonly type: "id";
  /** Institution or collection namespace, 0–255. */
  readonly namespace: number;
  /** Object reference within the namespace, 0–65,535. */
  readonly identifier: bigint;
}

export type TargetPayload = IdPayload;
export type DecodedPayload = IdPayload;

export interface EncodeTargetInput {
  readonly payload: IdPayload;
}

export interface EncodedTarget {
  readonly formatVersion: typeof FORMAT_VERSION;
  readonly formatStatus: typeof FORMAT_STATUS;
  readonly payload: IdPayload;
  /** Reed–Solomon codeword before spatial placement. */
  readonly codeword: Uint8Array;
  /** Bits in canonical large-cell order. */
  readonly symbols: Uint8Array;
  readonly dataByteLength: number;
  readonly parityByteLength: number;
}

export interface SampledSymbol {
  readonly index: number;
  readonly probabilityZero: number;
  readonly probabilityOne: number;
  readonly confidence: number;
}

export interface DecodeDiagnostics {
  readonly correctedBytes: number;
  readonly erasureBytes: number;
  readonly uncertainSymbols: number;
  readonly crcValid: boolean;
}

export interface DecodeSuccess {
  readonly ok: true;
  readonly payload: IdPayload;
  readonly formatVersion: typeof FORMAT_VERSION;
  readonly diagnostics: DecodeDiagnostics;
}

export interface DecodeFailure {
  readonly ok: false;
  readonly error: TargetFormatError;
}

export type DecodeResult = DecodeSuccess | DecodeFailure;

export type TargetFormatErrorCode =
  | "INVALID_INPUT"
  | "UNSUPPORTED_VERSION"
  | "CAPACITY_EXCEEDED"
  | "INVALID_FAMILY"
  | "INVALID_LENGTH"
  | "ECC_FAILURE"
  | "CRC_MISMATCH"
  | "MALFORMED_PAYLOAD";

export class TargetFormatError extends Error {
  public constructor(
    public readonly code: TargetFormatErrorCode,
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "TargetFormatError";
  }
}
