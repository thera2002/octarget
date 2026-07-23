import { TargetFormatError } from "./types.js";

const FIELD_SIZE = 255;
const EXP = new Uint8Array(FIELD_SIZE * 2);
const LOG = new Uint8Array(256);

let fieldValue = 1;
for (let index = 0; index < FIELD_SIZE; index += 1) {
  EXP[index] = fieldValue;
  LOG[fieldValue] = index;
  fieldValue <<= 1;
  if ((fieldValue & 0x100) !== 0) fieldValue ^= 0x11d;
}
for (let index = FIELD_SIZE; index < EXP.length; index += 1) {
  EXP[index] = EXP[index - FIELD_SIZE] ?? 0;
}

function multiply(left: number, right: number): number {
  if (left === 0 || right === 0) return 0;
  return EXP[(LOG[left] ?? 0) + (LOG[right] ?? 0)] ?? 0;
}

function divide(left: number, right: number): number {
  if (right === 0) throw new TargetFormatError("ECC_FAILURE", "Division by zero in GF(256)");
  if (left === 0) return 0;
  return EXP[((LOG[left] ?? 0) - (LOG[right] ?? 0) + FIELD_SIZE) % FIELD_SIZE] ?? 0;
}

function inverse(value: number): number {
  if (value === 0) throw new TargetFormatError("ECC_FAILURE", "Zero has no GF(256) inverse");
  return EXP[FIELD_SIZE - (LOG[value] ?? 0)] ?? 0;
}

function polynomialMultiply(left: readonly number[], right: readonly number[]): number[] {
  const output = Array<number>(left.length + right.length - 1).fill(0);
  for (let leftIndex = 0; leftIndex < left.length; leftIndex += 1) {
    for (let rightIndex = 0; rightIndex < right.length; rightIndex += 1) {
      const outputIndex = leftIndex + rightIndex;
      output[outputIndex] =
        (output[outputIndex] ?? 0) ^ multiply(left[leftIndex] ?? 0, right[rightIndex] ?? 0);
    }
  }
  return output;
}

function evaluateHighOrder(polynomial: Uint8Array, value: number): number {
  let result = 0;
  for (const coefficient of polynomial) result = multiply(result, value) ^ coefficient;
  return result;
}

function evaluateLowOrder(polynomial: readonly number[], value: number): number {
  let result = 0;
  for (let index = polynomial.length - 1; index >= 0; index -= 1) {
    result = multiply(result, value) ^ (polynomial[index] ?? 0);
  }
  return result;
}

function generatorPolynomial(parityBytes: number): Uint8Array {
  let generator: number[] = [1];
  for (let index = 0; index < parityBytes; index += 1) {
    generator = polynomialMultiply(generator, [1, EXP[index] ?? 0]);
  }
  return Uint8Array.from(generator);
}

/**
 * Creates a systematic Reed–Solomon codeword over GF(256).
 *
 * @param parityBytes Number of parity bytes, from 2 through 64.
 */
export function encodeReedSolomon(data: Uint8Array, parityBytes: number): Uint8Array {
  validateParameters(data.length, parityBytes);
  const generator = generatorPolynomial(parityBytes);
  const output = new Uint8Array(data.length + parityBytes);
  output.set(data);
  for (let index = 0; index < data.length; index += 1) {
    const coefficient = output[index] ?? 0;
    if (coefficient === 0) continue;
    for (let term = 1; term < generator.length; term += 1) {
      const outputIndex = index + term;
      output[outputIndex] =
        (output[outputIndex] ?? 0) ^ multiply(generator[term] ?? 0, coefficient);
    }
  }
  output.set(data);
  return output;
}

export interface ReedSolomonDecodeResult {
  readonly data: Uint8Array;
  readonly correctedBytes: number;
}

/**
 * Corrects a Reed–Solomon codeword with optional known byte erasures and
 * returns its data portion.
 *
 * @throws {TargetFormatError} When corruption exceeds the correction capacity.
 */
export function decodeReedSolomon(
  received: Uint8Array,
  parityBytes: number,
  erasurePositions: readonly number[] = []
): ReedSolomonDecodeResult {
  validateParameters(received.length - parityBytes, parityBytes);
  const erasures = validateErasurePositions(erasurePositions, received.length, parityBytes);
  const working = received.slice();
  const syndromes = Array.from({ length: parityBytes }, (_, index) =>
    evaluateHighOrder(working, EXP[index] ?? 0)
  );
  if (syndromes.every((value) => value === 0)) {
    return { data: working.subarray(0, working.length - parityBytes), correctedBytes: 0 };
  }

  const erasureLocator = createErasureLocator(erasures, working.length);
  const unknownLocator = berlekampMassey(
    calculateForneySyndromes(syndromes, erasures, working.length)
  );
  const locator = polynomialMultiply(erasureLocator, unknownLocator);
  const locatedCount = locator.length - 1;
  const unknownErrorCount = locatedCount - erasures.length;
  if (
    locatedCount === 0 ||
    unknownErrorCount < 0 ||
    unknownErrorCount * 2 + erasures.length > parityBytes
  ) {
    throw new TargetFormatError("ECC_FAILURE", "Damage exceeds Reed–Solomon capacity");
  }

  const positions: number[] = [];
  for (let position = 0; position < working.length; position += 1) {
    const power = working.length - 1 - position;
    const xInverse = inverse(EXP[power % FIELD_SIZE] ?? 0);
    if (evaluateLowOrder(locator, xInverse) === 0) positions.push(position);
  }
  if (positions.length !== locatedCount) {
    throw new TargetFormatError("ECC_FAILURE", "Could not locate all damaged bytes");
  }

  const magnitudes = solveMagnitudes(positions, syndromes, working.length);
  let correctedBytes = 0;
  for (let index = 0; index < positions.length; index += 1) {
    const position = positions[index];
    const magnitude = magnitudes[index] ?? 0;
    if (position === undefined) continue;
    working[position] = (working[position] ?? 0) ^ magnitude;
    if (magnitude !== 0) correctedBytes += 1;
  }

  for (let index = 0; index < parityBytes; index += 1) {
    if (evaluateHighOrder(working, EXP[index] ?? 0) !== 0) {
      throw new TargetFormatError("ECC_FAILURE", "Reed–Solomon correction did not converge");
    }
  }
  return {
    data: working.subarray(0, working.length - parityBytes),
    correctedBytes
  };
}

