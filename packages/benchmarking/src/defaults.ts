import { encodeTarget, type EncodedTarget } from "@octarget/core";

export const DEFAULT_FRAME_WIDTH = 1280;
export const DEFAULT_FRAME_HEIGHT = 960;
/** A representative apparent width (px), used as the fixed "distance" for sweeps that vary a different dimension. */
export const DEFAULT_REFERENCE_WIDTH_PX = 250;

export function defaultTarget(): EncodedTarget {
  return encodeTarget({ payload: { type: "id", namespace: 7, identifier: 42n } });
}
