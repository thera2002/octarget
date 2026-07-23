const POLYNOMIAL = 0x82f63b78;

const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) === 1 ? (value >>> 1) ^ POLYNOMIAL : value >>> 1;
  }
  return value >>> 0;
});

/** Computes the standard CRC-32C (Castagnoli) checksum. */
export function crc32c(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (crc >>> 8) ^ (TABLE[(crc ^ byte) & 0xff] ?? 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Computes CRC-32C and returns its unsigned big-endian representation. */
export function crc32cBytes(bytes: Uint8Array): Uint8Array {
  const value = crc32c(bytes);
  return Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);
}
