import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { decodeRectifiedTarget } from "./index.js";
import type { GrayImage } from "./types.js";

const FIXTURES = [
  {
    filename: "id-namespace-7-identifier-42-clean.pgm",
    sha256: "fef356cf876ca6c6a11313f2877b65119f8b899f578a640904f89d609fca2308",
    payload: { type: "id" as const, namespace: 7, identifier: 42n }
  },
  {
    filename: "compact-museum-object-1234-degraded.pgm",
    sha256: "912240456e3efc2bc85e508ae56ebb3cc7990c54189b98d82ab8d49a967b9aa7",
    payload: {
      type: "compact-url" as const,
      resolver: "museum",
      identifier: "object-1234"
    }
  }
] as const;

describe("checked-in rectified fixtures", () => {
  for (const fixture of FIXTURES) {
    it(`validates and decodes ${fixture.filename}`, async () => {
      const bytes = await readFile(new URL(`../fixtures/${fixture.filename}`, import.meta.url));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(fixture.sha256);
      const result = decodeRectifiedTarget(parsePortableGraymap(bytes));
      expect(result.decode.ok).toBe(true);
      if (result.decode.ok) expect(result.decode.payload).toEqual(fixture.payload);
    });
  }
});

function parsePortableGraymap(bytes: Uint8Array): GrayImage {
  const newline = 0x0a;
  const first = bytes.indexOf(newline);
  const second = bytes.indexOf(newline, first + 1);
  const third = bytes.indexOf(newline, second + 1);
  const magic = new TextDecoder().decode(bytes.subarray(0, first));
  const dimensions = new TextDecoder()
    .decode(bytes.subarray(first + 1, second))
    .split(" ")
    .map(Number);
  const maximum = new TextDecoder().decode(bytes.subarray(second + 1, third));
  const width = dimensions[0];
  const height = dimensions[1];
  if (
    magic !== "P5" ||
    maximum !== "255" ||
    width === undefined ||
    height === undefined ||
    bytes.length - third - 1 !== width * height
  ) {
    throw new Error("Invalid checked-in PGM fixture");
  }
  return {
    width,
    height,
    format: "gray8",
    data: bytes.slice(third + 1)
  };
}
