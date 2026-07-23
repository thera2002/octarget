import { TargetFormatError } from "./types.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function concatBytes(...parts: readonly Uint8Array[]): Uint8Array {
  const size = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

export function utf8Encode(value: string): Uint8Array {
  return encoder.encode(value);
}

export function utf8Decode(value: Uint8Array): string {
  try {
    return decoder.decode(value);
  } catch (cause) {
    throw new TargetFormatError("MALFORMED_PAYLOAD", "Payload is not valid UTF-8", {
      cause
    });
  }
}

export function uint16(value: number): Uint8Array {
  return Uint8Array.of((value >>> 8) & 0xff, value & 0xff);
}

export function readUint16(bytes: Uint8Array, offset: number): number {
  const high = bytes[offset];
  const low = bytes[offset + 1];
  if (high === undefined || low === undefined) {
    throw new TargetFormatError("INVALID_LENGTH", "Unexpected end of binary payload");
  }
  return high * 0x100 + low;
}

export function uint64(value: bigint): Uint8Array {
  const output = new Uint8Array(8);
  let remaining = value;
  for (let index = 7; index >= 0; index -= 1) {
    output[index] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
  return output;
}

export function readUint64(bytes: Uint8Array, offset: number): bigint {
  let value = 0n;
  for (let index = 0; index < 8; index += 1) {
    const byte = bytes[offset + index];
    if (byte === undefined) {
      throw new TargetFormatError("INVALID_LENGTH", "Unexpected end of 64-bit identifier");
    }
    value = (value << 8n) | BigInt(byte);
  }
  return value;
}
