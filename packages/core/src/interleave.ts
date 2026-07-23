function greatestCommonDivisor(left: number, right: number): number {
  let a = left;
  let b = right;
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

/** Returns the deterministic v0 affine source-index permutation. */
export function interleaverPermutation(length: number, seed: number): Uint16Array {
  if (!Number.isInteger(length) || length < 1 || length > 65_535) {
    throw new RangeError("Interleaver length must be an integer from 1 to 65535");
  }
  let stride = modulo(seed * 2 + 1, length) || 1;
  while (greatestCommonDivisor(stride, length) !== 1) {
    stride = modulo(stride + 2, length) || 1;
  }
  const offset = modulo(seed * 0x9e37, length);
  return Uint16Array.from({ length }, (_, index) => (offset + index * stride) % length);
}

/** Maps logical bits into spatial drawing order. */
export function interleave(bits: Uint8Array, seed: number): Uint8Array {
  const permutation = interleaverPermutation(bits.length, seed);
  return Uint8Array.from(permutation, (sourceIndex) => bits[sourceIndex] ?? 0);
}

/** Restores spatially ordered bits to logical order. */
export function deinterleave(bits: Uint8Array, seed: number): Uint8Array {
  const permutation = interleaverPermutation(bits.length, seed);
  const output = new Uint8Array(bits.length);
  permutation.forEach((sourceIndex, spatialIndex) => {
    output[sourceIndex] = bits[spatialIndex] ?? 0;
  });
  return output;
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}
