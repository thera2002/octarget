import { LANDMARKS, encodeTarget } from "@octarget/core";
import { decodeRectifiedTarget } from "@octarget/decoder";
import { renderRectifiedFixture } from "@octarget/decoder/testing";
import { estimateHomography, projectPoint, type Point2D } from "@octarget/geometry";
import { describe, expect, it } from "vitest";
import { rectifyFromCorrespondences, rectifyPerspective, warpPerspective } from "./index.js";

describe("perspective rectification", () => {
  it("round-trips a projected target into the canonical decoder", () => {
    const target = encodeTarget({
      payload: { type: "id", namespace: 15, identifier: 998_877n },
      errorCorrection: "maximum"
    });
    const canonical = renderRectifiedFixture(target, {
      width: 700,
      height: 700
    }).image;
    const sourceCorners: readonly Point2D[] = [
      { x: 0, y: 0 },
      { x: 699, y: 0 },
      { x: 699, y: 699 },
      { x: 0, y: 699 }
    ];
    const projectedCorners: readonly [Point2D, Point2D, Point2D, Point2D] = [
      { x: 170, y: 80 },
      { x: 760, y: 145 },
      { x: 705, y: 620 },
      { x: 105, y: 565 }
    ];
    const projection = estimateHomography(
      sourceCorners.map((source, index) => ({
        source,
        destination: requiredAt(projectedCorners, index)
      }))
    );
    const cameraFrame = warpPerspective(canonical, projection, {
      width: 900,
      height: 700
    });
    const canonicalLandmarks = [0, 1, 3, 4].map((index) => requiredAt(LANDMARKS, index).center);
    const observedLandmarks = canonicalLandmarks.map((point) =>
      projectPoint(projection, {
        x: (point.x / 1000) * 699,
        y: (point.y / 1000) * 699
      })
    );
    const rectified = rectifyFromCorrespondences(
      cameraFrame,
      observedLandmarks,
      canonicalLandmarks,
      { width: 700, height: 700 }
    );
    const decoded = decodeRectifiedTarget(rectified.image);
    expect(decoded.decode.ok).toBe(true);
    if (decoded.decode.ok) expect(decoded.decode.payload).toEqual(target.payload);
  });

  it("rejects self-intersecting manual corners", () => {
    const frame = {
      width: 10,
      height: 10,
      format: "gray8" as const,
      data: new Uint8Array(100)
    };
    expect(() =>
      rectifyPerspective(
        frame,
        [
          { x: 0, y: 0 },
          { x: 9, y: 9 },
          { x: 9, y: 0 },
          { x: 0, y: 9 }
        ],
        { width: 10, height: 10 }
      )
    ).toThrow(/convex/);
  });
});

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing value at index ${index}`);
  return value;
}
