export const FORMAT_VERSION = 0 as const;
export const FORMAT_STATUS = "experimental" as const;

export type PayloadProfile = "id" | "compact-url";
export type ErrorCorrectionLevel = "medium" | "high" | "maximum";
export type Polarity = "dark-on-light" | "light-on-dark";

export interface IdPayload {
  readonly type: "id";
  readonly namespace: number;
  readonly identifier: bigint;
}

export interface CompactUrlPayload {
  readonly type: "compact-url";
  readonly resolver: string;
  readonly identifier: string;
}

export type TargetPayload = IdPayload | CompactUrlPayload;
export type DecodedPayload = TargetPayload;

export interface EncodeTargetInput {
  readonly payload: TargetPayload;
  readonly profile?: PayloadProfile;
  readonly errorCorrection?: ErrorCorrectionLevel;
}

export interface EncodedTarget {
  readonly formatVersion: typeof FORMAT_VERSION;
  readonly formatStatus: typeof FORMAT_STATUS;
  readonly profile: PayloadProfile;
  readonly errorCorrection: ErrorCorrectionLevel;
  readonly payload: TargetPayload;
  /** Systematic Reed–Solomon codeword before spatial interleaving. */
  readonly codeword: Uint8Array;
  /** Bits in canonical spatial-cell order. */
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
  readonly payload: DecodedPayload;
  readonly profile: PayloadProfile;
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
  | "UNSUPPORTED_PROFILE"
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
