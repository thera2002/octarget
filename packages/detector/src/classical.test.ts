import { LANDMARKS } from "@octarget/core";
import { describe, expect, it } from "vitest";
import { detectClassicalTargets } from "./classical.js";

describe("detectClassicalTargets", () => {
  it("finds and semantically labels a clean canonical constellation", () => {
    const frame = createConstellationFrame();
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

function createConstellationFrame(): {
  readonly width: number;
  readonly height: number;
  readonly format: "gray8";
  readonly data: Uint8Array;
} {
  const width = 1000;
  const height = 1000;
  const data = new Uint8Array(width * height).fill(245);
  for (const landmark of LANDMARKS) {
    for (
      let y = Math.max(0, Math.floor(landmark.center.y - landmark.scale));
      y < Math.min(height, Math.ceil(landmark.center.y + landmark.scale));
      y += 1
    ) {
      for (
        let x = Math.max(0, Math.floor(landmark.center.x - landmark.scale));
        x < Math.min(width, Math.ceil(landmark.center.x + landmark.scale));
        x += 1
      ) {
        if (
          insideLandmark(
            landmark.shape,
            x - landmark.center.x,
            y - landmark.center.y,
            landmark.scale,
            landmark.rotation
          )
        ) {
          data[y * width + x] = 20;
        }
      }
    }
  }
  return { width, height, format: "gray8", data };
}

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

function insideLandmark(
  shape: (typeof LANDMARKS)[number]["shape"],
  x: number,
  y: number,
  scale: number,
  rotation: number
): boolean {
  const radians = (-rotation * Math.PI) / 180;
  const rotatedX = x * Math.cos(radians) - y * Math.sin(radians);
  const rotatedY = x * Math.sin(radians) + y * Math.cos(radians);
  switch (shape) {
    case "circle":
      return rotatedX ** 2 + rotatedY ** 2 <= (scale / 2) ** 2;
    case "capsule":
      return (
        Math.max(Math.abs(rotatedX) - scale * 0.35, 0) ** 2 + rotatedY ** 2 <= (scale * 0.27) ** 2
      );
    case "rounded-triangle":
      return (
        rotatedY >= -scale * 0.5 &&
        rotatedY <= scale * 0.46 &&
        Math.abs(rotatedX) <= (scale * 0.55 * (rotatedY + scale * 0.5)) / scale
      );
    case "diamond":
      return Math.abs(rotatedX) / (scale * 0.54) + Math.abs(rotatedY) / (scale * 0.67) <= 1;
    case "hexagon":
      return (
        Math.abs(rotatedX) <= scale * 0.5 &&
        Math.abs(rotatedY) <= scale * 0.58 &&
        Math.abs(rotatedX) / (scale * 0.5) + Math.abs(rotatedY) / (scale * 0.87) <= 1
      );
    case "teardrop":
      return (
        (rotatedY > -scale * 0.2 &&
          rotatedX ** 2 + (rotatedY - scale * 0.15) ** 2 <= (scale * 0.48) ** 2) ||
        (rotatedY <= -scale * 0.2 &&
          Math.abs(rotatedX) <= ((rotatedY + scale * 0.72) * scale * 0.48) / (scale * 0.52))
      );
  }
  throw new RangeError("Unsupported landmark shape");
}
