import { LANDMARKS } from "@octarget/core";

const DEFAULT_BACKGROUND = 245;
const DEFAULT_INK = 20;

export interface LandmarkRaster {
  readonly width: number;
  readonly height: number;
  readonly format: "gray8";
  readonly data: Uint8Array;
}

/**
 * Rasterizes the six canonical topological anchors onto a background-filled
 * buffer, in raw canonical units (landmark centers assume a 1000-unit
 * reference frame). Payload cells are not drawn; combine with
 * `@octarget/decoder/testing`'s payload-cell rasterizer for a full synthetic
 * target.
 */
export function rasterizeLandmarks(
  width: number,
  height: number,
  background: number = DEFAULT_BACKGROUND,
  ink: number = DEFAULT_INK
): LandmarkRaster {
  const data = new Uint8Array(width * height).fill(background);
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
            x - landmark.center.x,
            y - landmark.center.y,
            landmark.scale,
            landmark.rotation
          )
        ) {
          data[y * width + x] = ink;
        }
      }
    }
  }
  return { width, height, format: "gray8", data };
}

function insideLandmark(
  x: number,
  y: number,
  scale: number,
  rotation: number
): boolean {
  void rotation;
  const radius = Math.hypot(x, y) / (scale / 2);
  return radius <= 1 && (radius <= 0.28 || radius >= 0.58);
}