function calculateForneySyndromes(
  syndromes: readonly number[],
  erasures: readonly number[],
  codewordLength: number
): number[] {
  const result = [...syndromes];
  for (const position of erasures) {
    const location = EXP[(codewordLength - 1 - position) % FIELD_SIZE] ?? 0;
    for (let index = 0; index < result.length - 1; index += 1) {
      result[index] = multiply(result[index] ?? 0, location) ^ (result[index + 1] ?? 0);
    }
    result.pop();
  }
  return result;
}

function createErasureLocator(
  erasurePositions: readonly number[],
  codewordLength: number
): number[] {
  let locator: number[] = [1];
  for (const position of erasurePositions) {
    const location = EXP[(codewordLength - 1 - position) % FIELD_SIZE] ?? 0;
    locator = polynomialMultiply(locator, [1, location]);
  }
  return locator;
}

function berlekampMassey(syndromes: readonly number[]): number[] {
  const correction = Array<number>(syndromes.length + 1).fill(0);
  const previous = Array<number>(syndromes.length + 1).fill(0);
  correction[0] = 1;
  previous[0] = 1;
  let degree = 0;
  let shift = 1;
  let lastDiscrepancy = 1;

  for (let step = 0; step < syndromes.length; step += 1) {
    let discrepancy = syndromes[step] ?? 0;
    for (let index = 1; index <= degree; index += 1) {
      discrepancy ^= multiply(correction[index] ?? 0, syndromes[step - index] ?? 0);
    }
    if (discrepancy === 0) {
      shift += 1;
      continue;
    }
    const snapshot = correction.slice();
    const scale = divide(discrepancy, lastDiscrepancy);
    for (let index = 0; index + shift < correction.length; index += 1) {
      const correctionIndex = index + shift;
      correction[correctionIndex] =
        (correction[correctionIndex] ?? 0) ^ multiply(scale, previous[index] ?? 0);
    }
    if (2 * degree <= step) {
      degree = step + 1 - degree;
      previous.splice(0, previous.length, ...snapshot);
      lastDiscrepancy = discrepancy;
      shift = 1;
    } else {
      shift += 1;
    }
  }
  return correction.slice(0, degree + 1);
}

function solveMagnitudes(
  positions: readonly number[],
  syndromes: readonly number[],
  codewordLength: number
): number[] {
  const size = positions.length;
  const matrix = Array.from({ length: size }, (_, row) => {
    const values = positions.map((position) => {
      const exponent = ((codewordLength - 1 - position) * row) % FIELD_SIZE;
      return EXP[exponent] ?? 0;
    });
    values.push(syndromes[row] ?? 0);
    return values;
  });

  for (let column = 0; column < size; column += 1) {
    const pivot = matrix.findIndex((row, index) => index >= column && row[column] !== 0);
    if (pivot < 0) {
      throw new TargetFormatError("ECC_FAILURE", "Singular Reed–Solomon error system");
    }
    [matrix[column], matrix[pivot]] = [matrix[pivot] ?? [], matrix[column] ?? []];
    const pivotRow = matrix[column];
    if (pivotRow === undefined) continue;
    const factor = inverse(pivotRow[column] ?? 0);
    for (let index = column; index <= size; index += 1) {
      pivotRow[index] = multiply(pivotRow[index] ?? 0, factor);
    }
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const target = matrix[row];
      const scale = target?.[column] ?? 0;
      if (scale === 0 || target === undefined) continue;
      for (let index = column; index <= size; index += 1) {
        target[index] = (target[index] ?? 0) ^ multiply(scale, pivotRow[index] ?? 0);
      }
    }
  }
  return matrix.map((row) => row[size] ?? 0);
}

function validateParameters(dataBytes: number, parityBytes: number): void {
  if (
    !Number.isInteger(parityBytes) ||
    parityBytes < 2 ||
    parityBytes > 64 ||
    dataBytes < 1 ||
    dataBytes + parityBytes > FIELD_SIZE
  ) {
    throw new TargetFormatError(
      "INVALID_INPUT",
      "Reed–Solomon requires 1–253 data bytes, 2–64 parity bytes, and ≤255 total bytes"
    );
  }
}

function validateErasurePositions(
  positions: readonly number[],
  codewordLength: number,
  parityBytes: number
): readonly number[] {
  if (positions.length > parityBytes) {
    throw new TargetFormatError("ECC_FAILURE", "Erasure count exceeds Reed–Solomon capacity");
  }
  const unique = new Set<number>();
  for (const position of positions) {
    if (!Number.isInteger(position) || position < 0 || position >= codewordLength) {
      throw new TargetFormatError("INVALID_INPUT", `Invalid erasure position ${position}`);
    }
    if (unique.has(position)) {
      throw new TargetFormatError("INVALID_INPUT", `Duplicate erasure position ${position}`);
    }
    unique.add(position);
  }
  return [...unique].sort((left, right) => left - right);
}
