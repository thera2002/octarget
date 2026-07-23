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

  it("keeps close-range detail out of the v1 reference layer", () => {
    expect(() =>
      encodeTarget({
        payload: { type: "compact-url", resolver: "museum", identifier: "object-42" }
      })
    ).toThrow(/detail profiles are not implemented/);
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
    for (let index = 56; index < 136; index += 1) {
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

  it("falls back to hard correction when uncertainty exceeds the erasure budget", () => {
    const encoded = encodeTarget({
      payload: { type: "id", namespace: 7, identifier: 42n },
      errorCorrection: "high"
    });
    const samples = Array.from(encoded.symbols, (bit, index) => ({
      index,
      probabilityZero: bit === 0 ? 0.55 : 0.45,
      probabilityOne: bit === 1 ? 0.55 : 0.45,
      confidence: 0.2
    }));
    const decoded = decodeTargetProbabilities(samples);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) expect(decoded.diagnostics.erasureBytes).toBe(0);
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
    ).toThrow(/detail profiles are not implemented/);
  });
});
