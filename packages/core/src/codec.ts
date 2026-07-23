import {
  concatBytes,
  readUint16,
  readUint64,
  uint16,
  uint64,
  utf8Decode,
  utf8Encode
} from "./bytes.js";
import { crc32c, crc32cBytes } from "./crc32c.js";
import { MAX_PAYLOAD_SYMBOLS } from "./layout.js";
import { decodeReedSolomon, encodeReedSolomon } from "./reed-solomon.js";
import {
  FORMAT_STATUS,
  FORMAT_VERSION,
  TargetFormatError,
  type CompactUrlPayload,
  type DecodeResult,
  type DecodedPayload,
  type EncodeTargetInput,
  type EncodedTarget,
  type ErrorCorrectionLevel,
  type IdPayload,
  type PayloadProfile,
  type SampledSymbol,
  type TargetPayload
} from "./types.js";

const FAMILY = Uint8Array.of(0x4f, 0x43); // ASCII "OC"
const HEADER_BITS = 18;
const HEADER_REPETITIONS = 3;
const HEADER_SYMBOLS = HEADER_BITS * HEADER_REPETITIONS;
const HEADER_REGION_SYMBOLS = 56;
const MAX_RESOLVER_BYTES = 12;
const MAX_COMPACT_IDENTIFIER_BYTES = 24;

const PROFILE_CODE: Readonly<Record<PayloadProfile, number>> = {
  id: 0,
  "compact-url": 1
};
const ECC_CODE: Readonly<Record<ErrorCorrectionLevel, number>> = {
  medium: 0,
  high: 1,
  maximum: 2
};
const PARITY_BYTES: Readonly<Record<ErrorCorrectionLevel, number>> = {
  medium: 12,
  high: 16,
  maximum: 17
};

/**
 * Serializes a supported payload, protects it with Reed–Solomon and CRC-32C,
 * then maps it to canonical v0 spatial symbols.
 *
 * @throws {TargetFormatError} When input is invalid or exceeds v0 capacity.
 */
export function encodeTarget(input: EncodeTargetInput): EncodedTarget {
  const profile = input.profile ?? input.payload.type;
  if (profile !== input.payload.type) {
    throw new TargetFormatError(
      "INVALID_INPUT",
      `Profile ${profile} does not match payload type ${input.payload.type}`
    );
  }
  if (profile !== "id") {
    throw new TargetFormatError(
      "UNSUPPORTED_PROFILE",
      "OCTarget v1 close-range detail profiles are not implemented"
    );
  }
  const errorCorrection = input.errorCorrection ?? "high";
  const payloadBytes = serializePayload(input.payload);
  const packetWithoutCrc = concatBytes(
    FAMILY,
    Uint8Array.of(FORMAT_VERSION, PROFILE_CODE[profile], ECC_CODE[errorCorrection]),
    uint16(payloadBytes.length),
    payloadBytes
  );
  const packet = concatBytes(packetWithoutCrc, crc32cBytes(packetWithoutCrc));
  const parityByteLength = PARITY_BYTES[errorCorrection];
  const codeword = encodeReedSolomon(packet, parityByteLength);
  const header = createHeader(profile, errorCorrection, codeword.length);
  const dataBits = bytesToBits(codeword);
  const symbols = concatBytes(
    repeatBits(header, HEADER_REPETITIONS),
    new Uint8Array(HEADER_REGION_SYMBOLS - HEADER_SYMBOLS),
    dataBits
  );
  if (symbols.length > MAX_PAYLOAD_SYMBOLS) {
    throw new TargetFormatError(
      "CAPACITY_EXCEEDED",
      `Encoded target requires ${symbols.length} cells; v1 supports ${MAX_PAYLOAD_SYMBOLS}`
    );
  }
  return {
    formatVersion: FORMAT_VERSION,
    formatStatus: FORMAT_STATUS,
    profile,
    errorCorrection,
    payload: input.payload,
    codeword,
    symbols,
    dataByteLength: packet.length,
    parityByteLength
  };
}

/**
 * Decodes a complete canonical hard-symbol observation.
 *
 * The function never throws for malformed target data; failures are represented
 * by a typed result. Programmer errors such as invalid array construction remain
 * native JavaScript errors.
 */
