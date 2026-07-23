import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { decodeRectifiedTarget } from "./index.js";
import type { GrayImage } from "./types.js";

const FIXTURES = [
  {
    filename: "id-namespace-7-identifier-42-clean.pgm",
    sha256: "9b4b9e3b7cac426b43c1f95fceca463cb88725dc673df53ede7b12fc19f71a69",
    payload: { type: "id" as const, namespace: 7, identifier: 42n }
  },
  {
    filename: "id-namespace-19-identifier-1234-degraded.pgm",
    sha256: "550527c397b5632596e6f6dcf53b503ca5982818d372c12b89a70331ea5a9a4c",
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
