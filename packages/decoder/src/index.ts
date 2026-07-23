import { decodeTargetProbabilities } from "@octarget/core";
import { sampleRectifiedPayload } from "./sampler.js";
import type { RectifiedDecodeResult, RectifiedImage, SamplingOptions } from "./types.js";

export { normalizeRectifiedImage, percentile, toGrayscale } from "./image.js";
export { sampleRectifiedPayload } from "./sampler.js";
export type {
  GrayImage,
  NormalizationOptions,
  RasterFormat,
  RectifiedDecodeResult,
  RectifiedImage,
  SamplingDiagnostics,
  SamplingOptions,
  SamplingResult
} from "./types.js";

/** Samples and decodes an already rectified OCTarget raster. */
export function decodeRectifiedTarget(
  image: RectifiedImage,
  options: SamplingOptions = {}
): RectifiedDecodeResult {
  const sampling = sampleRectifiedPayload(image, options);
  return {
    decode: decodeTargetProbabilities(sampling.samples),
    sampling
  };
}