export function decodeTargetSymbols(symbols: Uint8Array): DecodeResult {
  return decodeTargetBits(symbols);
}

function decodeTargetBits(
  symbols: Uint8Array,
  erasurePositions: readonly number[] = [],
  uncertainSymbolCount = 0
): DecodeResult {
  try {
    if (symbols.length < HEADER_SYMBOLS + 8) {
      throw new TargetFormatError("INVALID_LENGTH", "Too few symbols for an OCTarget");
    }
    const header = majorityHeader(symbols.subarray(0, HEADER_SYMBOLS));
    const { profile, errorCorrection, codewordLength } = parseHeader(header);
    const required = HEADER_REGION_SYMBOLS + codewordLength * 8;
    if (symbols.length < required) {
      throw new TargetFormatError(
        "INVALID_LENGTH",
        `Header declares ${required} symbols, received ${symbols.length}`
      );
    }
    const bits = symbols.subarray(HEADER_REGION_SYMBOLS, required);
    const codeword = bitsToBytes(bits);
    const corrected = decodeReedSolomon(codeword, PARITY_BYTES[errorCorrection], erasurePositions);
    const payload = parsePacket(corrected.data, profile, errorCorrection);
    return {
      ok: true,
      payload,
      profile,
      formatVersion: FORMAT_VERSION,
      diagnostics: {
        correctedBytes: corrected.correctedBytes,
        erasureBytes: erasurePositions.length,
        uncertainSymbols: uncertainSymbolCount,
        crcValid: true
      }
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof TargetFormatError
          ? error
          : new TargetFormatError("MALFORMED_PAYLOAD", "Unexpected decode failure", {
              cause: error
            })
    };
  }
}

/**
 * Decodes ordered canonical soft observations using maximum-probability hard
 * decisions. Uncertain observations are reported in diagnostics.
 */
export function decodeTargetProbabilities(samples: readonly SampledSymbol[]): DecodeResult {
  if (samples.length === 0) {
    return {
      ok: false,
      error: new TargetFormatError("INVALID_LENGTH", "No sampled symbols supplied")
    };
  }
  const sorted = [...samples].sort((left, right) => left.index - right.index);
  const bits = new Uint8Array(sorted.length);
  const byteUncertainty = new Map<number, number>();
  let uncertain = 0;
  for (let index = 0; index < sorted.length; index += 1) {
    const sample = sorted[index];
    if (
      sample?.index !== index ||
      !isProbability(sample.probabilityZero) ||
      !isProbability(sample.probabilityOne) ||
      !isProbability(sample.confidence)
    ) {
      return {
        ok: false,
        error: new TargetFormatError("INVALID_INPUT", `Invalid soft symbol at index ${index}`)
      };
    }
    bits[index] = sample.probabilityOne > sample.probabilityZero ? 1 : 0;
    if (sample.confidence < 0.7 || Math.abs(sample.probabilityOne - sample.probabilityZero) < 0.3) {
      uncertain += 1;
    }
    const isErasureCandidate =
      sample.confidence < 0.65 || Math.abs(sample.probabilityOne - sample.probabilityZero) < 0.25;
    if (isErasureCandidate && index >= HEADER_REGION_SYMBOLS) {
      const byteIndex = Math.floor((index - HEADER_REGION_SYMBOLS) / 8);
      const score =
        2 - sample.confidence - Math.abs(sample.probabilityOne - sample.probabilityZero);
      byteUncertainty.set(byteIndex, Math.max(byteUncertainty.get(byteIndex) ?? 0, score));
    }
  }
  const rankedErasures = [...byteUncertainty.entries()]
    .sort((left, right) => right[1] - left[1] || left[0] - right[0])
    .map(([byteIndex]) => byteIndex);
  const attemptSizes = [...new Set([Math.min(16, rankedErasures.length), 12, 8, 4])].filter(
    (size) => size <= rankedErasures.length
  );
  let failure: DecodeResult = decodeTargetBits(bits, [], uncertain);
  if (failure.ok) return failure;
  for (const size of attemptSizes) {
    const result = decodeTargetBits(bits, rankedErasures.slice(0, size), uncertain);
    if (result.ok) return result;
    failure = result;
  }
  return failure;
}

