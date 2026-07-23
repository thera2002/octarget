import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeReedSolomon, encodeReedSolomon } from "./reed-solomon.js";

describe("Reed–Solomon codec", () => {
  it("corrects up to half the parity byte count", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 1, maxLength: 80 }),
        fc.integer({ min: 1, max: 8 }),
        (data, damageCount) => {
          const parity = 16;
          const codeword = encodeReedSolomon(data, parity);
          const positions = new Set<number>();
          let state = data.length * 31 + damageCount;
          while (positions.size < Math.min(damageCount, codeword.length)) {
            state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
            positions.add(state % codeword.length);
          }
          for (const position of positions) codeword[position] = (codeword[position] ?? 0) ^ 0xa7;
          const decoded = decodeReedSolomon(codeword, parity);
          expect(decoded.data).toEqual(data);
          expect(decoded.correctedBytes).toBe(positions.size);
        }
      ),
      { numRuns: 120 }
    );
  });

  it("reports uncorrectable corruption", () => {
    const codeword = encodeReedSolomon(Uint8Array.from([1, 2, 3, 4, 5]), 8);
    for (let index = 0; index < 6; index += 1) codeword[index] = (codeword[index] ?? 0) ^ 0x55;
    expect(() => decodeReedSolomon(codeword, 8)).toThrow();
  });

  it("combines known erasures with unknown errors", () => {
    const data = Uint8Array.from({ length: 48 }, (_, index) => (index * 37 + 11) & 0xff);
    const codeword = encodeReedSolomon(data, 16);
    const erasures = [1, 7, 19, 41, 55, 60];
    const unknownErrors = [4, 33, 50, 62];
    for (const position of [...erasures, ...unknownErrors]) {
      codeword[position] = (codeword[position] ?? 0) ^ ((position * 13 + 5) & 0xff);
    }
    const decoded = decodeReedSolomon(codeword, 16, erasures);
    expect(decoded.data).toEqual(data);
    expect(decoded.correctedBytes).toBe(erasures.length + unknownErrors.length);
  });

  it("validates erasure locations", () => {
    const codeword = encodeReedSolomon(Uint8Array.of(1, 2, 3), 8);
    expect(() => decodeReedSolomon(codeword, 8, [1, 1])).toThrow(/Duplicate/);
    expect(() => decodeReedSolomon(codeword, 8, [99])).toThrow(/Invalid/);
  });
});
