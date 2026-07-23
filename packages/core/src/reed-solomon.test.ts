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
});