function serializePayload(payload: TargetPayload): Uint8Array {
  if (payload.type === "id") return serializeId(payload);
  return serializeCompactUrl(payload);
}

function serializeId(payload: IdPayload): Uint8Array {
  if (!Number.isInteger(payload.namespace) || payload.namespace < 0 || payload.namespace > 0xffff) {
    throw new TargetFormatError("INVALID_INPUT", "ID namespace must be an unsigned 16-bit integer");
  }
  if (payload.identifier < 0n || payload.identifier > 0xffff_ffff_ffff_ffffn) {
    throw new TargetFormatError(
      "INVALID_INPUT",
      "ID identifier must be an unsigned 64-bit integer"
    );
  }
  return concatBytes(uint16(payload.namespace), uint64(payload.identifier));
}

function serializeCompactUrl(payload: CompactUrlPayload): Uint8Array {
  const resolver = utf8Encode(payload.resolver);
  const identifier = utf8Encode(payload.identifier);
  if (resolver.length < 1 || resolver.length > MAX_RESOLVER_BYTES) {
    throw new TargetFormatError(
      "CAPACITY_EXCEEDED",
      `Resolver must occupy 1–${MAX_RESOLVER_BYTES} UTF-8 bytes`
    );
  }
  if (identifier.length < 1 || identifier.length > MAX_COMPACT_IDENTIFIER_BYTES) {
    throw new TargetFormatError(
      "CAPACITY_EXCEEDED",
      `Compact identifier must occupy 1–${MAX_COMPACT_IDENTIFIER_BYTES} UTF-8 bytes`
    );
  }
  return concatBytes(
    Uint8Array.of(resolver.length),
    resolver,
    Uint8Array.of(identifier.length),
    identifier
  );
}

function parsePacket(
  packet: Uint8Array,
  expectedProfile: PayloadProfile,
  expectedEcc: ErrorCorrectionLevel
): DecodedPayload {
  if (packet.length < 11) {
    throw new TargetFormatError("INVALID_LENGTH", "Corrected packet is too short");
  }
  if (packet[0] !== FAMILY[0] || packet[1] !== FAMILY[1]) {
    throw new TargetFormatError("INVALID_FAMILY", "Family identifier is not OCTarget");
  }
  if (packet[2] !== FORMAT_VERSION) {
    throw new TargetFormatError("UNSUPPORTED_VERSION", `Unsupported format version ${packet[2]}`);
  }
  if (packet[3] !== PROFILE_CODE[expectedProfile] || packet[4] !== ECC_CODE[expectedEcc]) {
    throw new TargetFormatError("MALFORMED_PAYLOAD", "Header and protected packet disagree");
  }
  const payloadLength = readUint16(packet, 5);
  if (payloadLength + 11 !== packet.length) {
    throw new TargetFormatError("INVALID_LENGTH", "Protected payload length is inconsistent");
  }
  const contentEnd = 7 + payloadLength;
  const expectedCrc =
    ((packet[contentEnd] ?? 0) * 0x1000000 +
      ((packet[contentEnd + 1] ?? 0) << 16) +
      ((packet[contentEnd + 2] ?? 0) << 8) +
      (packet[contentEnd + 3] ?? 0)) >>>
    0;
  if (crc32c(packet.subarray(0, contentEnd)) !== expectedCrc) {
    throw new TargetFormatError("CRC_MISMATCH", "CRC-32C validation failed");
  }
  const payload = packet.subarray(7, contentEnd);
  return expectedProfile === "id" ? parseId(payload) : parseCompactUrl(payload);
}

function parseId(bytes: Uint8Array): IdPayload {
  if (bytes.length !== 10) {
    throw new TargetFormatError("INVALID_LENGTH", "ID payload must contain exactly 10 bytes");
  }
  return { type: "id", namespace: readUint16(bytes, 0), identifier: readUint64(bytes, 2) };
}

