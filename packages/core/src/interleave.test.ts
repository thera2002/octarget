import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { deinterleave, interleave, interleaverPermutation } from "./interleave.js";

describe("spatial interleaver", () => {
  it("is deterministic, bijective, and reversible", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 1, maxLength: 1000, min: 0, max: 1 }),
        fc.integer(),
        (bits, seed) => {
          expect(deinterleave(interleave(bits, seed), seed)).toEqual(bits);
          const permutation = interleaverPermutation(bits.length, seed);
          expect(new Set(permutation).size).toBe(bits.length);
        }
      )
    );
  });
});
