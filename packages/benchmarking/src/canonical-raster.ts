import { CANONICAL_SIZE, type EncodedTarget } from "@octarget/core";
import { rasterizePayloadCells } from "@octarget/decoder/testing";
import { rasterizeLandmarks } from "@octarget/detector/testing";

export interface CanonicalTargetRaster {
  readonly width: number;
  readonly height: number;
  readonly format: "gray8";
  readonly data: Uint8Array;
}

/**
 * Rasterizes a complete synthetic target (six landmarks plus the payload
 * lattice) at native canonical scale, fronto-parallel and undistorted. This
 * is the source image that `composeDistanceScene` places into a larger
 * simulated camera frame.
 */
export function rasterizeCanonicalTarget(encoded: EncodedTarget): CanonicalTargetRaster {
  const raster = rasterizeLandmarks(CANONICAL_SIZE, CANONICAL_SIZE);
  rasterizePayloadCells(raster, encoded.symbols);
  return raster;
}
