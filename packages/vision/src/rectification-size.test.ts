import type { Point2D } from "@octarget/geometry";
import { describe, expect, it } from "vitest";
import { selectRectificationSize } from "./index.js";

const canonicalCorners: readonly Point2D[] = [
  { x: 0, y: 0 },
  { x: 999, y: 0 },
  { x: 999, y: 999 },
  { x: 0, y: 999 }
];

describe("rectification size selection", () => {
  it("retains the fixed baseline when requested", () => {
    expect(selectRectificationSize("fixed800", sourceCorners(320, 240), canonicalCorners)).toBe(
      800
    );
  });

  it("uses the shortest source dimension and clamps to decoder-friendly bounds", () => {
    expect(selectRectificationSize("adaptive", sourceCorners(320, 240), canonicalCorners)).toBe(
      288
    );
    expect(selectRectificationSize("adaptive", sourceCorners(90, 90), canonicalCorners)).toBe(128);
    expect(selectRectificationSize("adaptive", sourceCorners(900, 900), canonicalCorners)).toBe(
      512
    );
  });

  it("rejects incomplete correspondence sets", () => {
    expect(() =>
      selectRectificationSize(
        "adaptive",
        sourceCorners(320, 240).slice(0, 3),
        canonicalCorners.slice(0, 3)
      )
    ).toThrow(/at least four points/);
  });
});

function sourceCorners(width: number, height: number): readonly Point2D[] {
  return [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: width - 1, y: height - 1 },
    { x: 0, y: height - 1 }
  ];
}
