import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeTargetProbabilities, decodeTargetSymbols, encodeTarget } from "./codec.js";

describe("OCTarget v3 codec", () => {
  it("round-trips compact museum IDs", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xff }),
        fc.integer({ min: 0, max: 0xffff }),
        (major, minor) => {
          const encoded = encodeTarget({
            payload: { type: "id", major, minor: BigInt(minor) }
          });
          expect(decodeTargetSymbols(encoded.symbols)).toMatchObject({
            ok: true,
            payload: { type: "id", major, minor: BigInt(minor) }
          });
        }
      )
    );
  });

  it("corrects a damaged codeword byte", () => {
    const encoded = encodeTarget({ payload: { type: "id", major: 7, minor: 42n } });
    const damaged = encoded.symbols.slice();
    for (let index = 16; index < 24; index += 1) damaged[index] = (damaged[index] ?? 0) ^ 1;
    expect(decodeTargetSymbols(damaged)).toMatchObject({ ok: true, payload: encoded.payload });
  });

  it("uses uncertain symbols as erasures", () => {
    const encoded = encodeTarget({ payload: { type: "id", major: 7, minor: 42n } });
    const samples = Array.from(encoded.symbols, (bit, index) => ({
      index,
      probabilityZero: bit === 0 ? 0.98 : 0.02,
      probabilityOne: bit === 1 ? 0.98 : 0.02,
      confidence: index >= 32 && index < 40 ? 0.1 : 0.96
    }));
    expect(decodeTargetProbabilities(samples)).toMatchObject({
      ok: true,
      payload: encoded.payload
    });
  });

  it("rejects identifiers outside the long-range profile capacity", () => {
    expect(() => encodeTarget({ payload: { type: "id", major: 256, minor: 1n } })).toThrow(
      /8-bit/
    );
    expect(() =>
      encodeTarget({ payload: { type: "id", major: 1, minor: 65_536n } })
    ).toThrow(/16-bit/);
  });
});
