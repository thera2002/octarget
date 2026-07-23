import { createHash } from "node:crypto";
import { encodeTarget } from "@octarget/core";
import { describe, expect, it } from "vitest";
import { decodeRectifiedTarget, normalizeRectifiedImage, toGrayscale } from "./index.js";
import { encodePortableGraymap, renderRectifiedFixture } from "./testing/index.js";

describe("rectified payload decoder", () => {
  const idTarget = encodeTarget({
    payload: { type: "id", namespace: 7, identifier: 42n },
    errorCorrection: "high"
  });

  it("decodes a clean deterministic fixture", () => {
    const fixture = renderRectifiedFixture(idTarget, { width: 640, height: 640 });
    const result = decodeRectifiedTarget(fixture.image);
    expect(result.decode.ok).toBe(true);
    if (result.decode.ok) {
      expect(result.decode.payload).toEqual({
        type: "id",
        namespace: 7,
        identifier: 42n
      });
    }
    expect(result.sampling.diagnostics.meanConfidence).toBeGreaterThan(0.75);
  });

  it("handles blur, noise, low contrast, and illumination gradients", () => {
    const target = encodeTarget({
      payload: {
        type: "compact-url",
        resolver: "museum",
        identifier: "object-1234"
      },
      errorCorrection: "maximum"
    });
    const fixture = renderRectifiedFixture(target, {
      width: 800,
      height: 800,
      contrast: 0.62,
      noiseAmplitude: 12,
      blurRadius: 1,
      horizontalIllumination: 70,
      verticalIllumination: -35,
      seed: 20260723
    });
    const result = decodeRectifiedTarget(fixture.image);
    expect(result.decode.ok).toBe(true);
    if (result.decode.ok) expect(result.decode.payload).toEqual(target.payload);
  });

  it("uses low-confidence occluded cells as erasures", () => {
    const fixture = renderRectifiedFixture(idTarget, {
      width: 720,
      height: 720,
      noiseAmplitude: 4,
      occlusions: [{ x: 460, y: 450, width: 36, height: 42, value: 128 }]
    });
    const result = decodeRectifiedTarget(fixture.image);
    expect(result.decode.ok).toBe(true);
    if (result.decode.ok) {
      expect(result.decode.payload).toEqual(idTarget.payload);
      expect(result.decode.diagnostics.erasureBytes).toBeGreaterThan(0);
    }
  });

  it("converts packed and padded RGB rasters without platform APIs", () => {
    const rgb = new Uint8Array([
      255, 0, 0, 0, 255, 0, 99, 99, 0, 0, 255, 255, 255, 255, 99, 99, 0, 0, 0, 128, 128, 128, 99,
      99, 40, 80, 120, 200, 100, 50, 99, 99, 0, 0, 0, 0, 0, 0, 99, 99, 0, 0, 0, 0, 0, 0, 99, 99, 0,
      0, 0, 0, 0, 0, 99, 99, 0, 0, 0, 0, 0, 0, 99, 99
    ]);
    const gray = toGrayscale({
      width: 2,
      height: 8,
      format: "rgb8",
      rowStride: 8,
      data: rgb
    });
    expect(gray.data[0]).toBe(77);
    expect(gray.data[1]).toBe(149);
    expect(gray.data[2]).toBe(29);
    expect(gray.data[3]).toBe(255);
  });

  it("produces a reproducible raster fixture", () => {
    const fixture = renderRectifiedFixture(idTarget, {
      width: 320,
      height: 320,
      noiseAmplitude: 5,
      blurRadius: 1,
      seed: 123
    });
    const pgm = encodePortableGraymap(fixture.image);
    expect(createHash("sha256").update(pgm).digest("hex")).toBe(
      "858b0940df325619910fa0f6ab592e6eb00339d33f06683d7c7ba1d701b6efe3"
    );
    expect(normalizeRectifiedImage(fixture.image).data).toHaveLength(320 * 320);
  });
});