function parseCompactUrl(bytes: Uint8Array): CompactUrlPayload {
  const resolverLength = bytes[0] ?? 0;
  const resolverEnd = 1 + resolverLength;
  const identifierLength = bytes[resolverEnd] ?? 0;
  if (
    resolverLength < 1 ||
    resolverLength > MAX_RESOLVER_BYTES ||
    identifierLength < 1 ||
    identifierLength > MAX_COMPACT_IDENTIFIER_BYTES ||
    resolverEnd + 1 + identifierLength !== bytes.length
  ) {
    throw new TargetFormatError("INVALID_LENGTH", "Compact URL fields have invalid lengths");
  }
  return {
    type: "compact-url",
    resolver: utf8Decode(bytes.subarray(1, resolverEnd)),
    identifier: utf8Decode(bytes.subarray(resolverEnd + 1))
  };
}

function createHeader(
  profile: PayloadProfile,
  errorCorrection: ErrorCorrectionLevel,
  codewordLength: number
): Uint8Array {
  if (codewordLength > 255) {
    throw new TargetFormatError("CAPACITY_EXCEEDED", "Codeword exceeds v0 byte limit");
  }
  const value =
    (0b1010 << 14) |
    (FORMAT_VERSION << 12) |
    (PROFILE_CODE[profile] << 10) |
    (ECC_CODE[errorCorrection] << 8) |
    codewordLength;
  return Uint8Array.from({ length: HEADER_BITS }, (_, index) => (value >> (17 - index)) & 1);
}

function parseHeader(bits: Uint8Array): {
  profile: PayloadProfile;
  errorCorrection: ErrorCorrectionLevel;
  codewordLength: number;
} {
  let value = 0;
  for (const bit of bits) value = (value << 1) | (bit & 1);
  if (value >>> 14 !== 0b1010) {
    throw new TargetFormatError("INVALID_FAMILY", "Synchronization header is not OCTarget v0");
  }
  const version = (value >>> 12) & 0b11;
  if (version !== FORMAT_VERSION) {
    throw new TargetFormatError("UNSUPPORTED_VERSION", `Unsupported format version ${version}`);
  }
  const profileCode = (value >>> 10) & 0b11;
  const eccCode = (value >>> 8) & 0b11;
  const profile = profileCode === 0 ? "id" : profileCode === 1 ? "compact-url" : undefined;
  const errorCorrection =
    eccCode === 0 ? "medium" : eccCode === 1 ? "high" : eccCode === 2 ? "maximum" : undefined;
  if (profile === undefined || errorCorrection === undefined) {
    throw new TargetFormatError("UNSUPPORTED_PROFILE", "Unsupported v0 profile or ECC level");
  }
  return { profile, errorCorrection, codewordLength: value & 0xff };
}

function repeatBits(bits: Uint8Array, repetitions: number): Uint8Array {
  const output = new Uint8Array(bits.length * repetitions);
  for (let repetition = 0; repetition < repetitions; repetition += 1) {
    output.set(bits, repetition * bits.length);
  }
  return output;
}

function majorityHeader(repeated: Uint8Array): Uint8Array {
  const output = new Uint8Array(HEADER_BITS);
  for (let index = 0; index < HEADER_BITS; index += 1) {
    let ones = 0;
    for (let repetition = 0; repetition < HEADER_REPETITIONS; repetition += 1) {
      ones += repeated[repetition * HEADER_BITS + index] ?? 0;
    }
    output[index] = ones >= 2 ? 1 : 0;
  }
  return output;
}

function bytesToBits(bytes: Uint8Array): Uint8Array {
  const bits = new Uint8Array(bytes.length * 8);
  for (let byteIndex = 0; byteIndex < bytes.length; byteIndex += 1) {
    for (let bit = 0; bit < 8; bit += 1) {
      bits[byteIndex * 8 + bit] = ((bytes[byteIndex] ?? 0) >>> (7 - bit)) & 1;
    }
  }
  return bits;
}

function bitsToBytes(bits: Uint8Array): Uint8Array {
  if (bits.length % 8 !== 0) {
    throw new TargetFormatError("INVALID_LENGTH", "Bit count is not byte-aligned");
  }
  const bytes = new Uint8Array(bits.length / 8);
  for (let index = 0; index < bits.length; index += 1) {
    const byteIndex = Math.floor(index / 8);
    bytes[byteIndex] = (bytes[byteIndex] ?? 0) | ((bits[index] ?? 0) << (7 - (index % 8)));
  }
  return bytes;
}

function isProbability(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}
