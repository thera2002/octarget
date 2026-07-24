import { LANDMARKS, type LandmarkShape } from "@octarget/core";

const DEFAULT_BACKGROUND = 245;
const DEFAULT_INK = 20;

export interface LandmarkRaster {
  readonly width: number;
  readonly height: number;
  readonly format: "gray8";
  readonly data: Uint8Array;
}

/**
 * Rasterizes the six canonical landmark silhouettes onto a background-filled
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
            landmark.shape,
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
  shape: LandmarkShape,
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
