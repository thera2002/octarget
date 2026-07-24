import { readUint16, uint16 } from "./bytes.js";
import { crc16Ccitt } from "./crc16.js";
import { MAX_PAYLOAD_SYMBOLS } from "./layout.js";
import { decodeReedSolomon, encodeReedSolomon } from "./reed-solomon.js";
import {
  FORMAT_STATUS,
  FORMAT_VERSION,
  TargetFormatError,
  type DecodeResult,
  type EncodeTargetInput,
  type EncodedTarget,
  type IdPayload,
  type SampledSymbol
} from "./types.js";

const FAMILY_AND_VERSION = 0xd3;
const DATA_BYTE_LENGTH = 6;
const PARITY_BYTE_LENGTH = 3;

/** Encodes a compact museum reference into the fixed 72-cell v3 payload. */
export function encodeTarget(input: EncodeTargetInput): EncodedTarget {
  const payload = validatePayload(input.payload);
  const packet = Uint8Array.of(
    FAMILY_AND_VERSION,
    payload.namespace,
    ...uint16(Number(payload.identifier))
  );
  const crc = crc16Ccitt(packet);
  const protectedData = Uint8Array.of(...packet, ...uint16(crc));
  const codeword = encodeReedSolomon(protectedData, PARITY_BYTE_LENGTH);
  const symbols = bytesToBits(codeword);
  if (symbols.length !== MAX_PAYLOAD_SYMBOLS) {
    throw new TargetFormatError(
      "CAPACITY_EXCEEDED",
      "V3 codeword does not fit its reference lattice"
    );
  }
  return {
    formatVersion: FORMAT_VERSION,
    formatStatus: FORMAT_STATUS,
    payload,
    codeword,
    symbols,
    dataByteLength: DATA_BYTE_LENGTH,
    parityByteLength: PARITY_BYTE_LENGTH
  };
}

/** Decodes a hard observation of all fixed v3 reference symbols. */
export function decodeTargetSymbols(symbols: Uint8Array): DecodeResult {
  return decodeBits(symbols, []);
}

/** Decodes soft observations, treating the weakest cells as Reed–Solomon erasures. */
export function decodeTargetProbabilities(samples: readonly SampledSymbol[]): DecodeResult {
  if (samples.length !== MAX_PAYLOAD_SYMBOLS) {
    return failure("INVALID_LENGTH", `OCTarget v3 requires ${MAX_PAYLOAD_SYMBOLS} sampled symbols`);
  }
  const sorted = [...samples].sort((left, right) => left.index - right.index);
  const bits = new Uint8Array(MAX_PAYLOAD_SYMBOLS);
  const uncertainty = new Map<number, number>();
  for (let index = 0; index < sorted.length; index += 1) {
    const sample = sorted[index];
    if (
      sample?.index !== index ||
      !isProbability(sample.probabilityZero) ||
      !isProbability(sample.probabilityOne) ||
      !isProbability(sample.confidence)
    ) {
      return failure("INVALID_INPUT", `Invalid soft symbol at index ${index}`);
    }
    bits[index] = sample.probabilityOne > sample.probabilityZero ? 1 : 0;
    if (
      sample.confidence < 0.68 ||
      Math.abs(sample.probabilityOne - sample.probabilityZero) < 0.28
    ) {
      const byteIndex = Math.floor(index / 8);
      const score =
        2 - sample.confidence - Math.abs(sample.probabilityOne - sample.probabilityZero);
      uncertainty.set(byteIndex, Math.max(uncertainty.get(byteIndex) ?? 0, score));
    }
  }
  const erasures = [...uncertainty.entries()]
    .sort((left, right) => right[1] - left[1] || left[0] - right[0])
    .map(([index]) => index);
  const direct = decodeBits(bits, []);
  if (direct.ok) return direct;
  for (const count of [3, 2, 1]) {
    if (erasures.length < count) continue;
    const attempt = decodeBits(bits, erasures.slice(0, count));
    if (attempt.ok) return attempt;
  }
  return direct;
}

function decodeBits(bits: Uint8Array, erasures: readonly number[]): DecodeResult {
  if (bits.length !== MAX_PAYLOAD_SYMBOLS) {
    return failure("INVALID_LENGTH", `OCTarget v3 requires ${MAX_PAYLOAD_SYMBOLS} symbols`);
  }
  try {
    const corrected = decodeReedSolomon(bitsToBytes(bits), PARITY_BYTE_LENGTH, erasures);
    const data = corrected.data;
    if (data.length !== DATA_BYTE_LENGTH) {
      throw new TargetFormatError("INVALID_LENGTH", "Corrected v3 packet has an invalid length");
    }
    if (data[0] !== FAMILY_AND_VERSION) {
      throw new TargetFormatError("INVALID_FAMILY", "Reference is not an OCTarget v3 ID payload");
    }
    const protectedPacket = data.subarray(0, 4);
    const expectedCrc = readUint16(data, 4);
    if (crc16Ccitt(protectedPacket) !== expectedCrc) {
      throw new TargetFormatError("CRC_MISMATCH", "CRC-16 validation failed");
    }
    return {
      ok: true,
      payload: {
        type: "id",
        namespace: data[1] ?? 0,
        identifier: BigInt(readUint16(data, 2))
      },
      formatVersion: FORMAT_VERSION,
      diagnostics: {
        correctedBytes: corrected.correctedBytes,
        erasureBytes: erasures.length,
        uncertainSymbols: erasures.length * 8,
        crcValid: true
      }
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof TargetFormatError
          ? error
          : new TargetFormatError("ECC_FAILURE", "Reed–Solomon correction failed", { cause: error })
    };
  }
}

function validatePayload(payload: IdPayload): IdPayload {
  if (!Number.isInteger(payload.namespace) || payload.namespace < 0 || payload.namespace > 0xff) {
    throw new TargetFormatError("INVALID_INPUT", "V3 namespace must be an unsigned 8-bit integer");
  }
  if (payload.identifier < 0n || payload.identifier > 0xffffn) {
    throw new TargetFormatError(
      "INVALID_INPUT",
      "V3 identifier must be an unsigned 16-bit integer"
    );
  }
  return payload;
}

function failure(code: TargetFormatError["code"], message: string): DecodeResult {
  return { ok: false, error: new TargetFormatError(code, message) };
}

function bytesToBits(bytes: Uint8Array): Uint8Array {
  const bits = new Uint8Array(bytes.length * 8);
  for (let index = 0; index < bits.length; index += 1) {
    bits[index] = ((bytes[Math.floor(index / 8)] ?? 0) >>> (7 - (index % 8))) & 1;
  }
  return bits;
}

function bitsToBytes(bits: Uint8Array): Uint8Array {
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
