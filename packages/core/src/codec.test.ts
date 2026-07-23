import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeTargetProbabilities, decodeTargetSymbols, encodeTarget } from "./codec.js";

describe("OCTarget codec", () => {
  it("round-trips ID payloads", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffff }),
        fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn }),
        fc.constantFrom("medium" as const, "high" as const, "maximum" as const),
        (namespace, identifier, errorCorrection) => {
          const encoded = encodeTarget({
            payload: { type: "id", namespace, identifier },
            errorCorrection
          });
          const decoded = decodeTargetSymbols(encoded.symbols);
          expect(decoded.ok).toBe(true);
          if (decoded.ok) {
            expect(decoded.payload).toEqual({ type: "id", namespace, identifier });
          }
        }
      ),
      { numRuns: 150 }
    );
  });

  it("round-trips compact URL tokens", () => {
    const token = fc.stringMatching(/^[a-zA-Z0-9_-]{1,12}$/);
    fc.assert(
      fc.property(token, token, (resolver, identifier) => {
        const encoded = encodeTarget({
          payload: { type: "compact-url", resolver, identifier },
          errorCorrection: "high"
        });
        const decoded = decodeTargetSymbols(encoded.symbols);
        expect(decoded.ok).toBe(true);
        if (decoded.ok) {
          expect(decoded.payload).toEqual({ type: "compact-url", resolver, identifier });
        }
      }),
      { numRuns: 100 }
    );
  });

  it("accepts calibrated soft observations", () => {
    const encoded = encodeTarget({
      payload: { type: "id", namespace: 12, identifier: 987_654_321n }
    });
    const decoded = decodeTargetProbabilities(
      Array.from(encoded.symbols, (bit, index) => ({
        index,
        probabilityZero: bit === 0 ? 0.96 : 0.04,
        probabilityOne: bit === 1 ? 0.96 : 0.04,
        confidence: 0.92
      }))
    );
    expect(decoded.ok).toBe(true);
    if (decoded.ok) expect(decoded.payload.identifier).toBe(987_654_321n);
  });

  it("uses uncertain soft symbols as byte erasures", () => {
    const encoded = encodeTarget({
      payload: { type: "id", namespace: 4, identifier: 555n },
      errorCorrection: "high"
    });
    const samples = Array.from(encoded.symbols, (bit, index) => ({
      index,
      probabilityZero: bit === 0 ? 0.98 : 0.02,
      probabilityOne: bit === 1 ? 0.98 : 0.02,
      confidence: 0.96
    }));
    for (let index = 80; index < 88; index += 1) {
      const original = encoded.symbols[index] ?? 0;
      samples[index] = {
        index,
        probabilityZero: original === 0 ? 0.49 : 0.51,
        probabilityOne: original === 1 ? 0.49 : 0.51,
        confidence: 0.1
      };
    }
    const decoded = decodeTargetProbabilities(samples);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.payload).toEqual({ type: "id", namespace: 4, identifier: 555n });
      expect(decoded.diagnostics.erasureBytes).toBeGreaterThan(0);
    }
  });

  it("recovers from localized symbol damage within the high-ECC budget", () => {
    const encoded = encodeTarget({
      payload: { type: "id", namespace: 99, identifier: 0x1234_5678_9abcn },
      errorCorrection: "high"
    });
    const damaged = encoded.symbols.slice();
    // One damaged bootstrap copy is outvoted by the other two.
    for (let index = 0; index < 18; index += 3) {
      damaged[index] = (damaged[index] ?? 0) ^ 1;
    }
    // A short scratch in spatial order is dispersed before RS correction.
    for (let index = 160; index < 168; index += 1) {
      damaged[index] = (damaged[index] ?? 0) ^ 1;
    }
    const decoded = decodeTargetSymbols(damaged);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.payload).toEqual({
        type: "id",
        namespace: 99,
        identifier: 0x1234_5678_9abcn
      });
      expect(decoded.diagnostics.correctedBytes).toBeGreaterThan(0);
    }
  });

  it("rejects profile mismatches and oversized compact fields", () => {
    expect(() =>
      encodeTarget({
        payload: { type: "id", namespace: 1, identifier: 2n },
        profile: "compact-url"
      })
    ).toThrow(/does not match/);
    expect(() =>
      encodeTarget({
        payload: { type: "compact-url", resolver: "resolver-name-too-long", identifier: "1" }
      })
    ).toThrow(/Resolver/);
  });
});
