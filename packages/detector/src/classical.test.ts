import { LANDMARKS } from "@octarget/core";
import { describe, expect, it } from "vitest";
import { detectClassicalTargets } from "./classical.js";
import { rasterizeLandmarks } from "./testing/landmarks.js";

describe("detectClassicalTargets", () => {
  it("finds and orders a clean canonical bullseye constellation", () => {
    const frame = rasterizeLandmarks(1000, 1000);
    const detections = detectClassicalTargets(frame, { minimumConfidence: 0.2 });

    expect(detections).toHaveLength(1);
    const detection = detections[0];
    expect(detection?.landmarks.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(detection?.confidence).toBeGreaterThan(0.2);
    expect(detection?.analysisScope).toBe("full-frame");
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

  it("retains the bullseye constellation among larger unrelated dark blobs", () => {
    const frame = rasterizeLandmarks(1000, 1000);
    for (let index = 0; index < 24; index += 1) {
      const column = index % 6;
      const row = Math.floor(index / 6);
      fillRectangle(frame.data, frame.width, 300 + column * 58, 250 + row * 92, 34, 34);
    }

    const detection = detectClassicalTargets(frame, { minimumConfidence: 0.2 })[0];

    expect(detection?.landmarks.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(detection?.verification.landmarkEvidence).toBeGreaterThan(0.75);
  });

  it("detects through a severe illumination gradient without a global threshold", () => {
    const frame = rasterizeLandmarks(1000, 1000);
    for (let row = 0; row < frame.height; row += 1) {
      for (let column = 0; column < frame.width; column += 1) {
        const index = row * frame.width + column;
        const illumination = 0.25 + (0.75 * column) / (frame.width - 1);
        frame.data[index] = Math.round((frame.data[index] ?? 0) * illumination);
      }
    }

    const detection = detectClassicalTargets(frame, { minimumConfidence: 0.2 })[0];

    expect(detection?.binarization).toBe("local-adaptive");
    expect(detection?.landmarks).toHaveLength(6);
  });

  it("rejects a geometric six-point spoof without bullseye signatures or payload lattice", () => {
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
