import { LANDMARKS } from "@octarget/core";
import { describe, expect, it } from "vitest";
import { detectClassicalTargets } from "./classical.js";
import { rasterizeLandmarks } from "./testing/landmarks.js";

describe("detectClassicalTargets", () => {
  it("finds and semantically labels a clean canonical constellation", () => {
    const frame = rasterizeLandmarks(1000, 1000);
    const detections = detectClassicalTargets(frame, { minimumConfidence: 0.2 });

    expect(detections).toHaveLength(1);
    const detection = detections[0];
    expect(detection?.landmarks.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(detection?.confidence).toBeGreaterThan(0.2);
    detection?.landmarks.forEach((observation) => {
      const expected = LANDMARKS[observation.index];
      expect(expected).toBeDefined();
      expect(
        Math.hypot(
          observation.point.x - (expected?.center.x ?? 0),
          observation.point.y - (expected?.center.y ?? 0)
        )
      ).toBeLessThan(14);
    });
  });

  it("does not report an unrelated uniform frame", () => {
    const data = new Uint8Array(320 * 240).fill(245);
    expect(detectClassicalTargets({ width: 320, height: 240, format: "gray8", data })).toEqual([]);
  });

  it("rejects a geometric six-point spoof without landmark silhouettes or payload lattice", () => {
    const width = 1000;
    const height = 1000;
    const data = new Uint8Array(width * height).fill(245);
    for (const landmark of LANDMARKS) {
      fillRectangle(
        data,
        width,
        landmark.center.x - landmark.scale * 0.42,
        landmark.center.y - landmark.scale * 0.42,
        landmark.scale * 0.84,
        landmark.scale * 0.84
      );
    }
    expect(detectClassicalTargets({ width, height, format: "gray8", data })).toEqual([]);
  });
});

function fillRectangle(
  data: Uint8Array,
  width: number,
  x: number,
  y: number,
  rectangleWidth: number,
  rectangleHeight: number
): void {
  for (let row = Math.floor(y); row < Math.ceil(y + rectangleHeight); row += 1) {
    for (let column = Math.floor(x); column < Math.ceil(x + rectangleWidth); column += 1) {
      data[row * width + column] = 20;
    }
  }
}
