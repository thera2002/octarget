import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { decodeRectifiedTarget } from "./index.js";
import type { GrayImage } from "./types.js";

const FIXTURES = [
  {
    filename: "id-namespace-7-identifier-42-clean.pgm",
    sha256: "a456674f91c3f0bfaa35cd3ed3e867fb13540d2642e40b821f25da9170c93ba1",
    payload: { type: "id" as const, namespace: 7, identifier: 42n }
  },
  {
    filename: "id-namespace-19-identifier-1234-degraded.pgm",
    sha256: "862a74869dff695775a1d7eff3295daede98dd3cc781b5985ed5408cda64ff47",
    payload: { type: "id" as const, namespace: 19, identifier: 1234n }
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
