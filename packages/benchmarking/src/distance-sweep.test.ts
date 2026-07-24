import { describe, expect, it } from "vitest";
import { runDistanceSweep } from "./distance-sweep.js";

describe("runDistanceSweep", () => {
  it("detects and decodes a large, close target with low landmark error", () => {
    const [point] = runDistanceSweep({ widths: [900] });
    expect(point?.detected).toBe(true);
    expect(point?.landmarksFound).toBe(6);
    expect(point?.meanLandmarkErrorPx).toBeLessThan(6);
    expect(point?.decoded).toBe(true);
  });

  it("fails to detect a target too small to resolve", () => {
    const [point] = runDistanceSweep({ widths: [35] });
    expect(point?.detected).toBe(false);
    expect(point?.decoded).toBe(false);
  });

  it("runs a full sweep without throwing and reports every requested width", () => {
    const widths = [900, 500, 250, 140, 90, 55, 35];
    const points = runDistanceSweep({ widths });
    expect(points.map((point) => point.targetWidthPx)).toEqual(widths);
  });
});
