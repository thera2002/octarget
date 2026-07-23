import {
  CANONICAL_SIZE,
  MAX_PAYLOAD_SYMBOLS,
  createPayloadCellLayout,
  type SampledSymbol
} from "@octarget/core";
import { normalizeRectifiedImage, percentile, toGrayscale } from "./image.js";
import type {
  GrayImage,
  RectifiedImage,
  SamplingDiagnostics,
  SamplingOptions,
  SamplingResult
} from "./types.js";

/** Samples canonical payload cells and returns calibrated binary probabilities. */
export function sampleRectifiedPayload(
  image: RectifiedImage,
  options: SamplingOptions = {}
): SamplingResult {
  const symbolCount = options.symbolCount ?? MAX_PAYLOAD_SYMBOLS;
  const cells = createPayloadCellLayout(symbolCount);
  validateSamplingOptions(options);
  const normalized =
    options.normalize === false
      ? normalizePolarity(toGrayscale(image), options.polarity ?? "dark-on-light")
      : normalizeRectifiedImage(image, options);
  const black = percentile(normalized.data, 0.025);
  const white = percentile(normalized.data, 0.975);
  const contrast = Math.max(0, (white - black) / 255);
  const scaleX = (normalized.width - 1) / CANONICAL_SIZE;
  const scaleY = (normalized.height - 1) / CANONICAL_SIZE;
  const radiusScale = Math.min(scaleX, scaleY);
  const centerScale = options.centerRadiusScale ?? 0.42;
  const backgroundInnerScale = options.backgroundInnerScale ?? 1.45;
  const backgroundOuterScale = options.backgroundOuterScale ?? 2.15;
  const samples: SampledSymbol[] = [];
  let confidenceTotal = 0;
  let lowConfidenceSymbols = 0;

  for (const cell of cells) {
    const centerX = cell.center.x * scaleX;
    const centerY = cell.center.y * scaleY;
    const centerRadius = Math.max(0.75, cell.size * radiusScale * centerScale);
    const backgroundInner = Math.max(
      centerRadius + 0.5,
      cell.size * radiusScale * backgroundInnerScale
    );
    const backgroundOuter = Math.max(
      backgroundInner + 0.75,
      cell.size * radiusScale * backgroundOuterScale
    );
    const centerValues = collectDisk(normalized, centerX, centerY, 0, centerRadius);
    const backgroundValues = collectDisk(
      normalized,
      centerX,
      centerY,
      backgroundInner,
      backgroundOuter
    );
    const centerValue = trimmedMean(centerValues, 0.15);
    const localBackground =
      backgroundValues.length === 0 ? white : arrayPercentile(backgroundValues, 0.72);
    const usableRange = Math.max(18, localBackground - black);
    const inkness = clamp01((localBackground - centerValue) / usableRange);
    const probabilityOne = logistic((inkness - 0.46) * 10);
    const decisionStrength = Math.abs(probabilityOne - 0.5) * 2;
    const localContrast = clamp01(usableRange / 128);
    const confidence = clamp01(decisionStrength * contrast * localContrast);
    if (confidence < 0.6) lowConfidenceSymbols += 1;
    confidenceTotal += confidence;
    samples.push({
      index: cell.index,
      probabilityZero: 1 - probabilityOne,
      probabilityOne,
      confidence
    });
  }

  const diagnostics: SamplingDiagnostics = {
    globalBlackPoint: black,
    globalWhitePoint: white,
    globalContrast: contrast,
    meanConfidence: samples.length === 0 ? 0 : confidenceTotal / samples.length,
    lowConfidenceSymbols
  };
  return { samples, normalizedImage: normalized, diagnostics };
}

function collectDisk(
  image: GrayImage,
  centerX: number,
  centerY: number,
  innerRadius: number,
  outerRadius: number
): number[] {
  const values: number[] = [];
  const innerSquared = innerRadius * innerRadius;
  const outerSquared = outerRadius * outerRadius;
  const x0 = Math.max(0, Math.floor(centerX - outerRadius));
  const y0 = Math.max(0, Math.floor(centerY - outerRadius));
  const x1 = Math.min(image.width - 1, Math.ceil(centerX + outerRadius));
  const y1 = Math.min(image.height - 1, Math.ceil(centerY + outerRadius));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = x + 0.5 - centerX;
      const dy = y + 0.5 - centerY;
      const squared = dx * dx + dy * dy;
      if (squared >= innerSquared && squared <= outerSquared) {
        values.push(image.data[y * image.width + x] ?? 0);
      }
    }
  }
  return values;
}

function trimmedMean(values: readonly number[], trimFraction: number): number {
  if (values.length === 0) return 255;
  const sorted = [...values].sort((left, right) => left - right);
  const trim = Math.min(
    Math.floor(sorted.length * trimFraction),
    Math.floor((sorted.length - 1) / 2)
  );
  let sum = 0;
  for (let index = trim; index < sorted.length - trim; index += 1) {
    sum += sorted[index] ?? 0;
  }
  return sum / (sorted.length - trim * 2);
}

function arrayPercentile(values: readonly number[], fraction: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor((sorted.length - 1) * fraction)] ?? 255;
}

function normalizePolarity(
  image: GrayImage,
  polarity: NonNullable<SamplingOptions["polarity"]>
): GrayImage {
  return polarity === "dark-on-light"
    ? image
    : {
        ...image,
        data: Uint8Array.from(image.data, (value) => 255 - value)
      };
}

function validateSamplingOptions(options: SamplingOptions): void {
  const center = options.centerRadiusScale ?? 0.42;
  const inner = options.backgroundInnerScale ?? 1.45;
  const outer = options.backgroundOuterScale ?? 2.15;
  if (
    !Number.isFinite(center) ||
    !Number.isFinite(inner) ||
    !Number.isFinite(outer) ||
    center <= 0 ||
    inner <= center ||
    outer <= inner
  ) {
    throw new RangeError("Sampling radii must satisfy 0 < center < background inner < outer");
  }
}

function logistic(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
