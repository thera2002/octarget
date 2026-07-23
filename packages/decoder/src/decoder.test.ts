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
      payload: { type: "id", namespace: 19, identifier: 1_234n },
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

  it("decodes through a localized payload occlusion", () => {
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
    }
  });

  it("recovers a small residual rectification translation from cell outlines", () => {
    const fixture = renderRectifiedFixture(idTarget, { width: 800, height: 800 });
    const shifted = translateGrayImage(fixture.image, 5, -3);
    const result = decodeRectifiedTarget(shifted);
    expect(result.sampling.diagnostics.payloadAlignment.x).toBeGreaterThan(1);
    expect(result.sampling.diagnostics.payloadAlignment.y).toBeLessThan(-1);
    expect(result.decode.ok).toBe(true);
  });

  it("recovers a small residual rectification scale error from cell outlines", () => {
    const fixture = renderRectifiedFixture(idTarget, { width: 800, height: 800 });
    const scaled = scaleGrayImage(fixture.image, 0.98);
    const result = decodeRectifiedTarget(scaled);
    expect(result.sampling.diagnostics.payloadAlignment.scale).toBeCloseTo(0.98, 2);
    expect(result.decode.ok).toBe(true);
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
      "0d8738487e4389edd6a1c3fdebb091a1bb11af8c1f8cea3067bad57339561c49"
    );
    expect(normalizeRectifiedImage(fixture.image).data).toHaveLength(320 * 320);
  });
});

function translateGrayImage(
  image: { readonly width: number; readonly height: number; readonly data: Uint8Array },
  offsetX: number,
  offsetY: number
): {
  readonly width: number;
  readonly height: number;
  readonly format: "gray8";
  readonly data: Uint8Array;
} {
  const data = new Uint8Array(image.width * image.height);
  data.fill(255);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const sourceX = x - offsetX;
      const sourceY = y - offsetY;
      if (sourceX >= 0 && sourceY >= 0 && sourceX < image.width && sourceY < image.height) {
        data[y * image.width + x] = image.data[sourceY * image.width + sourceX] ?? 255;
      }
    }
  }
  return { width: image.width, height: image.height, format: "gray8", data };
}

function scaleGrayImage(
  image: { readonly width: number; readonly height: number; readonly data: Uint8Array },
  scale: number
): {
  readonly width: number;
  readonly height: number;
  readonly format: "gray8";
  readonly data: Uint8Array;
} {
  const data = new Uint8Array(image.width * image.height);
  data.fill(255);
  const centerX = (image.width - 1) / 2;
  const centerY = (image.height - 1) / 2;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const sourceX = Math.round(centerX + (x - centerX) / scale);
      const sourceY = Math.round(centerY + (y - centerY) / scale);
      if (sourceX >= 0 && sourceY >= 0 && sourceX < image.width && sourceY < image.height) {
        data[y * image.width + x] = image.data[sourceY * image.width + sourceX] ?? 255;
      }
    }
  }
  return { width: image.width, height: image.height, format: "gray8", data };
}
